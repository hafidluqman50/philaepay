package customerhandler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
	customersvc "philaepay/backend/src/service/customer"
)

// Label sets or replaces the owner's label on one transfer.
func Label(c *gin.Context) {
	if transferService == nil {
		response.Failure(c, apperror.Error("handler: transfers not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		response.Failure(c, apperror.Error("request: id must be a number", http.StatusBadRequest, "invalid_request", err))
		return
	}

	var input struct {
		Kind         string `json:"kind"`
		IntervalDays int    `json:"intervalDays"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	transfer, err := transferService.Label(c.Request.Context(), c.GetString("address"), uint(id), customersvc.LabelInput{Kind: input.Kind, IntervalDays: input.IntervalDays})
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, transfer)
}

func Unlabel(c *gin.Context) {
	if transferService == nil {
		response.Failure(c, apperror.Error("handler: transfers not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		response.Failure(c, apperror.Error("request: id must be a number", http.StatusBadRequest, "invalid_request", err))
		return
	}

	if err := transferService.Unlabel(c.Request.Context(), c.GetString("address"), uint(id)); err != nil {
		response.Failure(c, err)
		return
	}

	c.Status(http.StatusNoContent)
}

func Labeled(c *gin.Context) {
	if transferService == nil {
		response.Failure(c, apperror.Error("handler: transfers not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	transfers, err := transferService.ListLabeled(c.Request.Context(), c.GetString("address"), c.Query("label"))
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"transfers": transfers})
}
