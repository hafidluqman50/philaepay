package agenthandler

import (
    "net/http"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/http/response"
)

func RevokeSession(c *gin.Context) {
    if sessionService == nil {
        response.Failure(c, apperror.Error("handler: session not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    view, err := sessionService.Revoke(c.Request.Context(), c.GetString("address"))
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, view)
}
