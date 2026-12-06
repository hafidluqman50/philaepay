package agenthandler

import (
    "net/http"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/http/response"
)

func Analyze(c *gin.Context) {
    if analyzerService == nil {
        response.Failure(c, apperror.Error("handler: analyzer not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    var input struct {
        Month string `json:"month"`
    }
    _ = c.ShouldBindJSON(&input)
    view, err := analyzerService.Analyze(c.Request.Context(), c.GetString("address"), input.Month)
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, view)
}

func Findings(c *gin.Context) {
    if analyzerService == nil {
        response.Failure(c, apperror.Error("handler: analyzer not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    view, err := analyzerService.ListFindings(c.Request.Context(), c.GetString("address"), c.Query("month"))
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, view)
}
