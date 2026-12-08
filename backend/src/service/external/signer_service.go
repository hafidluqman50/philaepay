package external

import (
	"crypto/ecdsa"
	"fmt"
	"math/big"
	"os"
	"strings"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
)

// Signer is the relayer key. It signs the transaction envelope only and carries
// no authority over funds: every authorization is signed by the owner's device
// or by the agent's own ML-DSA key, never here. Moving to AWS KMS replaces
// keyringSigner with a kmsSigner and nothing else changes.
type Signer interface {
	Address() (common.Address, error)
	SignTransaction(tx *types.Transaction) (*types.Transaction, error)
}

func NewSigner(chainID *big.Int) Signer {
	return &keyringSigner{chainID: chainID}
}

type keyringSigner struct {
	chainID *big.Int
}

func (signer *keyringSigner) Address() (common.Address, error) {
	key, err := relayerKey()
	if err != nil {
		return common.Address{}, err
	}

	return crypto.PubkeyToAddress(key.PublicKey), nil
}

func (signer *keyringSigner) SignTransaction(tx *types.Transaction) (*types.Transaction, error) {
	key, err := relayerKey()
	if err != nil {
		return nil, err
	}

	return types.SignTx(tx, types.NewEIP155Signer(signer.chainID), key)
}

func relayerKey() (*ecdsa.PrivateKey, error) {
	value := strings.TrimPrefix(os.Getenv("RELAYER_PRIVATE_KEY"), "0x")
	if value == "" {
		return nil, fmt.Errorf("signer: RELAYER_PRIVATE_KEY is empty")
	}

	key, err := crypto.HexToECDSA(value)
	if err != nil {
		return nil, fmt.Errorf("signer: RELAYER_PRIVATE_KEY is not a valid key: %w", err)
	}

	return key, nil
}
