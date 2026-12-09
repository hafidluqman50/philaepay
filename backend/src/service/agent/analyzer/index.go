// Package analyzer is the role that reads real rows and records what it found.
// It cannot talk to the owner and it cannot move money: its only write is a
// decisions row.
package analyzer

import (
	"context"
	"fmt"

	"github.com/cloudwego/eino/adk"
	"github.com/cloudwego/eino/components/model"
	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/compose"

	agentcore "philaepay/backend/src/app/core/agent"
)

// Tools builds the analyzer's fixed tool slice: four readers, the detector and
// one writer that only inserts decisions.
func Tools(data agentcore.DataReader, findings agentcore.FindingWriter, detector agentcore.Detector) ([]tool.BaseTool, error) {
	transfers, err := newTransfersTool(data)
	if err != nil {
		return nil, fmt.Errorf("analyzer: build get_transfers tool: %w", err)
	}

	receipts, err := newReceiptsTool(data)
	if err != nil {
		return nil, fmt.Errorf("analyzer: build get_receipts tool: %w", err)
	}

	bills, err := newBillsTool(data)
	if err != nil {
		return nil, fmt.Errorf("analyzer: build get_bills tool: %w", err)
	}

	session, err := newSessionTool(data)
	if err != nil {
		return nil, fmt.Errorf("analyzer: build get_session tool: %w", err)
	}

	detect, err := newDetectTool(detector)
	if err != nil {
		return nil, fmt.Errorf("analyzer: build detect_subscriptions tool: %w", err)
	}

	persist, err := newPersistFindingTool(findings)
	if err != nil {
		return nil, fmt.Errorf("analyzer: build persist_finding tool: %w", err)
	}

	return []tool.BaseTool{transfers, receipts, bills, session, detect, persist}, nil
}

// New builds the analyzer agent from Tools.
func New(ctx context.Context, chatModel model.ToolCallingChatModel, data agentcore.DataReader, findings agentcore.FindingWriter, detector agentcore.Detector, maxIterations int) (adk.Agent, error) {
	tools, err := Tools(data, findings, detector)
	if err != nil {
		return nil, err
	}

	if maxIterations <= 0 {
		maxIterations = 8
	}

	agent, err := adk.NewChatModelAgent(ctx, &adk.ChatModelAgentConfig{
		Name:        "analyzer_agent",
		Description: "Reads the owner's verified receipts, transfers, bills and session, detects recurring charges, and records findings as decisions. Cannot pay and cannot talk to the owner.",
		Instruction: instructions,
		Model:       chatModel,
		ToolsConfig: adk.ToolsConfig{
			ToolsNodeConfig:    compose.ToolsNodeConfig{Tools: tools},
			EmitInternalEvents: true,
		},
		MaxIterations: maxIterations,
	})
	if err != nil {
		return nil, fmt.Errorf("analyzer: build agent: %w", err)
	}

	return agent, nil
}
