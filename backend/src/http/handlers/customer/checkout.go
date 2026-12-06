package customerhandler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
	customersvc "philaepay/backend/src/service/customer"
)

func Intent(c *gin.Context) {
	if checkoutService == nil {
		response.Failure(c, apperror.Error("handler: checkout not configured", http.StatusInternalServerError, "internal", nil))
		return
	}
	intent, err := checkoutService.CreateIntent(c.Request.Context())
	if err != nil {
		response.Failure(c, err)
		return
	}
	c.JSON(http.StatusOK, intent)
}

func Submit(c *gin.Context) {
	if checkoutService == nil {
		response.Failure(c, apperror.Error("handler: checkout not configured", http.StatusInternalServerError, "internal", nil))
		return
	}
	var input customersvc.CheckoutSubmitInput
	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}
	receipt, err := checkoutService.Submit(c.Request.Context(), c.GetString("address"), input)
	if err != nil {
		response.Failure(c, err)
		return
	}
	c.JSON(http.StatusOK, receipt)
}

func Send(c *gin.Context) {
	if checkoutService == nil {
		response.Failure(c, apperror.Error("handler: checkout not configured", http.StatusInternalServerError, "internal", nil))
		return
	}
	var input struct {
		To     string `json:"to"`
		Amount uint64 `json:"amount"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}
	view, err := checkoutService.Send(c.Request.Context(), c.GetString("address"), input.To, input.Amount)
	if err != nil {
		response.Failure(c, err)
		return
	}
	c.JSON(http.StatusOK, view)
}
