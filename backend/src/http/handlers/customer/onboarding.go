package customerhandler

import (
    "net/http"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/http/response"
)



func Faucet(c *gin.Context) {
    if authService == nil {
        response.Failure(c, apperror.Error("handler: auth not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    view, err := authService.ClaimFaucet(c.Request.Context(), c.GetString("token"))
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, view)
}
