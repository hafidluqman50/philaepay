package customerhandler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
)



func Account(c *gin.Context) {
	if accountService == nil {
		response.Failure(c, apperror.Error("handler: account not configured", http.StatusInternalServerError, "internal", nil))
		return
	}
	view, err := accountService.Get(c.Request.Context(), c.GetString("address"))
	if err != nil {
		response.Failure(c, err)
		return
	}
	c.JSON(http.StatusOK, view)
}
