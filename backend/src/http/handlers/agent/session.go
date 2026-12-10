package agenthandler

import (
	"log"
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
	agentsvc "philaepay/backend/src/service/agent"
)

func Session(c *gin.Context) {
	if sessionService == nil {
		response.Failure(c, apperror.Error("handler: session not configured", http.StatusInternalServerError, "internal", nil))
		return
	}
	view, err := sessionService.Get(c.Request.Context(), c.GetString("address"))
	if err != nil {
		response.Failure(c, err)
		return
	}
	c.JSON(http.StatusOK, view)
}

func Revoke(c *gin.Context) {
	if sessionService == nil {
		response.Failure(c, apperror.Error("handler: session not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		Key       string `json:"key"`
		Nonce     string `json:"nonce"`
		Deadline  uint64 `json:"deadline"`
		Signature string `json:"signature"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	view, err := sessionService.Revoke(c.Request.Context(), c.GetString("address"), agentsvc.RevokeInput{
		Key:       input.Key,
		Nonce:     input.Nonce,
		Deadline:  input.Deadline,
		Signature: input.Signature,
	})
	if err != nil {
		log.Printf("session: grant failed: %v", err)
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, view)
}

// GrantSession relays the owner-signed session grant. The body is the grant the
// device signed, so the caps the owner saw before signing are the caps the router
// stores (0010 §3.2).
func GrantSession(c *gin.Context) {
	if sessionService == nil {
		response.Failure(c, apperror.Error("handler: session not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		Key           string   `json:"key"`
		AgentID       string   `json:"agentId"`
		PerPaymentCap uint64   `json:"perPaymentCap"`
		DailyCap      uint64   `json:"dailyCap"`
		TotalCap      uint64   `json:"totalCap"`
		CategoryMask  uint32   `json:"categoryMask"`
		ExpiresAt     uint64   `json:"expiresAt"`
		Nonce         string   `json:"nonce"`
		Deadline      uint64   `json:"deadline"`
		MerchantIDs   []uint64 `json:"merchantIds"`
		Signature     string   `json:"signature"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	view, err := sessionService.Grant(c.Request.Context(), c.GetString("address"), agentsvc.GrantInput{
		Key:           input.Key,
		AgentID:       input.AgentID,
		PerPaymentCap: input.PerPaymentCap,
		DailyCap:      input.DailyCap,
		TotalCap:      input.TotalCap,
		CategoryMask:  input.CategoryMask,
		ExpiresAt:     input.ExpiresAt,
		Nonce:         input.Nonce,
		Deadline:      input.Deadline,
		Merchants:     input.MerchantIDs,
	}, input.Signature)
	if err != nil {
		log.Printf("session: grant failed: %v", err)
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, view)
}
