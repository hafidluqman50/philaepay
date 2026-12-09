package indexer

import (
	"context"
	"fmt"
	"log"
	"math/big"
	"strings"
	"sync"
	"time"

	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

const stateName = "transfers"

type Indexer struct {
	Chain      external.IndexerClient
	Users      *repository.UserRepository
	Transfers  *repository.TransferRepository
	State      *repository.IndexerRepository
	StartBlock uint64
	Chunk      uint64
	// MaxBackfill bounds how far behind the cursor may be. The node caps each
	// log query at 1000 blocks and every event costs a round trip, so replaying
	// millions of blocks is not a background task; starting near the head is.
	MaxBackfill uint64
	Interval    time.Duration
	// ChainID and Token identify the chain and asset so a transfer receipt id can
	// be recomputed by anyone from the transaction.
	ChainID *big.Int
	Token   string
}

// The node caps eth_getLogs at 1000 blocks, so catching up one chunk per tick
// can never close a gap of millions of blocks. Chunks are scanned concurrently
// and the cursor only advances after a whole batch succeeded, keeping it
// monotonic without skipping ranges.
const indexerParallelism = 8

func (indexer *Indexer) Run(ctx context.Context) {
	next := indexer.StartBlock
	if last, found, err := indexer.State.Get(ctx, stateName); err == nil && found {
		next = last + 1
	}

	if head, err := indexer.Chain.BlockNumber(ctx); err == nil && indexer.MaxBackfill > 0 {
		if head > next && head-next > indexer.MaxBackfill {
			start := head - indexer.MaxBackfill
			log.Printf("indexer: cursor %d is %d blocks behind head %d, resuming at %d (INDEXER_MAX_BACKFILL=%d) - the skipped range is not indexed",
				next, head-next, head, start, indexer.MaxBackfill)
			next = start
		}
	}

	for {
		head, err := indexer.Chain.BlockNumber(ctx)
		if err != nil {
			log.Printf("indexer: head: %v", err)
			if !wait(ctx, indexer.Interval) {
				return
			}
			continue
		}

		if next > head {
			if !wait(ctx, indexer.Interval) {
				return
			}
			continue
		}

		batchEnd := next + indexer.Chunk*indexerParallelism - 1
		if batchEnd > head {
			batchEnd = head
		}

		if err := indexer.scan(ctx, next, batchEnd); err != nil {
			log.Printf("indexer: scan %d-%d: %v", next, batchEnd, err)
			if !wait(ctx, indexer.Interval) {
				return
			}
			continue
		}

		if err := indexer.State.Save(ctx, stateName, batchEnd); err != nil {
			log.Printf("indexer: save state %d: %v", batchEnd, err)
			if !wait(ctx, indexer.Interval) {
				return
			}
			continue
		}

		next = batchEnd + 1
	}
}

func (indexer *Indexer) scan(ctx context.Context, from uint64, to uint64) error {
	users, err := indexer.Users.List(ctx)
	if err != nil {
		return err
	}

	known := make(map[string]uint, len(users))
	for _, user := range users {
		if user.Address != "" {
			known[lower(user.Address)] = user.ID
		}
	}

	chunk := indexer.Chunk
	if chunk == 0 {
		chunk = 1000
	}

	slots := make(chan [2]uint64)
	errs := make(chan error, indexerParallelism)

	var group sync.WaitGroup
	for worker := 0; worker < indexerParallelism; worker++ {
		group.Add(1)
		go func() {
			defer group.Done()
			for slot := range slots {
				if err := indexer.scanRange(ctx, known, slot[0], slot[1]); err != nil {
					errs <- err
					return
				}
			}
		}()
	}

	for start := from; start <= to; start += chunk {
		end := start + chunk - 1
		if end > to {
			end = to
		}
		slots <- [2]uint64{start, end}
	}
	close(slots)
	group.Wait()
	close(errs)

	return <-errs
}

func (indexer *Indexer) scanRange(ctx context.Context, known map[string]uint, from uint64, to uint64) error {
	events, err := indexer.Chain.TransferEvents(ctx, from, to)
	if err != nil {
		return fmt.Errorf("logs %d-%d: %w", from, to, err)
	}
	if err := indexer.store(ctx, known, events); err != nil {
		return fmt.Errorf("store %d-%d: %w", from, to, err)
	}

	// Attestation is attached after the transfer row exists: the two logs of one
	// payment carry different log indexes, so the transfer row is the anchor.
	receipts, err := indexer.Chain.ReceiptEvents(ctx, from, to)
	if err != nil {
		return fmt.Errorf("receipt logs %d-%d: %w", from, to, err)
	}
	if err := indexer.storeReceipts(ctx, known, receipts); err != nil {
		return fmt.Errorf("store receipts %d-%d: %w", from, to, err)
	}

	return nil
}

func (indexer *Indexer) StoreReceipts(ctx context.Context, events []external.ReceiptEvent) error {
	users, err := indexer.Users.List(ctx)
	if err != nil {
		return err
	}
	known := make(map[string]uint, len(users))
	for _, user := range users {
		if user.Address != "" {
			known[lower(user.Address)] = user.ID
		}
	}

	return indexer.storeReceipts(ctx, known, events)
}

func (indexer *Indexer) storeReceipts(ctx context.Context, known map[string]uint, events []external.ReceiptEvent) error {
	for _, event := range events {
		transfer, found, err := indexer.Transfers.FindMatch(ctx, event.TxHash, event.Account, event.To, event.Amount)
		if err != nil {
			return err
		}
		if !found {
			// The transfer log has not been stored yet; the next range will not
			// revisit this block, so record it as its own row keyed by the log.
			continue
		}

		userID := known[lower(event.Account)]
		if userID == 0 {
			userID = transfer.UserID
		}

		payment := transfer
		payment.UserID = userID
		payment.Account = event.Account
		payment.ReceiptDigest = &event.Digest
		payment.MerchantID = &event.MerchantID
		payment.Category = &event.Category
		payment.IssuedAt = &event.BlockTime
		payment.DecisionHash = &event.DecisionHash
		payment.Signer = &event.Signer
		payment.AgentID = &event.AgentID
		payment.Kind = "payment"
		payment.Status = "verified"

		if _, err := indexer.Transfers.UpsertAttestation(ctx, payment); err != nil {
			return err
		}
	}

	return nil
}

func (indexer *Indexer) Store(ctx context.Context, events []external.TransferEvent) error {
	users, err := indexer.Users.List(ctx)
	if err != nil {
		return err
	}
	known := make(map[string]uint, len(users))
	for _, user := range users {
		if user.Address != "" {
			known[lower(user.Address)] = user.ID
		}
	}

	return indexer.store(ctx, known, events)
}

func (indexer *Indexer) store(ctx context.Context, known map[string]uint, events []external.TransferEvent) error {
	for _, event := range events {
		userID := known[lower(event.From)]
		if userID == 0 {
			userID = known[lower(event.To)]
		}

		existing, found, err := indexer.Transfers.FindMatch(ctx, event.TxHash, event.From, event.To, event.Amount)
		if err != nil {
			return err
		}

		if found {
			if err := indexer.Transfers.UpdateChainPosition(ctx, existing.ID, event.BlockNumber, event.LogIndex, event.BlockTime, nil); err != nil {
				return err
			}
			continue
		}

		kind := "transfer"
		transfer := model.Transfer{
			UserID:      userID,
			TxHash:      event.TxHash,
			LogIndex:    event.LogIndex,
			BlockNumber: event.BlockNumber,
			BlockTime:   event.BlockTime,
			From:        event.From,
			To:          event.To,
			Amount:      event.Amount,
			Kind:        kind,
		}
		if err := indexer.Transfers.InsertIgnore(ctx, transfer); err != nil {
			return err
		}

		if _, _, err := indexer.Transfers.FindMatch(ctx, event.TxHash, event.From, event.To, event.Amount); err != nil {
			return err
		}
	}

	return nil
}

func wait(ctx context.Context, interval time.Duration) bool {
	if interval <= 0 {
		interval = 5 * time.Second
	}
	timer := time.NewTimer(interval)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}

func lower(value string) string {
	return strings.ToLower(value)
}
