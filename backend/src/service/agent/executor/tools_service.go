package executor

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/components/tool/utils"

	apperror "philaepay/backend/src/app"
	agentcore "philaepay/backend/src/app/core/agent"
)

// toolReply is what both executor tools hand back to the model. tool_error is
// how a refusal travels without ending the turn.
type toolReply struct {
	OK        bool              `json:"ok"`
	ToolError string            `json:"tool_error,omitempty"`
	Note      string            `json:"note,omitempty"`
	TxHash    string            `json:"txHash,omitempty"`
	Receipt   any               `json:"receipt,omitempty"`
	Reasons   []string          `json:"reasons,omitempty"`
	Checks    []agentcore.Check `json:"checks,omitempty"`
	Amount    uint64            `json:"amount,omitempty"`
	Remaining uint64            `json:"remainingTotal,omitempty"`
	Decision  uint              `json:"decisionId,omitempty"`
	ExpiresAt string            `json:"expiresAt,omitempty"`
}

const unknownConsentNote = "Consent is computed by the server from an owner-signed approval or a standing grant. It cannot be expressed here."

// refusal is how a tool says "not now" without ending the turn.
func refusal(code string) string {
	payload, err := json.Marshal(map[string]string{"tool_error": code, "note": unknownConsentNote})
	if err != nil {
		return `{"tool_error":"refused"}`
	}

	return string(payload)
}

func runAccount(ctx context.Context, toolName string) (*agentcore.RunContext, error) {
	run, ok := agentcore.RunContextFrom(ctx)
	if !ok || run.Account == "" {
		return nil, errors.New(toolName + ": no turn bound to this call")
	}

	return run, nil
}

type PreflightArgs struct {
	BillID string `json:"billId" jsonschema_description:"the bill the owner is asking about"`
	Amount uint64 `json:"amount,omitempty" jsonschema_description:"base units; omit to use the bill's amount"`
}

func newPreflightTool(payer agentcore.BillPayer) (tool.InvokableTool, error) {
	return utils.InferTool(
		"preflight_payment",
		"Reads the bill and the on-chain session and returns every limit check without signing anything. Call it before submit_bill_payment, always.",
		func(ctx context.Context, args PreflightArgs) (any, error) {
			run, err := runAccount(ctx, "preflight_payment")
			if err != nil {
				return nil, err
			}

			if args.BillID == "" {
				return refusal("billId is required"), nil
			}

			preflight, err := payer.Preflight(ctx, run.Account, args.BillID, args.Amount)
			if err != nil {
				return mapError(err)
			}

			return toolReply{
				OK: preflight.OK, Reasons: preflight.Reasons, Checks: preflight.Checks,
				Amount: preflight.Amount, Remaining: preflight.RemainingTotal, Decision: preflight.DecisionID,
				ExpiresAt: preflight.ExpiresAt.Format("2006-01-02T15:04:05Z07:00"),
			}, nil
		},
	)
}

type SubmitArgs struct {
	BillID         string `json:"billId"`
	DecisionID     uint   `json:"decisionId,omitempty"`
	ExpectedAmount uint64 `json:"expectedAmount" jsonschema_description:"the amount the preflight returned; a mismatch aborts"`
}

// newSubmitTool has no `confirmed` argument on purpose. Consent comes only from
// ExecutorService.Authorize, so a model that hallucinates agreement produces a
// refusal instead of a payment.
func newSubmitTool(payer agentcore.BillPayer) (tool.InvokableTool, error) {
	return utils.InferTool(
		"submit_bill_payment",
		"Pays a bill with the agent's own key, only if the owner has already authorized it. Refuses with approval_required when they have not. There is no way to pass consent in this call.",
		func(ctx context.Context, args SubmitArgs) (any, error) {
			run, err := runAccount(ctx, "submit_bill_payment")
			if err != nil {
				return nil, err
			}

			if args.BillID == "" {
				return refusal("billId is required"), nil
			}

			if args.ExpectedAmount == 0 {
				return refusal("expectedAmount is required: read it from preflight_payment"), nil
			}

			preflight, err := payer.Preflight(ctx, run.Account, args.BillID, args.ExpectedAmount)
			if err != nil {
				return mapError(err)
			}

			if !preflight.OK {
				payload, _ := json.Marshal(map[string]any{
					"ok": false, "tool_error": "preflight_failed", "reasons": preflight.Reasons, "checks": preflight.Checks,
				})

				return string(payload), nil
			}

			if preflight.Amount != args.ExpectedAmount {
				return refusal("expectedAmount does not match the bill"), nil
			}

			result, err := payer.PayBill(ctx, agentcore.PayBillInput{
				Account: run.Account, BillID: args.BillID, Decision: args.DecisionID, Amount: args.ExpectedAmount,
			})
			if err != nil {
				return mapError(err)
			}

			if result.TxHash == "" {
				return refusal("the payment returned no transaction hash"), nil
			}

			return toolReply{OK: true, TxHash: result.TxHash, Receipt: result.Receipt, Amount: result.Receipt.Amount}, nil
		},
	)
}

// mapError turns an AppError into a tool_error payload so the model can explain
// the refusal instead of the run failing.
func mapError(err error) (any, error) {
	var appError *apperror.AppError
	if errors.As(err, &appError) {
		payload, marshalErr := json.Marshal(map[string]string{"ok": "false", "tool_error": appError.Code, "note": appError.Message})
		if marshalErr != nil {
			return refusal(appError.Code), nil
		}

		return string(payload), nil
	}

	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return nil, err
	}

	return map[string]any{"ok": false, "tool_error": "executor_failed", "note": "The payment path failed before anything was signed."}, nil
}
