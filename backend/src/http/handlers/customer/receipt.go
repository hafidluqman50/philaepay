package customerhandler

import (
    "net/http"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/http/response"
)



func Receipt(c *gin.Context) {
    if receiptService == nil {
        response.Failure(c, apperror.Error("handler: receipts not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    view, err := receiptService.Get(c.Request.Context(), c.Param("digest"))
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, view)
}
