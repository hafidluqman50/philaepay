package agenthandler

import (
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
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, view)
}
