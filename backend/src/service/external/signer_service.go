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

type Role string

const (
	RoleOwner   Role = "owner"
	RoleAgent   Role = "agent"
	RoleRelayer Role = "relayer"
)

// Signer is the only place a private key is read. Moving to AWS KMS replaces
// keyringSigner with a kmsSigner and nothing else changes.
type Signer interface {
	Address(role Role) (common.Address, error)
	SignDigest(role Role, digest common.Hash) ([]byte, error)
	SignTransaction(role Role, tx *types.Transaction) (*types.Transaction, error)
}

func NewSigner(chainID *big.Int) Signer {
	return &keyringSigner{chainID: chainID}
}

type keyringSigner struct {
	chainID *big.Int
}

func (signer *keyringSigner) Address(role Role) (common.Address, error) {
	key, err := signingKey(role)
	if err != nil {
		return common.Address{}, err
	}

	return crypto.PubkeyToAddress(key.PublicKey), nil
}

// SignDigest returns the 65-byte r‖s‖v form the router expects.
func (signer *keyringSigner) SignDigest(role Role, digest common.Hash) ([]byte, error) {
	key, err := signingKey(role)
	if err != nil {
		return nil, err
	}

	signature, err := crypto.Sign(digest.Bytes(), key)
	if err != nil {
		return nil, err
	}
	signature[64] += 27

	return signature, nil
}

func (signer *keyringSigner) SignTransaction(role Role, tx *types.Transaction) (*types.Transaction, error) {
	key, err := signingKey(role)
	if err != nil {
		return nil, err
	}

	return types.SignTx(tx, types.NewEIP155Signer(signer.chainID), key)
}

func signingKey(role Role) (*ecdsa.PrivateKey, error) {
	var name string
	switch role {
	case RoleOwner:
		name = "OWNER_PRIVATE_KEY"
	case RoleAgent:
		name = "SESSION_PRIVATE_KEY"
	case RoleRelayer:
		name = "RELAYER_PRIVATE_KEY"
	default:
		return nil, fmt.Errorf("signer: unknown role %q", role)
	}

	value := strings.TrimPrefix(os.Getenv(name), "0x")
	if value == "" {
		return nil, fmt.Errorf("signer: %s is empty", name)
	}

	key, err := crypto.HexToECDSA(value)
	if err != nil {
		return nil, fmt.Errorf("signer: %s is not a valid key: %w", name, err)
	}

	return key, nil
}
