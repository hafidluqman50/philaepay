package agent

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/cloudwego/eino/adk"
	"github.com/cloudwego/eino/schema"
	extopenai "github.com/cloudwego/eino-ext/libs/acl/openai"

	apperror "philaepay/backend/src/app"
	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/config"
)

// ChatService owns one turn: build the messages, bind the run context, invoke the
// compiled graph, return the last supervisor text.
type ChatService struct {
	Config  config.AgentConfig
	Runtime *Runtime
}

type ChatInput struct {
	Account string
	Message string
	History []Turn
}

type Turn struct {
	From string `json:"from"`
	Text string `json:"text"`
}

type ChatResult struct {
	Reply     string         `json:"reply"`
	Questions []string       `json:"questions"`
	Cards     []agentcore.Card `json:"cards"`
	Findings  []agentcore.Finding `json:"findings"`
	Payment   *agentcore.PaymentResult `json:"payment,omitempty"`
	Refusal   string         `json:"refusal,omitempty"`
}

// Execute runs one turn. An empty Reply is not replaced with a canned sentence:
// the handler answers 502 agent_no_reply instead.
func (service *ChatService) Execute(ctx context.Context, input ChatInput) (ChatResult, error) {
	if service.Runtime == nil {
		return ChatResult{}, apperror.Error("agent: the agent runtime is not configured", http.StatusServiceUnavailable, "agent_disabled", nil)
	}

	message := strings.TrimSpace(input.Message)
	if message == "" {
		return ChatResult{}, apperror.Error("agent: message is required", http.StatusBadRequest, "invalid_request", nil)
	}

	state := &agentcore.TurnState{
		Account:  input.Account,
		Messages: service.messages(input),
	}

	run := &agentcore.RunContext{Account: input.Account, State: state, Cards: &state.Cards}
	ctx = agentcore.WithRunContext(ctx, run)

	result, err := service.Runtime.Graph.Invoke(ctx, state)
	if err != nil {
		return ChatResult{}, fmt.Errorf("agent: turn failed: %w", err)
	}

	if result == nil {
		return ChatResult{}, apperror.Error("agent: the turn produced no state", http.StatusBadGateway, "agent_no_reply", nil)
	}

	reply := strings.TrimSpace(result.Reply)
	if reply == "" {
		return ChatResult{}, apperror.Error("agent: the model returned no text", http.StatusBadGateway, "agent_no_reply", nil)
	}

	// The supervisor is the only role whose text reaches the owner. The notes the
	// analyzer and executor left are stripped out before they leave this method.
	return ChatResult{
		Reply:     reply,
		Questions: result.Questions,
		Cards:     result.Cards,
		Findings:  result.Findings,
		Payment:   result.Payment,
		Refusal:   result.Refusal,
	}, nil
}

// messages builds the model input: the carried history, oldest first, then the
// owner's new message. The cap keeps a long chat from growing the prompt without
// bound.
func (service *ChatService) messages(input ChatInput) []*schema.Message {
	limit := service.Config.HistoryTurns
	if limit <= 0 {
		limit = 8
	}

	history := input.History
	if len(history) > limit*2 {
		history = history[len(history)-(limit*2):]
	}

	messages := make([]*schema.Message, 0, len(history)+1)
	for _, turn := range history {
		text := strings.TrimSpace(turn.Text)
		if text == "" {
			continue
		}

		if turn.From == "agent" {
			messages = append(messages, schema.AssistantMessage(text, nil))
			continue
		}

		messages = append(messages, schema.UserMessage(text))
	}

	return append(messages, schema.UserMessage(strings.TrimSpace(input.Message)))
}

// supervisorNode runs the supervisor and takes its text as the turn's reply.
func (runtime *Runtime) supervisorNode(ctx context.Context, state *agentcore.TurnState) (*agentcore.TurnState, error) {
	if state == nil {
		return nil, fmt.Errorf("agent: supervisor node started without state")
	}

	var text strings.Builder
	if err := runtime.runNode(ctx, "supervisor", runtime.Supervisor, state, state.Messages, &text); err != nil {
		return state, err
	}

	if trimmed := strings.TrimSpace(text.String()); trimmed != "" {
		state.Reply = trimmed
	}

	// The supervisor runs again after the analyst or executor, so the route is
	// announced once per turn instead of on every visit.
	if route := string(state.Route); route != "" && !state.RouteAnnounced {
		state.RouteAnnounced = true
		agentcore.Emit(ctx, agentcore.Event{Type: "route", Role: "supervisor", Route: route, Text: state.Request})
	}

	return state, nil
}

