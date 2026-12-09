package agent

import (
	"context"
	"fmt"

	einoopenai "github.com/cloudwego/eino-ext/components/model/openai"
	"github.com/cloudwego/eino/adk"
	"github.com/cloudwego/eino/components/model"
	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/compose"

	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/config"
	"philaepay/backend/src/service/agent/analyzer"
	"philaepay/backend/src/service/agent/executor"
	"philaepay/backend/src/service/agent/supervisor"
)

// Runtime holds the three agents, their runners and the compiled graph. It is
// built once at boot and shared by every turn.
type Runtime struct {
	Graph      compose.Runnable[*agentcore.TurnState, *agentcore.TurnState]
	Supervisor *adk.Runner
	Analyzer   *adk.Runner
	Executor   *adk.Runner
}

// RuntimeDeps is every port the roles are allowed to see.
type RuntimeDeps struct {
	Summary  agentcore.SummaryReader
	Data     agentcore.DataReader
	Findings agentcore.FindingWriter
	Payer    agentcore.BillPayer
	Detector agentcore.Detector
}

// NewChatModel builds the one model client. The base URL has to be exactly
// OPENAI_BASE_URL: eino-ext appends /chat/completions, and this host returns 404
// for anything but /provider/v1/chat/completions.
func NewChatModel(ctx context.Context, config config.AgentConfig) (model.ToolCallingChatModel, error) {
	if config.APIKey == "" {
		return nil, fmt.Errorf("agent: OPENAI_API_KEY is empty")
	}

	return einoopenai.NewChatModel(ctx, &einoopenai.ChatModelConfig{
		APIKey:  config.APIKey,
		Model:   config.Model,
		BaseURL: config.BaseURL,
		Timeout: config.Timeout,
	})
}

// NewRuntime builds the model, the three role agents, and the graph that runs
// supervisor -> (analyzer | executor) -> supervisor.
func NewRuntime(ctx context.Context, cfg config.AgentConfig, deps RuntimeDeps) (*Runtime, error) {
	chatModel, err := NewChatModel(ctx, cfg)
	if err != nil {
		return nil, err
	}

	supervisorAgent, err := supervisor.New(ctx, chatModel, deps.Summary, cfg.MaxIterations)
	if err != nil {
		return nil, err
	}

	analyzerAgent, err := analyzer.New(ctx, chatModel, deps.Data, deps.Findings, deps.Detector, cfg.MaxIterations)
	if err != nil {
		return nil, err
	}

	executorAgent, err := executor.New(ctx, chatModel, deps.Payer, cfg.MaxIterations)
	if err != nil {
		return nil, err
	}

	runtime := &Runtime{
		Supervisor: adk.NewRunner(ctx, adk.RunnerConfig{Agent: supervisorAgent, EnableStreaming: true}),
		Analyzer:   adk.NewRunner(ctx, adk.RunnerConfig{Agent: analyzerAgent, EnableStreaming: true}),
		Executor:   adk.NewRunner(ctx, adk.RunnerConfig{Agent: executorAgent, EnableStreaming: true}),
	}

	graph, err := runtime.buildGraph(ctx)
	if err != nil {
		return nil, err
	}

	runtime.Graph = graph

	return runtime, nil
}

// SupervisorTools, AnalyzerTools and ExecutorTools expose each role's registered
// tool slice, so a test asserts the boundary instead of trusting it.
func SupervisorTools(summary agentcore.SummaryReader) ([]tool.BaseTool, error) {
	return supervisor.Tools(summary)
}

func AnalyzerTools(data agentcore.DataReader, findings agentcore.FindingWriter, detector agentcore.Detector) ([]tool.BaseTool, error) {
	return analyzer.Tools(data, findings, detector)
}

func ExecutorTools(payer agentcore.BillPayer) ([]tool.BaseTool, error) {
	return executor.Tools(payer)
}

const maxGraphSteps = 8

func (runtime *Runtime) buildGraph(ctx context.Context) (compose.Runnable[*agentcore.TurnState, *agentcore.TurnState], error) {
	graph := compose.NewGraph[*agentcore.TurnState, *agentcore.TurnState]()

	nodes := map[string]func(context.Context, *agentcore.TurnState) (*agentcore.TurnState, error){
		"supervisor": runtime.supervisorNode,
		"analyzer":   runtime.analyzerNode,
		"executor":   runtime.executorNode,
	}

	for name, node := range nodes {
		if err := graph.AddLambdaNode(name, compose.InvokableLambda(node)); err != nil {
			return nil, fmt.Errorf("agent: add node %s: %w", name, err)
		}
	}

	if err := graph.AddEdge(compose.START, "supervisor"); err != nil {
		return nil, fmt.Errorf("agent: add start edge: %w", err)
	}

	branch := compose.NewGraphBranch(func(ctx context.Context, state *agentcore.TurnState) (string, error) {
		if state.NeedsAnalyzer() {
			return "analyzer", nil
		}

		if state.NeedsExecutor() {
			return "executor", nil
		}

		return compose.END, nil
	}, map[string]bool{"analyzer": true, "executor": true, compose.END: true})

	if err := graph.AddBranch("supervisor", branch); err != nil {
		return nil, fmt.Errorf("agent: add supervisor branch: %w", err)
	}

	if err := graph.AddEdge("analyzer", "supervisor"); err != nil {
		return nil, fmt.Errorf("agent: add analyzer edge: %w", err)
	}

	if err := graph.AddEdge("executor", "supervisor"); err != nil {
		return nil, fmt.Errorf("agent: add executor edge: %w", err)
	}

	return graph.Compile(ctx, compose.WithMaxRunSteps(maxGraphSteps))
}
