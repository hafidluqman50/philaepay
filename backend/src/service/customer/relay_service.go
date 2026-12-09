package customer

import (
	"context"
	"log"
	"net/http"
	"time"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/model"
	"philaepay/backend/src/service/external"
)

// RelayInput is a payment already signed by its author. `signer` is the
// keccak256 of an ML-DSA-65 public key, and `signature` is
// abi.encode(bytes publicKey, bytes mlDsaSignature).
type RelayInput struct {
	MerchantID    uint64 `json:"merchantId"`
	To            string `json:"to"`
	Amount        uint64 `json:"amount"`
	Category      uint8  `json:"category"`
	ItemsHash     string `json:"itemsHash"`
	IssuedAt      uint64 `json:"issuedAt"`
	ReceiptDigest string `json:"receiptDigest"`
	DecisionHash  string `json:"decisionHash"`
	Nonce         string `json:"nonce"`
	Deadline      uint64 `json:"deadline"`
	Signer        string `json:"signer"`
	Signature     string `json:"signature"`
}

func (service *CheckoutService) SubmitRelay(ctx context.Context, account string, input RelayInput) (model.Receipt, error) {
	if input.To == "" || input.Amount == 0 || input.ReceiptDigest == "" || input.Signature == "" || input.Signer == "" {
		return model.Receipt{}, apperror.Error("payment: incomplete signed payment", http.StatusBadRequest, "invalid_payment", nil)
	}

	user, err := service.Users.EnsureByAddress(ctx, account)
	if err != nil {
		return model.Receipt{}, err
	}

	txHash, err := service.Chain.Relay(ctx, external.RelayPayment{
		Account: account, Signer: input.Signer, MerchantID: input.MerchantID, To: input.To,
		Amount: input.Amount, Category: input.Category, ItemsHash: input.ItemsHash,
		IssuedAt: input.IssuedAt, ReceiptDigest: input.ReceiptDigest, DecisionHash: input.DecisionHash,
		Nonce: input.Nonce, Deadline: input.Deadline, Signature: input.Signature,
	})
	if err != nil {
		log.Printf("relay: %v", err)
		return model.Receipt{}, err
	}

	// The relay writes the row itself: it already waited for the receipt, so the
	// Transfer log gives the real log index, block and time. The indexer finds the
	// same (tx_hash, log_index) and fills only what is missing, so neither writer
	// can create a second row (0009 §3.0).
	now := time.Now().UTC()
	view := model.Receipt{
		Digest: input.ReceiptDigest, TxHash: txHash, BlockTime: now,
		UserID: user.ID, Account: account, Signer: input.Signer, MerchantID: input.MerchantID,
		To: input.To, Amount: input.Amount, Category: input.Category, ItemsHash: input.ItemsHash,
		IssuedAt: time.Unix(int64(input.IssuedAt), 0).UTC(), DecisionHash: input.DecisionHash, Status: "verified",
	}
	if view.IssuedAt.IsZero() {
		view.IssuedAt = now
	}

	from, logIndex, blockNumber, blockTime, logErr := service.Chain.PaymentLog(ctx, txHash, input.To, input.Amount)
	if logErr != nil {
		// Nothing is invented: without the log there is no row to write, and the
		// indexer will create it on its next pass. The payment itself succeeded.
		log.Printf("relay: %s, the indexer will write this row: %v", txHash, logErr)
		return view, nil
	}

	digest, merchantID, category := input.ReceiptDigest, input.MerchantID, input.Category
	itemsHash, decisionHash, signer := input.ItemsHash, input.DecisionHash, input.Signer
	issuedAt := view.IssuedAt

	payment := model.Transfer{
		UserID: user.ID, Account: account,
		TxHash: txHash, LogIndex: logIndex, BlockNumber: blockNumber, BlockTime: blockTime,
		From: from, To: input.To, Amount: input.Amount,
		ReceiptDigest: &digest, MerchantID: &merchantID, Category: &category,
		ItemsHash: &itemsHash, IssuedAt: &issuedAt, DecisionHash: &decisionHash,
		Signer: &signer, Status: "verified", Kind: "payment",
	}
	if _, err := service.Transfers.UpsertAttestation(ctx, payment); err != nil {
		return model.Receipt{}, err
	}

	view.BlockNumber = blockNumber
	view.LogIndex = logIndex
	view.BlockTime = blockTime

	return view, nil
}
