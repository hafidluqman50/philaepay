package customer

import (
	"context"
	"encoding/hex"
	"log"
	"math/big"
	"net/http"
	"strings"
	"time"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

// transferSelector is the first four bytes of keccak("transfer(address,uint256)").
const transferSelector = "a9059cbb"

type AccountView struct {
	Address string `json:"address"`
	Balance uint64 `json:"balance"`
}

type AccountService struct {
	Chain     external.Client
	Transfers *repository.TransferRepository
	Users     *repository.UserRepository
	Token     string
}

func (service *AccountService) Get(ctx context.Context, address string) (AccountView, error) {
	balance, err := service.Chain.Balance(ctx, address)
	if err != nil {
		return AccountView{}, err
	}
	return AccountView{Address: address, Balance: balance}, nil
}

type AccountExecuteInput struct {
	Account   string `json:"-"`
	Target    string `json:"target"`
	Value     string `json:"value"`
	Data      string `json:"data"`
	Nonce     string `json:"nonce"`
	Signature string `json:"signature"`
}

type AccountExecuteView struct {
	ID     uint   `json:"id"`
	TxHash string `json:"txHash"`
}

func (service *AccountService) Execute(ctx context.Context, input AccountExecuteInput) (AccountExecuteView, error) {
	if input.Account == "" || input.Target == "" || input.Data == "" || input.Nonce == "" || input.Signature == "" {
		return AccountExecuteView{}, apperror.Error("account: incomplete call", http.StatusBadRequest, "invalid_request", nil)
	}

	if _, err := service.Chain.AccountKeyHash(ctx, input.Account); err != nil {
		return AccountExecuteView{}, apperror.Error("account: not deployed", http.StatusBadRequest, "account_missing", err)
	}

	data, err := hex.DecodeString(strings.TrimPrefix(input.Data, "0x"))
	if err != nil {
		return AccountExecuteView{}, apperror.Error("account: invalid call data", http.StatusBadRequest, "invalid_request", err)
	}

	signature, err := hex.DecodeString(strings.TrimPrefix(input.Signature, "0x"))
	if err != nil {
		return AccountExecuteView{}, apperror.Error("account: invalid signature", http.StatusBadRequest, "invalid_request", err)
	}

	nonce, ok := new(big.Int).SetString(input.Nonce, 10)
	if !ok {
		return AccountExecuteView{}, apperror.Error("account: invalid nonce", http.StatusBadRequest, "invalid_request", nil)
	}

	value := big.NewInt(0)
	if input.Value != "" {
		parsed, ok := new(big.Int).SetString(input.Value, 10)
		if !ok {
			return AccountExecuteView{}, apperror.Error("account: invalid value", http.StatusBadRequest, "invalid_request", nil)
		}
		value = parsed
	}

	txHash, err := service.Chain.ExecuteAccount(ctx, external.AccountCall{
		Account:   input.Account,
		Target:    input.Target,
		Value:     value,
		Data:      data,
		Nonce:     nonce,
		Signature: signature,
	})
	if err != nil {
		return AccountExecuteView{}, err
	}

	view := AccountExecuteView{TxHash: txHash}
	// A token transfer is a payment: the row must exist before the response, or
	// the owner has nothing to label and the bill that follows can never be born.
	if id, err := service.recordTransfer(ctx, input.Account, input.Target, txHash, data); err != nil {
		log.Printf("account: %s moved but its row was not written: %v", txHash, err)
	} else {
		view.ID = id
	}

	return view, nil
}

// recordTransfer writes the row for a plain token transfer this account just
// made. It reads the receipt's own Transfer log, so the log index, block and
// sender are the chain's values, never guesses.
func (service *AccountService) recordTransfer(ctx context.Context, account string, target string, txHash string, data []byte) (uint, error) {
	if service.Transfers == nil || service.Users == nil || service.Token == "" {
		return 0, nil
	}
	if !strings.EqualFold(target, service.Token) {
		return 0, nil
	}

	to, amount, ok := decodeTransfer(data)
	if !ok {
		return 0, nil
	}

	var (
		from        string
		logIndex    uint
		blockNumber uint64
		blockTime   time.Time
		readErr     error
	)
	for attempt := 0; attempt < 4; attempt += 1 {
		from, logIndex, blockNumber, blockTime, readErr = service.Chain.PaymentLog(ctx, txHash, to, amount)
		if readErr == nil {
			break
		}
		time.Sleep(400 * time.Millisecond)
	}
	if readErr != nil {
		return 0, readErr
	}

	user, err := service.Users.EnsureByAddress(ctx, account)
	if err != nil {
		return 0, err
	}

	row := model.Transfer{
		UserID: user.ID, Account: account,
		TxHash: txHash, LogIndex: logIndex, BlockNumber: blockNumber, BlockTime: blockTime,
		From: from, To: to, Amount: amount, Status: "confirmed", Kind: "transfer",
	}
	saved, err := service.Transfers.UpsertAttestation(ctx, row)
	if err != nil {
		return 0, err
	}

	return saved.ID, nil
}

// decodeTransfer reads transfer(address,uint256) calldata.
func decodeTransfer(data []byte) (string, uint64, bool) {
	if len(data) != 68 || hex.EncodeToString(data[:4]) != transferSelector {
		return "", 0, false
	}
	address := "0x" + hex.EncodeToString(data[16:36])
	amount := new(big.Int).SetBytes(data[36:68])
	if !amount.IsUint64() {
		return "", 0, false
	}
	return address, amount.Uint64(), true
}
