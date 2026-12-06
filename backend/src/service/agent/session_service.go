package agent

import (
    "context"
    "time"

    "philaepay/backend/src/service/external"
)

type AgentSessionView struct {
    Active        bool      `json:"active"`
    PerPaymentCap uint64    `json:"perPaymentCap"`
    DailyCap      uint64    `json:"dailyCap"`
    TotalCap      uint64    `json:"totalCap"`
    SpentTotal    uint64    `json:"spentTotal"`
    ExpiresAt     time.Time `json:"expiresAt"`
    SessionKey    string    `json:"sessionKey"`
    Merchants     []string  `json:"merchants"`
}

type RevokeView struct {
    TxHash string `json:"txHash"`
}

type SessionService struct {
    Chain external.Client
}

func (service *SessionService) Get(ctx context.Context, account string) (AgentSessionView, error) {
    stored, err := service.Chain.Session(ctx, account)
    if err != nil {
        return AgentSessionView{}, err
    }
    return AgentSessionView{
        Active:        stored.Active,
        PerPaymentCap: stored.PerPaymentCap,
        DailyCap:      stored.DailyCap,
        TotalCap:      stored.TotalCap,
        SpentTotal:    stored.SpentTotal,
        ExpiresAt:     stored.ExpiresAt,
        SessionKey:    stored.SessionKey,
        Merchants:     stored.Merchants,
    }, nil
}

func (service *SessionService) Revoke(ctx context.Context, account string) (RevokeView, error) {
    txHash, err := service.Chain.Revoke(ctx)
    if err != nil {
        return RevokeView{}, err
    }
    return RevokeView{TxHash: txHash}, nil
}
