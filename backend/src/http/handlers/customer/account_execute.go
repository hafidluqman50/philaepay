package customerhandler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
	customersvc "philaepay/backend/src/service/customer"
)

func AccountExecute(c *gin.Context) {
	if accountService == nil {
		response.Failure(c, apperror.Error("handler: account not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		Target    string `json:"target"`
		Value     string `json:"value"`
		Data      string `json:"data"`
		Nonce     string `json:"nonce"`
		Signature string `json:"signature"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	view, err := accountService.Execute(c.Request.Context(), customersvc.AccountExecuteInput{
		Account:   c.GetString("address"),
		Target:    input.Target,
		Value:     input.Value,
		Data:      input.Data,
		Nonce:     input.Nonce,
		Signature: input.Signature,
	})
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, view)
}
