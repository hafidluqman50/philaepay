package customer

import (
    "context"
    "fmt"
    "time"

    "philaepay/backend/src/model"
    "philaepay/backend/src/repository"
)

type StatementCategory struct {
    Name   string `json:"name"`
    Count  int    `json:"count"`
    Amount uint64 `json:"amount"`
}

type StatementPaidBy struct {
    You   uint64 `json:"you"`
    Agent uint64 `json:"agent"`
}

type StatementView struct {
    Month      string     `json:"month"`
    In         uint64     `json:"in"`
    Out        uint64     `json:"out"`
    Net        int64      `json:"net"`
    Categories []StatementCategory `json:"categories"`
    PaidBy     StatementPaidBy `json:"paidBy"`
    Headline   string     `json:"headline"`
}

type StatementService struct {
    Transfers *repository.TransferRepository
    Receipts  *repository.ReceiptRepository
}

func (service *StatementService) Monthly(ctx context.Context, address string, month string) (StatementView, error) {
    parsed, err := time.Parse("2006-01", month)
    if err != nil {
        return StatementView{}, err
    }
    start := time.Date(parsed.Year(), parsed.Month(), 1, 0, 0, 0, 0, time.UTC)
    end := start.AddDate(0, 1, 0)

    transfers, err := service.Transfers.ListBetween(ctx, address, start, end)
    if err != nil {
        return StatementView{}, err
    }

    view := StatementView{Month: start.Format("2006-01")}
    categories := map[uint8]*StatementCategory{}

    for _, transfer := range transfers {
        if transfer.Kind == "topup" {
            continue
        }
        if transfer.To == address {
            view.In += transfer.Amount
            continue
        }

        view.Out += transfer.Amount
        receipt, found, receiptErr := service.receiptFor(ctx, transfer)
        if receiptErr != nil {
            return StatementView{}, receiptErr
        }

        category := uint8(8)
        if found {
            category = receipt.Category
            if receipt.Signer == address {
                view.PaidBy.You += receipt.Amount
            } else {
                view.PaidBy.Agent += receipt.Amount
            }
        } else {
            view.PaidBy.You += transfer.Amount
        }

        if categories[category] == nil {
            categories[category] = &StatementCategory{Name: categoryName(category)}
        }
        categories[category].Count++
        categories[category].Amount += transfer.Amount
    }

    view.Net = int64(view.In) - int64(view.Out)
    view.Categories = orderedCategories(categories)
    view.Headline = service.headline(ctx, address, start, view)
    return view, nil
}

func (service *StatementService) receiptFor(ctx context.Context, transfer model.Transfer) (model.Receipt, bool, error) {
    if transfer.ReceiptDigest == nil {
        return model.Receipt{}, false, nil
    }
    return service.Receipts.Get(ctx, *transfer.ReceiptDigest)
}

func (service *StatementService) headline(ctx context.Context, address string, month time.Time, view StatementView) string {
    if view.Net < 0 {
        return fmt.Sprintf("You spent %s more than you earned.", formatAmount(uint64(-view.Net)))
    }
    if view.Net > 0 {
        return fmt.Sprintf("You earned %s more than you spent.", formatAmount(uint64(view.Net)))
    }

    previousStart := month.AddDate(0, -1, 0)
    previousEnd := month
    previous, err := service.Transfers.ListBetween(ctx, address, previousStart, previousEnd)
    if err != nil {
        return ""
    }
    var previousOut uint64
    for _, transfer := range previous {
        if transfer.Kind != "topup" && transfer.From == address {
            previousOut += transfer.Amount
        }
    }
    if previousOut == 0 {
        return "You spent the same as you earned."
    }
    change := (int64(view.Out) - int64(previousOut)) * 100 / int64(previousOut)
    if change >= 0 {
        return fmt.Sprintf("You spent %d%% more than in %s.", change, previousStart.Format("January"))
    }
    return fmt.Sprintf("You spent %d%% less than in %s.", -change, previousStart.Format("January"))
}

func categoryName(category uint8) string {
    switch category {
    case 0:
        return "Groceries"
    case 1:
        return "Subscriptions"
    case 2:
        return "Digital goods"
    case 3:
        return "Restaurants"
    case 4:
        return "Utilities"
    case 5:
        return "Salary"
    case 6:
        return "Transfers"
    case 7:
        return "Other"
    default:
        return "No receipt"
    }
}

func orderedCategories(categories map[uint8]*StatementCategory) []StatementCategory {
    order := []uint8{1, 0, 4, 8}
    result := make([]StatementCategory, 0, len(categories))
    for _, category := range order {
        if categories[category] != nil {
            result = append(result, *categories[category])
        }
    }
    return result
}

func formatAmount(amount uint64) string {
    whole := amount / 1_000_000
    fraction := amount % 1_000_000
    if fraction%10_000 == 0 {
        return fmt.Sprintf("%d.%02d", whole, fraction/10_000)
    }
    return fmt.Sprintf("%d.%03d", whole, fraction/1_000)
}
