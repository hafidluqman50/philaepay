package agent

import (
    "context"
    "fmt"
    "time"

    "philaepay/backend/src/model"
    "philaepay/backend/src/repository"
)

type Finding struct {
    Kind       string   `json:"kind"`
    MerchantID uint64   `json:"merchantId"`
    Question   string   `json:"question"`
    DecisionID uint     `json:"decisionId"`
    Actions    []string `json:"actions"`
}

type FindingsView struct {
    Findings []Finding `json:"findings"`
}

type AnalyzerService struct {
    Users      *repository.UserRepository
    Bills      *repository.BillRepository
    Receipts   *repository.ReceiptRepository
    Transfers  *repository.TransferRepository
    Decisions  *repository.DecisionRepository
}

func (service *AnalyzerService) Analyze(ctx context.Context, account string, month string) (FindingsView, error) {
    parsed, err := time.Parse("2006-01", month)
    if err != nil {
        return FindingsView{}, err
    }
    cycle := parsed.Format("2006-01")
    findings := make([]Finding, 0)

    bills, err := service.Bills.ListByAccount(ctx, account)
    if err != nil {
        return FindingsView{}, err
    }
    receipts, err := service.Receipts.ListByAccount(ctx, account)
    if err != nil {
        return FindingsView{}, err
    }

    for _, bill := range bills {
        if bill.Name != "CloudBox" {
            continue
        }
        if bill.Status == "stopped" || !bill.Autopay || bill.LastUsedAt == nil {
            continue
        }
        latestPayment := time.Time{}
        for _, receipt := range receipts {
            if receipt.MerchantID == bill.MerchantID && receipt.BlockTime.After(latestPayment) {
                latestPayment = receipt.BlockTime
            }
        }
        olderThanPayment := latestPayment.IsZero() || bill.LastUsedAt.Before(latestPayment)
        if !olderThanPayment && time.Now().UTC().Sub(*bill.LastUsedAt) < 30*24*time.Hour {
            continue
        }
        if bill.NextDue.Sub(time.Now().UTC()) > 3*24*time.Hour {
            continue
        }
        question := fmt.Sprintf("%s renews in %d days. Not opened in %d days. Stop it?", bill.Name, daysBetween(time.Now().UTC(), bill.NextDue), int(time.Now().UTC().Sub(*bill.LastUsedAt).Hours()/24))
        decision, err := service.ensureDecision(ctx, account, "unused_subscription", bill.MerchantID, bill.ID, cycle, question)
        if err != nil {
            return FindingsView{}, err
        }
        if decision.ID != 0 {
            findings = append(findings, Finding{Kind: "unused_subscription", MerchantID: bill.MerchantID, Question: question, DecisionID: decision.ID, Actions: []string{"stop", "keep"}})
        }
    }

    newsReceipts := make([]model.Receipt, 0)
    for _, receipt := range receipts {
        if receipt.MerchantID == 4 {
            newsReceipts = append(newsReceipts, receipt)
        }
    }
    if len(newsReceipts) >= 2 {
        previous := newsReceipts[len(newsReceipts)-2]
        current := newsReceipts[len(newsReceipts)-1]
        if current.Amount > previous.Amount {
            question := fmt.Sprintf("News+ rose from %s to %s. Keep it?", formatAmount(previous.Amount), formatAmount(current.Amount))
            decision, decisionErr := service.ensureDecision(ctx, account, "price_increase", 4, "", cycle, question)
            if decisionErr != nil {
                return FindingsView{}, decisionErr
            }
            if decision.ID != 0 {
                findings = append(findings, Finding{Kind: "price_increase", MerchantID: 4, Question: question, DecisionID: decision.ID, Actions: []string{"keep"}})
            }
        }
    }

    transfers, err := service.Transfers.ListBetween(ctx, account, time.Date(parsed.Year(), parsed.Month(), 1, 0, 0, 0, 0, time.UTC), parsed.AddDate(0, 1, 0))
    if err != nil {
        return FindingsView{}, err
    }
    var in uint64
    var out uint64
    for _, transfer := range transfers {
        if transfer.Kind == "topup" {
            continue
        }
        if transfer.To == account {
            in += transfer.Amount
        }
        if transfer.From == account {
            out += transfer.Amount
        }
    }
    if out > in {
        question := fmt.Sprintf("You spent %s more than you earned.", formatAmount(out-in))
        decision, decisionErr := service.ensureDecision(ctx, account, "spend_above_income", 0, "", cycle, question)
        if decisionErr != nil {
            return FindingsView{}, decisionErr
        }
        if decision.ID != 0 {
            findings = append(findings, Finding{Kind: "spend_above_income", Question: question, DecisionID: decision.ID, Actions: []string{"keep"}})
        }
    }

    return FindingsView{Findings: findings}, nil
}

func (service *AnalyzerService) ensureDecision(ctx context.Context, account string, kind string, merchantID uint64, billID string, cycle string, question string) (model.Decision, error) {
    key := fmt.Sprintf("%s:%d:%s", kind, merchantID, cycle)
    existing, found, err := service.Decisions.FindByKey(ctx, key)
    if err != nil {
        return model.Decision{}, err
    }
    if found {
        if existing.SuppressedUntil != nil && time.Now().UTC().Before(*existing.SuppressedUntil) {
            return model.Decision{}, nil
        }
        return existing, nil
    }
    user, err := service.Users.EnsureByAddress(ctx, account)
    if err != nil {
        return model.Decision{}, err
    }

    return service.Decisions.Create(ctx, model.Decision{
        UserID:     user.ID,
        Account:    account,
        Kind:       kind,
        MerchantID: merchantID,
        BillID:     billID,
        Cycle:      cycle,
        FindingKey: key,
        Question:   question,
        Action:     0,
        Status:     "pending",
    })
}

func (service *AnalyzerService) ListFindings(ctx context.Context, account string, month string) (FindingsView, error) {
    parsed, err := time.Parse("2006-01", month)
    if err != nil {
        return FindingsView{}, err
    }
    decisions, err := service.Decisions.ListPending(ctx, account, parsed.Format("2006-01"))
    if err != nil {
        return FindingsView{}, err
    }
    findings := make([]Finding, 0, len(decisions))
    for _, decision := range decisions {
        actions := []string{"keep"}
        if decision.Kind == "unused_subscription" {
            actions = []string{"stop", "keep"}
        }
        findings = append(findings, Finding{
            Kind:       decision.Kind,
            MerchantID: decision.MerchantID,
            Question:   decision.Question,
            DecisionID: decision.ID,
            Actions:    actions,
        })
    }
    return FindingsView{Findings: findings}, nil
}

func daysBetween(from time.Time, to time.Time) int {
    days := int(to.Sub(from).Hours() / 24)
    if days < 0 {
        return 0
    }
    return days
}

func formatAmount(amount uint64) string {
    whole := amount / 1_000_000
    fraction := amount % 1_000_000
    if fraction%10_000 == 0 {
        return fmt.Sprintf("%d.%02d", whole, fraction/10_000)
    }
    return fmt.Sprintf("%d.%03d", whole, fraction/1_000)
}
