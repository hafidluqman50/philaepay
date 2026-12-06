package customerhandler

import (
    "net/http"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/http/response"
)



func Statement(c *gin.Context) {
    if statementService == nil {
        response.Failure(c, apperror.Error("handler: statement not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    view, err := statementService.Monthly(c.Request.Context(), c.GetString("address"), c.Query("month"))
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, view)
}
