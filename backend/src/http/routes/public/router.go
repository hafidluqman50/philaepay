package public

import (
	"net/http"

	"github.com/gin-gonic/gin"

	publichandler "philaepay/backend/src/http/handlers/public"
	"philaepay/backend/src/http/middleware"
	"philaepay/backend/src/repository"
)

func RegisterRoutes(rg *gin.RouterGroup, auth *repository.AuthRepository) {
	rg.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	rg.POST("/auth/nonce", publichandler.Nonce)
	rg.POST("/auth/wallet", publichandler.WalletLogin)
	rg.POST("/auth/logout", publichandler.Logout)
	rg.POST("/onboarding/email/code", publichandler.EmailCode)
	rg.POST("/onboarding/email/verify", publichandler.EmailVerify)

	bind := rg.Group("/")
	bind.Use(middleware.RequireSession(auth))
	bind.POST("/onboarding/bind", publichandler.Bind)
}
