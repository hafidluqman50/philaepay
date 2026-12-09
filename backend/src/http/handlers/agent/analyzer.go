package agenthandler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
)

// Analyze runs detection and the five deterministic rule sets, writes the
// decisions rows and returns the findings with their decision ids.
func Analyze(c *gin.Context) {
	if subscriptionService == nil {
		response.Failure(c, apperror.Error("handler: analyzer not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		Month string `json:"month"`
	}

	_ = c.ShouldBindJSON(&input)

	view, err := subscriptionService.Analyze(c.Request.Context(), addressOf(c), input.Month)
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, view)
}

// Findings is the read-only view. It writes nothing.
func Findings(c *gin.Context) {
	if subscriptionService == nil {
		response.Failure(c, apperror.Error("handler: analyzer not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	view, err := subscriptionService.ListFindings(c.Request.Context(), addressOf(c), c.Query("month"))
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, view)
}
