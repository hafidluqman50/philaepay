// Package executor is the only role that may move money, and the only way it
// can is through ExecutorService, which computes consent itself. The model has
// no argument that can express "the owner said yes", so a hallucinated consent
// produces a refusal, not a payment.
package executor

import (
	"context"
	"fmt"

	"github.com/cloudwego/eino/adk"
	"github.com/cloudwego/eino/components/model"
	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/compose"

	agentcore "philaepay/backend/src/app/core/agent"
)

// Tools builds the executor's fixed tool slice: one reader that checks the
// limits, and one submitter whose only authority is ExecutorService.Authorize.
func Tools(payer agentcore.BillPayer) ([]tool.BaseTool, error) {
	preflight, err := newPreflightTool(payer)
	if err != nil {
		return nil, fmt.Errorf("executor: build preflight_payment tool: %w", err)
	}

	submit, err := newSubmitTool(payer)
	if err != nil {
		return nil, fmt.Errorf("executor: build submit_bill_payment tool: %w", err)
	}

	return []tool.BaseTool{preflight, submit}, nil
}

// New builds the executor agent from Tools.
func New(ctx context.Context, chatModel model.ToolCallingChatModel, payer agentcore.BillPayer, maxIterations int) (adk.Agent, error) {
	tools, err := Tools(payer)
	if err != nil {
		return nil, err
	}

	if maxIterations <= 0 {
		maxIterations = 8
	}

	agent, err := adk.NewChatModelAgent(ctx, &adk.ChatModelAgentConfig{
		Name:        "executor_agent",
		Description: "Checks a bill against the on-chain session and pays it with the agent's own ML-DSA-65 key, only when the owner has already authorized this bill.",
		Instruction: instructions,
		Model:       chatModel,
		ToolsConfig: adk.ToolsConfig{
			ToolsNodeConfig:    compose.ToolsNodeConfig{Tools: tools},
			EmitInternalEvents: true,
		},
		MaxIterations: maxIterations,
	})
	if err != nil {
		return nil, fmt.Errorf("executor: build agent: %w", err)
	}

	return agent, nil
}
