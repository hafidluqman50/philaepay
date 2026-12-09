// Package supervisor is the one role whose words reach the owner. Its tools
// declare where a request goes and ask questions; it has no tool that can move
// money, so compromising its prompt cannot reach the router.
package supervisor

import (
	"context"
	"fmt"

	"github.com/cloudwego/eino/adk"
	"github.com/cloudwego/eino/components/model"
	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/compose"

	agentcore "philaepay/backend/src/app/core/agent"
)

// Tools builds the supervisor's fixed tool slice. It contains no bill payer: the
// boundary is tool registration, not the prompt.
func Tools(summary agentcore.SummaryReader) ([]tool.BaseTool, error) {
	routeTool, err := newRouteTool()
	if err != nil {
		return nil, fmt.Errorf("supervisor: build route tool: %w", err)
	}

	askUserTool, err := newAskUserTool()
	if err != nil {
		return nil, fmt.Errorf("supervisor: build ask_user tool: %w", err)
	}

	summaryTool, err := newAccountSummaryTool(summary)
	if err != nil {
		return nil, fmt.Errorf("supervisor: build get_account_summary tool: %w", err)
	}

	return []tool.BaseTool{routeTool, askUserTool, summaryTool}, nil
}

// New builds the supervisor agent from Tools.
func New(ctx context.Context, chatModel model.ToolCallingChatModel, summary agentcore.SummaryReader, maxIterations int) (adk.Agent, error) {
	tools, err := Tools(summary)
	if err != nil {
		return nil, err
	}

	if maxIterations <= 0 {
		maxIterations = 8
	}

	agent, err := adk.NewChatModelAgent(ctx, &adk.ChatModelAgentConfig{
		Name:        "supervisor_agent",
		Description: "Talks to the owner, routes each request, asks the questions the analyzer needs, and never moves money.",
		Instruction: instructions,
		Model:       chatModel,
		ToolsConfig: adk.ToolsConfig{
			ToolsNodeConfig:    compose.ToolsNodeConfig{Tools: tools},
			EmitInternalEvents: true,
		},
		MaxIterations: maxIterations,
	})
	if err != nil {
		return nil, fmt.Errorf("supervisor: build agent: %w", err)
	}

	return agent, nil
}
