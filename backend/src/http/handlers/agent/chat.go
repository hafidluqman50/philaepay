package agenthandler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
)

// Chat runs one agent turn. It parses, validates, calls one service method and
// maps the response: no query, no rule.
func Chat(c *gin.Context) {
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

	history := make([]agentsvcTurn, 0, len(input.History))
	for _, turn := range input.History {
		history = append(history, agentsvcTurn{From: turn.From, Text: turn.Text})
	}

	result, err := chatService.Execute(c.Request.Context(), agentsvcChatInput{
		Account: c.GetString("address"),
		Message: input.Message,
		History: history,
	})
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, result)
}
