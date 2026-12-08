package indexer

import (
	"context"
	"fmt"
	"log"
	"math/big"
	"strings"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum/common"

	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

const stateName = "transfers"

type Indexer struct {
	Chain      external.IndexerClient
	Users      *repository.UserRepository
	Transfers  *repository.TransferRepository
	Receipts   *repository.ReceiptRepository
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

	indexer.backfillReceipts(ctx)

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
	receipts, err := indexer.Chain.ReceiptEvents(ctx, from, to)
	if err != nil {
		return fmt.Errorf("receipt logs %d-%d: %w", from, to, err)
	}
	if err := indexer.storeReceipts(ctx, known, receipts); err != nil {
		return fmt.Errorf("store receipts %d-%d: %w", from, to, err)
	}

	events, err := indexer.Chain.TransferEvents(ctx, from, to)
	if err != nil {
		return fmt.Errorf("logs %d-%d: %w", from, to, err)
	}
	if err := indexer.store(ctx, known, events); err != nil {
		return fmt.Errorf("store %d-%d: %w", from, to, err)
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
		receipt := model.Receipt{
			Digest:       event.Digest,
			UserID:       known[lower(event.Account)],
			TxHash:       event.TxHash,
			BlockNumber:  event.BlockNumber,
			LogIndex:     event.LogIndex,
			BlockTime:    event.BlockTime,
			Account:      event.Account,
			Signer:       event.Signer,
			AgentID:      event.AgentID,
			MerchantID:   event.MerchantID,
			To:           event.To,
			Amount:       event.Amount,
			Category:     event.Category,
			IssuedAt:     event.BlockTime,
			DecisionHash: event.DecisionHash,
			Status:       "unverified",
		}
		if err := indexer.Receipts.InsertIgnore(ctx, receipt); err != nil {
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
			if err := indexer.linkReceipt(ctx, existing.ID, event); err != nil {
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

		inserted, found, err := indexer.Transfers.FindMatch(ctx, event.TxHash, event.From, event.To, event.Amount)
		if err != nil {
			return err
		}
		if found {
			if err := indexer.linkReceipt(ctx, inserted.ID, event); err != nil {
				return err
			}
			if err := indexer.ensureTransferReceipt(ctx, userID, inserted.ID, event); err != nil {
				return err
			}
		}
	}

	return nil
}

// backfillReceipts gives receipts to transfers that were indexed before plain
// transfers had one. Everything needed is already in the row.
func (indexer *Indexer) backfillReceipts(ctx context.Context) {
	if indexer.ChainID == nil || indexer.Token == "" {
		return
	}

	token := common.HexToAddress(indexer.Token)

	for {
		transfers, err := indexer.Transfers.ListMissingReceipt(ctx, 500)
		if err != nil {
			log.Printf("indexer: backfill list: %v", err)

			return
		}
		if len(transfers) == 0 {
			return
		}

		receipts := make([]model.Receipt, 0, len(transfers))
		links := make(map[uint]string, len(transfers))

		for _, transfer := range transfers {
			digest, digestErr := external.TransferReceiptDigest(
				indexer.ChainID,
				token,
				common.HexToAddress(transfer.From),
				common.HexToAddress(transfer.To),
				new(big.Int).SetUint64(transfer.Amount),
				transfer.BlockNumber,
				uint32(transfer.LogIndex),
			)
			if digestErr != nil {
				continue
			}

			receipts = append(receipts, model.Receipt{
				Digest:      digest.Hex(),
				UserID:      transfer.UserID,
				TxHash:      transfer.TxHash,
				BlockNumber: transfer.BlockNumber,
				LogIndex:    transfer.LogIndex,
				BlockTime:   transfer.BlockTime,
				Account:     transfer.From,
				Signer:      transfer.From,
				To:          transfer.To,
				Amount:      transfer.Amount,
				IssuedAt:    transfer.BlockTime,
				Status:      "verified",
				Kind:        "transfer",
			})
			links[transfer.ID] = digest.Hex()
		}

		if err := indexer.Receipts.InsertIgnoreBatch(ctx, receipts); err != nil {
			log.Printf("indexer: backfill insert: %v", err)

			return
		}
		if err := indexer.Transfers.SetReceiptBatch(ctx, links); err != nil {
			log.Printf("indexer: backfill link: %v", err)

			return
		}

		log.Printf("indexer: backfilled %d transfer receipts", len(receipts))

		if len(transfers) < 500 {
			return
		}
	}
}

// ensureTransferReceipt gives a plain transfer the same proof a merchant payment
// gets: from, to, amount, time and the transaction, identified by a digest that
// is derived from the transfer itself. Merchant payments already carry a
// ReceiptPaid receipt, so those are left alone.
func (indexer *Indexer) ensureTransferReceipt(
	ctx context.Context,
	userID uint,
	transferID uint,
	event external.TransferEvent,
) error {
	stored, found, err := indexer.Transfers.FindMatch(ctx, event.TxHash, event.From, event.To, event.Amount)
	if err != nil {
		return err
	}
	if found && stored.ReceiptDigest != nil {
		return nil
	}
	if indexer.ChainID == nil || indexer.Token == "" {
		return nil
	}

	digest, digestErr := external.TransferReceiptDigest(
		indexer.ChainID,
		common.HexToAddress(indexer.Token),
		common.HexToAddress(event.From),
		common.HexToAddress(event.To),
		new(big.Int).SetUint64(event.Amount),
		event.BlockNumber,
		uint32(event.LogIndex),
	)
	if digestErr != nil {
		return digestErr
	}

	receipt := model.Receipt{
		Digest:      digest.Hex(),
		UserID:      userID,
		TxHash:      event.TxHash,
		BlockNumber: event.BlockNumber,
		LogIndex:    event.LogIndex,
		BlockTime:   event.BlockTime,
		Account:     event.From,
		Signer:      event.From,
		To:          event.To,
		Amount:      event.Amount,
		IssuedAt:    event.BlockTime,
		Status:      "verified",
		Kind:        "transfer",
	}
	if err := indexer.Receipts.InsertIgnore(ctx, receipt); err != nil {
		return err
	}

	return indexer.Transfers.SetReceipt(ctx, transferID, receipt.Digest)
}

func (indexer *Indexer) linkReceipt(ctx context.Context, transferID uint, event external.TransferEvent) error {
	receipts, err := indexer.Receipts.FindByTxToAmount(ctx, event.TxHash, event.To, event.Amount)
	if err != nil {
		return err
	}
	if len(receipts) != 1 {
		return nil
	}
	return indexer.Transfers.SetReceipt(ctx, transferID, receipts[0].Digest)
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
