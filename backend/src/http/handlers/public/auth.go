package publichandler

import (
    "net/http"
    "strings"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/http/response"
)

func Nonce(c *gin.Context) {
    if authService == nil {
        response.Failure(c, apperror.Error("handler: auth not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    var input struct {
        Address string `json:"address"`
    }
    if err := c.ShouldBindJSON(&input); err != nil {
        response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
        return
    }
    view, err := authService.RequestNonce(c.Request.Context(), input.Address)
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, view)
}

func WalletLogin(c *gin.Context) {
    if authService == nil {
        response.Failure(c, apperror.Error("handler: auth not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    var input struct {
        Address   string `json:"address"`
        Nonce     string `json:"nonce"`
        Signature string `json:"signature"`
    }
    if err := c.ShouldBindJSON(&input); err != nil {
        response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
        return
    }
    view, err := authService.WalletLogin(c.Request.Context(), input.Address, input.Nonce, input.Signature)
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, view)
}

func Logout(c *gin.Context) {
    token := strings.TrimSpace(strings.TrimPrefix(c.GetHeader("Authorization"), "Bearer "))
    if err := authService.Logout(c.Request.Context(), token); err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, gin.H{})
}
