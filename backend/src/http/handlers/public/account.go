package publichandler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
)

func DeployAccount(c *gin.Context) {
	if accountService == nil {
		response.Failure(c, apperror.Error("handler: account not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		Account string `json:"account"`
		PkHash  string `json:"pkHash"`
		Salt    string `json:"salt"`
	}
	if err := c.ShouldBindJSON(&input); err != nil || input.PkHash == "" || input.Salt == "" {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	view, err := accountService.Deploy(c.Request.Context(), input.Account, input.PkHash, input.Salt)
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, view)
}
