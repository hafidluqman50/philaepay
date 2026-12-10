package agent

import (
	"github.com/gin-gonic/gin"

	agenthandler "philaepay/backend/src/http/handlers/agent"
	"philaepay/backend/src/http/middleware"
	"philaepay/backend/src/repository"
)

func RegisterRoutes(rg *gin.RouterGroup, auth *repository.AuthRepository) {
	protected := rg.Group("/")
	protected.Use(middleware.RequireAccount(auth))

	protected.GET("/session", agenthandler.Session)
	protected.POST("/session/grant", agenthandler.GrantSession)
	protected.POST("/session/revoke", agenthandler.Revoke)
	protected.POST("/chat", agenthandler.Chat)
	protected.POST("/chat/stream", agenthandler.ChatStream)
	protected.POST("/analyzer/run", agenthandler.Analyze)
	protected.GET("/analyzer/findings", agenthandler.Findings)
	protected.POST("/subscriptions/detect", agenthandler.Detect)
	protected.POST("/subscriptions/accept", agenthandler.Accept)
	protected.POST("/executor/preflight", agenthandler.Preflight)
	protected.POST("/executor/pay", agenthandler.Pay)
	protected.POST("/grants", agenthandler.CreateGrant)
	protected.GET("/grants", agenthandler.ListGrants)
	protected.DELETE("/grants/:id", agenthandler.RevokeGrant)
	protected.POST("/decisions", agenthandler.CreateDecision)
	protected.POST("/decisions/:id", agenthandler.Decide)
}
