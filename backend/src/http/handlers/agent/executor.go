package agenthandler

import (
    "net/http"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/http/response"
)

func Pay(c *gin.Context) {
    if executorService == nil {
        response.Failure(c, apperror.Error("handler: executor not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    var input struct {
        BillID string `json:"billId"`
    }
    if err := c.ShouldBindJSON(&input); err != nil {
        response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
        return
    }
    receipt, err := executorService.PayBill(c.Request.Context(), c.GetString("address"), input.BillID)
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, receipt)
}
