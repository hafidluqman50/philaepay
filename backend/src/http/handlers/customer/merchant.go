package customerhandler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
)

func Merchants(c *gin.Context) {
	if merchantService == nil {
		response.Failure(c, apperror.Error("handler: merchants not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	views, err := merchantService.List(c.Request.Context())
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"merchants": views})
}
