package agent

import (
	"context"
	"crypto/mldsa"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"net/http"
	"strings"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/crypto"
	apperror "philaepay/backend/src/app"
)

// AgentSigner is the only seam through which the executor obtains a signature.
// It holds the agent's own ML-DSA-65 key: there is no secp256k1 path and no
// access to the owner's key or the relayer's key anywhere in this package.
type AgentSigner interface {
	PublicKey(ctx context.Context) ([]byte, error)
	KeyHash(ctx context.Context) (string, error)
	Sign(ctx context.Context, digest []byte) ([]byte, error)
}

// ErrAgentKeyMissing is the one refusal the signer produces when no key is
// configured. It is a stable code the handler, the tool and the UI all read.
func ErrAgentKeyMissing(cause error) *apperror.AppError {
	return apperror.Error("executor: agent signing key is not configured", http.StatusServiceUnavailable, "agent_key_missing", cause)
}

// NewAgentSigner returns an ML-DSA-65 signer when the seed is present, and an
// UnconfiguredSigner that refuses every call when it is not. There is no
// fallback: not to RELAYER_PRIVATE_KEY, not to the owner's device key.
func NewAgentSigner(seed string, keyHash string) (AgentSigner, error) {
	if strings.TrimSpace(seed) == "" {
		return &UnconfiguredSigner{}, nil
	}

	seedBytes, err := decodeSeed(seed)
	if err != nil {
		return nil, fmt.Errorf("agent: AGENT_MLDSA_SEED is not a 32-byte hex or base64 seed: %w", err)
	}

	privateKey, err := mldsa.NewPrivateKey(mldsa.MLDSA65(), seedBytes)
	if err != nil {
		return nil, fmt.Errorf("agent: derive ML-DSA-65 key: %w", err)
	}

	publicKey := privateKey.PublicKey().Bytes()
	derived := HashPublicKey(publicKey)

	if strings.TrimSpace(keyHash) != "" && !strings.EqualFold(strings.TrimSpace(keyHash), derived) {
		return nil, fmt.Errorf("agent: AGENT_PK_HASH does not match keccak256(publicKey) derived from AGENT_MLDSA_SEED")
	}

	return &MLDSAAgentSigner{privateKey: privateKey, publicKey: publicKey, keyHash: derived}, nil
}

type MLDSAAgentSigner struct {
	privateKey *mldsa.PrivateKey
	publicKey  []byte
	keyHash    string
}

func (signer *MLDSAAgentSigner) PublicKey(ctx context.Context) ([]byte, error) {
	return signer.publicKey, nil
}

func (signer *MLDSAAgentSigner) KeyHash(ctx context.Context) (string, error) {
	return signer.keyHash, nil
}

// Sign signs the 32-byte digest directly, which is what the router's
// IMLDSAVerifier.verify(publicKey, digest, signature) checks.
func (signer *MLDSAAgentSigner) Sign(ctx context.Context, digest []byte) ([]byte, error) {
	return signer.privateKey.Sign(nil, digest, nil)
}

var _ AgentSigner = (*MLDSAAgentSigner)(nil)

// UnconfiguredSigner is what the server uses when AGENT_MLDSA_SEED is absent.
// Every method refuses with agent_key_missing so the executor is disabled while
// reading data still works.
type UnconfiguredSigner struct{}

func (signer *UnconfiguredSigner) PublicKey(ctx context.Context) ([]byte, error) {
	return nil, ErrAgentKeyMissing(nil)
}

func (signer *UnconfiguredSigner) KeyHash(ctx context.Context) (string, error) {
	return "", ErrAgentKeyMissing(nil)
}

func (signer *UnconfiguredSigner) Sign(ctx context.Context, digest []byte) ([]byte, error) {
	return nil, ErrAgentKeyMissing(nil)
}

var _ AgentSigner = (*UnconfiguredSigner)(nil)

// HashPublicKey is keccak256(publicKey) as 0x-hex, the session key the router
// stores for this agent.
func HashPublicKey(publicKey []byte) string {
	return crypto.Keccak256Hash(publicKey).Hex()
}

// EncodeMLDSASignature packs the signature exactly as the router decodes it:
// abi.decode(signature, (bytes, bytes)) and keccak256(publicKey) == signer.
func EncodeMLDSASignature(publicKey []byte, signature []byte) (string, error) {
	args := abi.Arguments{{Type: mustType("bytes")}, {Type: mustType("bytes")}}

	packed, err := args.Pack(publicKey, signature)
	if err != nil {
		return "", err
	}

	return "0x" + hex.EncodeToString(packed), nil
}

// DecodeMLDSASignature splits an abi.encode(bytes, bytes) payload back into the
// public key and the signature, so the verifier can check both.
func DecodeMLDSASignature(payload string) ([]byte, []byte, error) {
	raw, err := hex.DecodeString(strings.TrimPrefix(strings.TrimSpace(payload), "0x"))
	if err != nil {
		return nil, nil, fmt.Errorf("agent: signature payload is not hex")
	}

	args := abi.Arguments{{Type: mustType("bytes")}, {Type: mustType("bytes")}}
	values, err := args.Unpack(raw)
	if err != nil || len(values) != 2 {
		return nil, nil, fmt.Errorf("agent: signature payload is not abi.encode(bytes, bytes)")
	}

	publicKey, ok := values[0].([]byte)
	if !ok {
		return nil, nil, fmt.Errorf("agent: signature payload has no public key")
	}

	signature, ok := values[1].([]byte)
	if !ok {
		return nil, nil, fmt.Errorf("agent: signature payload has no signature")
	}

	return publicKey, signature, nil
}

// HexPublicKey is the wire form public.AuthService.Verify expects.
func HexPublicKey(publicKey []byte) string {
	return "0x" + hex.EncodeToString(publicKey)
}

func decodeSeed(seed string) ([]byte, error) {
	trimmed := strings.TrimSpace(seed)

	if len(trimmed) == mldsa.PrivateKeySize*2 {
		if decoded, err := hex.DecodeString(trimmed); err == nil {
			return decoded, nil
		}
	}

	if decoded, err := base64.StdEncoding.DecodeString(trimmed); err == nil && len(decoded) == mldsa.PrivateKeySize {
		return decoded, nil
	}

	if decoded, err := base64.RawStdEncoding.DecodeString(trimmed); err == nil && len(decoded) == mldsa.PrivateKeySize {
		return decoded, nil
	}

	return nil, fmt.Errorf("expected %d bytes", mldsa.PrivateKeySize)
}

func mustType(name string) abi.Type {
	value, err := abi.NewType(name, "", nil)
	if err != nil {
		panic(err)
	}

	return value
}
