package publichandler

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/http/response"
	publicsvc "philaepay/backend/src/service/public"
)

func DeployAccount(c *gin.Context) {
	if accountService == nil {
		response.Failure(c, apperror.Error("handler: account not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	var input struct {
		Account   string `json:"account"`
		PkHash    string `json:"pkHash"`
		Salt      string `json:"salt"`
		Timestamp int64  `json:"timestamp"`
		Signature string `json:"signature"`
		PublicKey string `json:"publicKey"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		response.Failure(c, apperror.Error("request: invalid body", http.StatusBadRequest, "invalid_request", err))
		return
	}

	view, err := accountService.Deploy(c.Request.Context(), publicsvc.DeployRequest{
		Account:   input.Account,
		PkHash:    input.PkHash,
		Salt:      input.Salt,
		Timestamp: input.Timestamp,
		Signature: input.Signature,
		PublicKey: input.PublicKey,
		IPHash:    hashIP(c.ClientIP()),
	})
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, view)
}

func AccountStatus(c *gin.Context) {
	if accountService == nil {
		response.Failure(c, apperror.Error("handler: account not configured", http.StatusInternalServerError, "internal", nil))
		return
	}

	address := strings.TrimSpace(c.Param("address"))
	if address == "" {
		response.Failure(c, apperror.Error("request: missing address", http.StatusBadRequest, "invalid_request", nil))
		return
	}

	view, err := accountService.Status(c.Request.Context(), address)
	if err != nil {
		response.Failure(c, err)
		return
	}

	c.JSON(http.StatusOK, view)
}

func hashIP(ip string) string {
	if ip == "" {
		return ""
	}

	sum := sha256.Sum256([]byte(ip))

	return hex.EncodeToString(sum[:])
}
