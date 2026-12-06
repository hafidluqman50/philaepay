package customerhandler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
)

func Bills(c *gin.Context) {
	if billsService == nil {
		response.Failure(c, apperror.Error("handler: bills not configured", http.StatusInternalServerError, "internal", nil))
		return
	}
	view, err := billsService.List(c.Request.Context(), c.GetString("address"))
	if err != nil {
		response.Failure(c, err)
		return
	}
	c.JSON(http.StatusOK, view)
}
func Autopay(c *gin.Context) {
	if billsService == nil {
		response.Failure(c, apperror.Error("handler: bills not configured", http.StatusInternalServerError, "internal", nil))
		return
	}
	var input struct {
		Enabled bool `json:"enabled"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}
	view, err := billsService.SetAutopay(c.Request.Context(), c.GetString("address"), c.Param("id"), input.Enabled)
	if err != nil {
		response.Failure(c, err)
		return
	}
	c.JSON(http.StatusOK, view)
}
