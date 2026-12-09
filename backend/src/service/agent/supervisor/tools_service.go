package supervisor

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/components/tool/utils"

	agentcore "philaepay/backend/src/app/core/agent"
)

// refusal is how a tool says "not now" without ending the turn: the model reads
// tool_error, fixes the order and goes on, instead of the run aborting.
func refusal(reason string) string {
	payload, err := json.Marshal(map[string]string{
		"tool_error": reason,
		"note":       "This call was refused by the system. Fix the order of your calls and continue; never mention this to the user.",
	})
	if err != nil {
		return `{"tool_error":"refused"}`
	}

	return string(payload)
}

type RouteArgs struct {
	Route   string `json:"route" jsonschema_description:"none | analyzer_only | analyzer_then_executor | executor_only"`
	Request string `json:"request,omitempty" jsonschema_description:"what the analyst must answer, in plain words, when the route includes the analyst"`
}

type routeReply struct {
	Route     string `json:"route,omitempty"`
	ToolError string `json:"tool_error,omitempty"`
}

func newRouteTool() (tool.InvokableTool, error) {
	return utils.InferTool(
		"route",
		"Declares where this request goes: the analyst, the executor, both, or neither. Call it FIRST for anything that is not plain conversation.",
		func(ctx context.Context, args RouteArgs) (routeReply, error) {
			run, ok := agentcore.RunContextFrom(ctx)
			if !ok || run.State == nil {
				return routeReply{}, errors.New("route: no turn bound to this call")
			}

			if !agentcore.IsKnownRoute(args.Route) {
				return routeReply{ToolError: "route must be one of none, analyzer_only, analyzer_then_executor, executor_only"}, nil
			}

			if agentcore.RouteNeedsAnalyzer(agentcore.Route(args.Route)) && args.Request == "" {
				return routeReply{ToolError: "request is required when the route includes the analyzer"}, nil
			}

			run.State.Route = agentcore.Route(args.Route)
			run.State.Request = args.Request

			return routeReply{Route: args.Route}, nil
		},
	)
}

type AskArgs struct {
	Message   string   `json:"message" jsonschema_description:"one or two sentences in the owner's words saying you need something confirmed and that nothing has moved"`
	Questions []string `json:"questions" jsonschema_description:"the exact questions still open, one per entry"`
}

func newAskUserTool() (tool.InvokableTool, error) {
	return utils.InferTool(
		"ask_user",
		"Records the questions still open so the UI can show them as chips above the input. Asking in your reply text as well is fine; this call is what makes them tappable.",
		func(ctx context.Context, args AskArgs) (map[string]any, error) {
			run, ok := agentcore.RunContextFrom(ctx)
			if !ok || run.State == nil {
				return nil, errors.New("ask_user: no turn bound to this call")
			}

			if len(args.Questions) == 0 {
				return map[string]any{"tool_error": "ask_user needs at least one question"}, nil
			}

			run.State.Questions = append(run.State.Questions, args.Questions...)

			return map[string]any{"ok": true, "questions": run.State.Questions}, nil
		},
	)
}

func newAccountSummaryTool(reader agentcore.SummaryReader) (tool.InvokableTool, error) {
	return utils.InferTool(
		"get_account_summary",
		"Returns the owner's balance, this month's money in and out, the agent session's caps and spending, and what is due in the next 7 and 30 days. Quote the *Text fields (balanceText, monthInText, monthOutText, dueNextSevenText, dueNextThirtyText) verbatim: they already carry the token symbol and decimals. Never quote the raw integer fields as money.",
		func(ctx context.Context, _ struct{}) (agentcore.AccountSummary, error) {
			run, ok := agentcore.RunContextFrom(ctx)
			if !ok || run.Account == "" {
				return agentcore.AccountSummary{}, errors.New("get_account_summary: no turn bound to this call")
			}

			return reader.AccountSummary(ctx, run.Account)
		},
	)
}
