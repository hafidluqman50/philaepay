package agent

import (
	"context"

	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
)

// receiptsFromTransfers adapts the one payments table to the ReceiptReader the
// detector expects. A receipt is a transfer that carries an attestation, so the
// adapter reads the transfer repository only (0009 §3.0).
type receiptsFromTransfers struct {
	transfers *repository.TransferRepository
}

func ReceiptsFromTransfers(transfers *repository.TransferRepository) ReceiptReader {
	return receiptsFromTransfers{transfers: transfers}
}

func (reader receiptsFromTransfers) ListByAccount(ctx context.Context, address string) ([]model.Receipt, error) {
	transfers, err := reader.transfers.ListReceipts(ctx, address, 500)
	if err != nil {
		return nil, err
	}

	receipts := make([]model.Receipt, 0, len(transfers))
	for _, transfer := range transfers {
		receipts = append(receipts, transfer.Receipt())
	}

	return receipts, nil
}
