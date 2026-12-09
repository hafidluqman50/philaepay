package agenthandler

import (
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
	agentsvc "philaepay/backend/src/service/agent"
)

func parseTime(value string) (time.Time, error) {
	parsed, err := time.Parse(time.RFC3339, value)
	if err != nil {
		return time.Time{}, err
	}

	return parsed.UTC(), nil
}

// Pay runs the deterministic approval path: no model, just ExecutorService.PayBill.
// The body may carry an owner-signed approval; without one, only a live grant can
// authorize the payment.
func Pay(c *gin.Context) {
	if executorService == nil {
		response.Failure(c, apperror.Error("handler: executor not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		BillID     string            `json:"billId"`
		DecisionID uint              `json:"decisionId"`
		Amount     uint64            `json:"amount"`
		Approval   *agentsvc.Approval `json:"approval"`
	}

	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	if input.BillID == "" {
		response.Failure(c, apperror.Error("request: billId is required", http.StatusBadRequest, "invalid_request", nil))
		return
	}

	result, err := executorService.PayBill(c.Request.Context(), agentsvc.PayBillInput{
		Account: addressOf(c), BillID: input.BillID, Decision: input.DecisionID, Amount: input.Amount, Approval: input.Approval,
	})
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"receipt": result.Receipt, "txHash": result.TxHash})
}

// Preflight reports the executor's limit checks without signing anything.
func Preflight(c *gin.Context) {
	if executorService == nil {
		response.Failure(c, apperror.Error("handler: executor not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		BillID string `json:"billId"`
		Amount uint64 `json:"amount"`
	}

	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	preflight, err := executorService.Preflight(c.Request.Context(), addressOf(c), input.BillID, input.Amount)
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, preflight)
}

// Grants creates, lists and revokes standing authorizations.
func CreateGrant(c *gin.Context) {
	if executorService == nil {
		response.Failure(c, apperror.Error("handler: executor not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		BillID    string            `json:"billId"`
		Cap       uint64            `json:"cap"`
		ExpiresAt string            `json:"expiresAt"`
		Approval  *agentsvc.Approval `json:"approval"`
	}

	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	expiresAt, err := parseTime(input.ExpiresAt)
	if err != nil {
		response.Failure(c, apperror.Error("request: expiresAt must be RFC3339", http.StatusBadRequest, "invalid_request", err))
		return
	}

	grant, err := executorService.CreateGrant(c.Request.Context(), agentsvc.PaymentGrantInput{
		Account: addressOf(c), BillID: input.BillID, Cap: input.Cap, ExpiresAt: expiresAt, Approval: input.Approval,
	})
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"grant": grant})
}

func ListGrants(c *gin.Context) {
	if executorService == nil {
		response.Failure(c, apperror.Error("handler: executor not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	grants, err := executorService.ListGrants(c.Request.Context(), addressOf(c))
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"grants": grants})
}

func RevokeGrant(c *gin.Context) {
	if executorService == nil {
		response.Failure(c, apperror.Error("handler: executor not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil {
		response.Failure(c, apperror.Error("request: invalid id", http.StatusBadRequest, "invalid_request", err))
		return
	}

	if err := executorService.RevokeGrant(c.Request.Context(), addressOf(c), uint(id)); err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"ok": true})
}
