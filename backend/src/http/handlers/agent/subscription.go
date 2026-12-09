package agenthandler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
	agentsvc "philaepay/backend/src/service/agent"
)

// Detect reports recurring merchants found in verified receipts. It writes no
// decision row, so the demo can show detection on its own.
func Detect(c *gin.Context) {
	if subscriptionService == nil {
		response.Failure(c, apperror.Error("handler: detector not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		WindowDays int `json:"windowDays"`
	}

	_ = c.ShouldBindJSON(&input)

	candidates, err := subscriptionService.Candidates(c.Request.Context(), addressOf(c), input.WindowDays)
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"candidates": candidates})
}

// Accept turns a detected subscription into a bill. It is the only endpoint that
// creates a bill for an account, and it is idempotent on (account, merchantId):
// accepting the same merchant twice returns the row that already exists.
func Accept(c *gin.Context) {
	if subscriptionService == nil {
		response.Failure(c, apperror.Error("handler: detector not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		MerchantID   uint64 `json:"merchantId"`
		Amount       uint64 `json:"amount"`
		IntervalDays int    `json:"intervalDays"`
		NextDue      string `json:"nextDue"`
		Name         string `json:"name"`
		Category     uint8  `json:"category"`
	}

	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	nextDue, err := parseTime(input.NextDue)
	if err != nil {
		response.Failure(c, apperror.Error("request: nextDue must be RFC3339", http.StatusBadRequest, "invalid_request", err))
		return
	}

	bill, err := subscriptionService.Accept(c.Request.Context(), agentsvc.AcceptInput{
		Account: addressOf(c), MerchantID: input.MerchantID, Amount: input.Amount,
		IntervalDays: input.IntervalDays, NextDue: nextDue, Name: input.Name, Category: input.Category,
	})
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"bill": bill})
}
