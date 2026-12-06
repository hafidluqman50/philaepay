package customerhandler

import (
    "net/http"

    "github.com/gin-gonic/gin"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/http/response"
)



func Activity(c *gin.Context) {
    if activityService == nil {
        response.Failure(c, apperror.Error("handler: activity not configured", http.StatusInternalServerError, "internal", nil))
        return
    }
    view, err := activityService.List(c.Request.Context(), c.GetString("address"), c.DefaultQuery("limit", "20"))
    if err != nil {
        response.Failure(c, err)
        return
    }
    c.JSON(http.StatusOK, view)
}
