package public

import (
	"net/http"

	"github.com/gin-gonic/gin"

	publichandler "philaepay/backend/src/http/handlers/public"
	"philaepay/backend/src/repository"
)

func RegisterRoutes(rg *gin.RouterGroup, auth *repository.AuthRepository) {
	rg.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	rg.POST("/account/deploy", publichandler.DeployAccount)
	rg.GET("/account/:address/status", publichandler.AccountStatus)
	rg.POST("/auth/nonce", publichandler.Nonce)
	rg.POST("/auth/wallet", publichandler.WalletLogin)
	rg.POST("/auth/logout", publichandler.Logout)
}
