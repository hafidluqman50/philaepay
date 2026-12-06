package customerhandler

import (
    "net/http"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/http/response"
)

func Payees(c *gin.Context) {
    if payeeService == nil {
        response.Failure(c, apperror.Error("handler: payees not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    view, err := payeeService.List(c.Request.Context(), c.GetString("address"))
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, view)
}
