package agent

import (
    "context"
    "crypto/sha256"
    "encoding/hex"
    "fmt"
    "net/http"
    "strconv"
    "time"

    "philaepay/backend/src/model"
    "philaepay/backend/src/repository"
    apperror "philaepay/backend/src/app"
)

type DecisionService struct {
    Users     *repository.UserRepository
    Decisions *repository.DecisionRepository
    Bills     *repository.BillRepository
}

func (service *DecisionService) Decide(ctx context.Context, account string, idValue string, actionValue string) (model.Decision, error) {
    id, err := strconv.ParseUint(idValue, 10, 64)
    if err != nil {
        return model.Decision{}, apperror.Error("decision: invalid id", http.StatusBadRequest, "invalid_id", err)
    }
    action, err := parseAction(actionValue)
    if err != nil {
        return model.Decision{}, err
    }
    decision, found, err := service.Decisions.Get(ctx, uint(id))
    if err != nil {
        return model.Decision{}, err
    }
    if !found || decision.Account != account {
        return model.Decision{}, apperror.Error("decision: not found", http.StatusNotFound, "not_found", nil)
    }

    now := time.Now().UTC()
    decision.Action = action
    decision.DecidedAt = &now
    decision.Status = "decided"

    switch action {
    case 1:
        if decision.BillID != "" {
            if err := service.Bills.UpdateStatus(ctx, decision.BillID, "stopped"); err != nil {
                return model.Decision{}, err
            }
        }
    case 2:
        nextCycle := now.AddDate(0, 1, 0)
        decision.SuppressedUntil = &nextCycle
    case 3, 4:
        decision.Status = "approved"
    default:
        return model.Decision{}, apperror.Error("decision: invalid action", http.StatusBadRequest, "invalid_action", nil)
    }

    decision.Hash = decisionHash(decision, now)
    if err := service.Decisions.Update(ctx, decision); err != nil {
        return model.Decision{}, err
    }
    return decision, nil
}

func (service *DecisionService) Create(ctx context.Context, account string, billID string, actionValue string) (model.Decision, error) {
    action, err := parseAction(actionValue)
    if err != nil {
        return model.Decision{}, err
    }
    bill, found, err := service.Bills.Find(ctx, billID)
    if err != nil {
        return model.Decision{}, err
    }
    if !found || bill.Account != account {
        return model.Decision{}, apperror.Error("bill: not found", http.StatusNotFound, "not_found", nil)
    }

    cycle := time.Now().UTC().Format("2006-01")
    key := fmt.Sprintf("manual:%s:%s", billID, cycle)
    existing, found, err := service.Decisions.FindByKey(ctx, key)
    if err != nil {
        return model.Decision{}, err
    }
    if found {
        return existing, nil
    }

    now := time.Now().UTC()
    user, err := service.Users.EnsureByAddress(ctx, account)
    if err != nil {
        return model.Decision{}, err
    }

    decision := model.Decision{
        UserID:     user.ID,
        Account:    account,
        Kind:       "manual_stop",
        MerchantID: bill.MerchantID,
        BillID:     billID,
        Cycle:      cycle,
        FindingKey: key,
        Question:   fmt.Sprintf("Stop %s?", bill.Name),
        Action:     action,
        Status:     "decided",
        DecidedAt:  &now,
    }

    if action == 1 {
        if err := service.Bills.UpdateStatus(ctx, billID, "stopped"); err != nil {
            return model.Decision{}, err
        }
    }
    decision.Hash = decisionHash(decision, now)
    return service.Decisions.Create(ctx, decision)
}

func parseAction(value string) (uint8, error) {
    switch value {
    case "stop":
        return 1, nil
    case "keep":
        return 2, nil
    case "approve":
        return 3, nil
    case "autopay":
        return 4, nil
    default:
        return 0, apperror.Error("decision: invalid action", http.StatusBadRequest, "invalid_action", nil)
    }
}

func decisionHash(decision model.Decision, at time.Time) string {
    sum := sha256.Sum256([]byte(fmt.Sprintf("%d:%s:%s:%d:%d", decision.ID, decision.Account, decision.BillID, decision.Action, at.Unix())))
    return "0x" + hex.EncodeToString(sum[:])
}
