package agenthandler

import (
    "net/http"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/http/response"
)

func CreateDecision(c *gin.Context) {
    if decisionService == nil {
        response.Failure(c, apperror.Error("handler: decisions not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    var input struct {
        BillID string `json:"billId"`
        Action string `json:"action"`
    }
    if err := c.ShouldBindJSON(&input); err != nil {
        response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
        return
    }
    decision, err := decisionService.Create(c.Request.Context(), c.GetString("address"), input.BillID, input.Action)
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, decision)
}

func Decide(c *gin.Context) {
    if decisionService == nil {
        response.Failure(c, apperror.Error("handler: decisions not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    var input struct {
        Action string `json:"action"`
    }
    if err := c.ShouldBindJSON(&input); err != nil {
        response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
        return
    }
    decision, err := decisionService.Decide(c.Request.Context(), c.GetString("address"), c.Param("id"), input.Action)
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, decision)
}
