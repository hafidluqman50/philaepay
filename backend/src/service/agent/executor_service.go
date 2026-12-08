package agent

import (
	"crypto/sha256"
	"encoding/hex"

	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

// ExecutorService is the agent's execution scope. It does not sign: a payment is
// authorized by the agent's own ML-DSA-65 key and relayed, never signed here.
type ExecutorService struct {
	Users     *repository.UserRepository
	Bills     *repository.BillRepository
	Receipts  *repository.ReceiptRepository
	Transfers *repository.TransferRepository
	Chain     external.Client
}

func digest(value string) string {
	sum := sha256.Sum256([]byte(value))
	return "0x" + hex.EncodeToString(sum[:])
}
