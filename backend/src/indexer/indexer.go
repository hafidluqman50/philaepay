package indexer

import (
	"context"
	"log"
	"strings"
	"time"

	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

const stateName = "transfers"

type Indexer struct {
	Chain           external.IndexerClient
	Users           *repository.UserRepository
	Transfers       *repository.TransferRepository
	Receipts        *repository.ReceiptRepository
	State           *repository.IndexerRepository
	StartBlock      uint64
	Chunk           uint64
	Interval        time.Duration
	FaucetAddresses map[string]bool
}

func (indexer *Indexer) Run(ctx context.Context) {
	next := indexer.StartBlock
	if last, found, err := indexer.State.Get(ctx, stateName); err == nil && found {
		next = last + 1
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

		until := next + indexer.Chunk - 1
		if until > head {
			until = head
		}

		receipts, err := indexer.Chain.ReceiptEvents(ctx, next, until)
		if err != nil {
			log.Printf("indexer: receipt logs %d-%d: %v", next, until, err)
			if !wait(ctx, indexer.Interval) {
				return
			}
			continue
		}
		if err := indexer.StoreReceipts(ctx, receipts); err != nil {
			log.Printf("indexer: store receipts %d-%d: %v", next, until, err)
			if !wait(ctx, indexer.Interval) {
				return
			}
			continue
		}

		events, err := indexer.Chain.TransferEvents(ctx, next, until)
		if err != nil {
			log.Printf("indexer: logs %d-%d: %v", next, until, err)
			if !wait(ctx, indexer.Interval) {
				return
			}
			continue
		}

		if err := indexer.Store(ctx, events); err != nil {
			log.Printf("indexer: store %d-%d: %v", next, until, err)
			if !wait(ctx, indexer.Interval) {
				return
			}
			continue
		}

		if err := indexer.State.Save(ctx, stateName, until); err != nil {
			log.Printf("indexer: save state %d: %v", until, err)
			if !wait(ctx, indexer.Interval) {
				return
			}
			continue
		}

		next = until + 1
	}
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
		if indexer.FaucetAddresses[lower(event.From)] {
			kind = "topup"
		}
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
		}
	}

	return nil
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
