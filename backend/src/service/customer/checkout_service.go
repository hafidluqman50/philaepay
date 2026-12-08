package customer

import (
	"crypto/sha256"
	"encoding/hex"

	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

// CheckoutService holds the payment submission path. The backend never signs an
// authorization: it relays a payload whose signature came from the owner's
// device or from the agent's own ML-DSA key.
type CheckoutService struct {
	Users     *repository.UserRepository
	Receipts  *repository.ReceiptRepository
	Transfers *repository.TransferRepository
	Chain     external.Client
}

func digest(value string) string {
	sum := sha256.Sum256([]byte(value))
	return "0x" + hex.EncodeToString(sum[:])
}
