package customerhandler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
	customersvc "philaepay/backend/src/service/customer"
)

func Relay(c *gin.Context) {
	if checkoutService == nil {
		response.Failure(c, apperror.Error("handler: checkout not configured", http.StatusInternalServerError, "internal", nil))
		return
	}
	var input customersvc.RelayInput
	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}
	view, err := checkoutService.SubmitRelay(c.Request.Context(), c.GetString("address"), input)
	if err != nil {
		response.Failure(c, err)
		return
	}
	c.JSON(http.StatusOK, view)
}
