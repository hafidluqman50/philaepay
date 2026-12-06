package response

import (
    "errors"
    "net/http"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
)

func Failure(c *gin.Context, err error) {
    var appError *apperror.AppError
    if errors.As(err, &appError) {
        c.JSON(appError.StatusCode, gin.H{"error": gin.H{"code": appError.Code, "message": appError.Message}})
        return
    }
    c.JSON(http.StatusInternalServerError, gin.H{"error": gin.H{"code": "internal", "message": "server: unexpected error"}})
}
