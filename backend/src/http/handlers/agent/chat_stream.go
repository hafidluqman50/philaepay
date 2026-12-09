package agenthandler

import (
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/http/response"
	agentsvc "philaepay/backend/src/service/agent"
)

// ChatStream runs the same turn as Chat and forwards every event the runtime
// produced: the role starting, the supervisor's route, model deltas, tool calls,
// then the final result. It never invents a step; if the runtime is quiet, the
// stream is quiet.
func ChatStream(c *gin.Context) {
	if chatService == nil {
		response.Failure(c, apperror.Error("agent: the agent is not configured", http.StatusServiceUnavailable, "agent_disabled", nil))
		return
	}

	var input struct {
		Message string `json:"message"`
		History []struct {
			From string `json:"from"`
			Text string `json:"text"`
		} `json:"history"`
	}

	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	history := make([]agentsvc.Turn, 0, len(input.History))
	for _, turn := range input.History {
		history = append(history, agentsvc.Turn{From: turn.From, Text: turn.Text})
	}

	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "no-cache")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")
	c.Status(http.StatusOK)

	send := func(event any) bool {
		payload, err := json.Marshal(event)
		if err != nil {
			return false
		}
		if _, err := fmt.Fprintf(c.Writer, "data: %s\n\n", payload); err != nil {
			return false
		}
		c.Writer.Flush()
		return true
	}

	// The graph is synchronous, so it runs beside the writer and reports through
	// a channel. A full channel drops the event instead of stalling the turn.
	events := make(chan agentcore.Event, 256)
	done := make(chan struct{})

	ctx := agentcore.WithEmitter(c.Request.Context(), func(event agentcore.Event) {
		select {
		case events <- event:
		default:
		}
	})

	type outcome struct {
		result agentsvc.ChatResult
		err    error
	}
	finished := make(chan outcome, 1)

	go func() {
		result, err := chatService.Execute(ctx, agentsvc.ChatInput{
			Account: c.GetString("address"),
			Message: input.Message,
			History: history,
		})
		finished <- outcome{result: result, err: err}
	}()

	for {
		select {
		case event := <-events:
			if !send(event) {
				return
			}
		case out := <-finished:
			// Drain what is already queued before the terminal frame.
			for {
				select {
				case event := <-events:
					if !send(event) {
						return
					}
					continue
				default:
				}
				break
			}

			if out.err != nil {
				send(agentcore.Event{Type: "error", Error: out.err.Error()})
				close(done)
				return
			}

			send(map[string]any{"type": "done", "result": out.result})
			close(done)
			return
		case <-c.Request.Context().Done():
			return
		}
	}
}