// analyzerNode runs the analyzer with the supervisor's request and hands its
// output back as a System note. Its text never becomes the reply.
func (runtime *Runtime) analyzerNode(ctx context.Context, state *agentcore.TurnState) (*agentcore.TurnState, error) {
	if state == nil {
		return nil, fmt.Errorf("agent: analyzer node started without state")
	}

	request := state.Request
	if strings.TrimSpace(request) == "" {
		request = lastUserText(state)
	}

	var text strings.Builder
	if err := runtime.runNode(ctx, "analyzer", runtime.Analyzer, state, []adk.Message{schema.UserMessage(request)}, &text); err != nil {
		return state, err
	}

	state.Analyzed = true
	state.Messages = append(state.Messages, schema.UserMessage(
		"System note: the analyst finished. Its findings and figures:\n\n"+strings.TrimSpace(text.String())+
			"\n\nRelay them to the owner in your own words, with the same numbers.",
	))

	return state, nil
}

// executorNode runs the executor and hands its output back as a System note.
func (runtime *Runtime) executorNode(ctx context.Context, state *agentcore.TurnState) (*agentcore.TurnState, error) {
	if state == nil {
		return nil, fmt.Errorf("agent: executor node started without state")
	}

	var text strings.Builder
	if err := runtime.runNode(ctx, "executor", runtime.Executor, state, []adk.Message{schema.UserMessage(lastUserText(state))}, &text); err != nil {
		return state, err
	}

	state.Executed = true
	state.Messages = append(state.Messages, schema.UserMessage(
		"System note: the executor finished. Its result:\n\n"+strings.TrimSpace(text.String())+
			"\n\nTell the owner exactly what it says. If it reports a refusal, say that nothing was signed and nothing moved.",
	))

	return state, nil
}

// emitMessage forwards what the model actually produced: text as it arrives and
// the tools it decided to call. Nothing is synthesised.
func emitMessage(ctx context.Context, role string, message *schema.Message) {
	if message == nil {
		return
	}

	// The model's own reasoning, forwarded as it arrives. This is not a label the
	// UI invents: it is the `reasoning_content` the provider streamed.
	if reasoning, ok := extopenai.GetReasoningContent(message); ok && strings.TrimSpace(reasoning) != "" {
		agentcore.Emit(ctx, agentcore.Event{Type: "thinking", Role: role, Text: reasoning})
	}

	if message.Content != "" {
		agentcore.Emit(ctx, agentcore.Event{Type: "delta", Role: role, Text: message.Content})
	}

	for _, call := range message.ToolCalls {
		agentcore.Emit(ctx, agentcore.Event{Type: "tool", Role: role, Tool: call.Function.Name, Phase: "start"})
	}
}

// runNode is the one loop over an agent's event stream. Checkpointing is not
// used: a turn is one request and its questions travel in the reply.
func (runtime *Runtime) runNode(ctx context.Context, role string, runner *adk.Runner, state *agentcore.TurnState, messages []adk.Message, text *strings.Builder) error {
	if runner == nil {
		return fmt.Errorf("agent: a role runner is not configured")
	}

	agentcore.Emit(ctx, agentcore.Event{Type: "phase", Role: role})

	events := runner.Run(ctx, messages)

	for {
		event, ok := events.Next()
		if !ok {
			return nil
		}

		if event.Err != nil {
			return event.Err
		}

		if event.Action != nil && event.Action.Interrupted != nil {
			continue
		}

		if event.Output == nil || event.Output.MessageOutput == nil {
			continue
		}

		output := event.Output.MessageOutput
		if output.Role == schema.Tool {
			if output.ToolName != "" {
				agentcore.Emit(ctx, agentcore.Event{Type: "tool", Role: role, Tool: output.ToolName, Phase: "end"})
			}
			continue
		}

		if output.Role != schema.Assistant {
			continue
		}

		if output.Message != nil {
			appendText(text, output.Message.Content)
			emitMessage(ctx, role, output.Message)
		}

		if output.MessageStream != nil {
			if err := readStream(ctx, role, output.MessageStream, text); err != nil {
				return err
			}
		}
	}
}

func readStream(ctx context.Context, role string, stream *schema.StreamReader[*schema.Message], text *strings.Builder) error {
	defer stream.Close()

	for {
		chunk, err := stream.Recv()
		if errors.Is(err, io.EOF) {
			return nil
		}

		if err != nil {
			return err
		}

		if chunk != nil {
			appendText(text, chunk.Content)
			emitMessage(ctx, role, chunk)
		}
	}
}

func appendText(text *strings.Builder, value string) {
	if value == "" {
		return
	}

	text.WriteString(value)
}

func lastUserText(state *agentcore.TurnState) string {
	for index := len(state.Messages) - 1; index >= 0; index-- {
		message := state.Messages[index]
		if message != nil && message.Role == schema.User && !strings.HasPrefix(message.Content, "System note:") {
			return message.Content
		}
	}

	return ""
}


