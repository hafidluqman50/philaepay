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
    protected.POST("/session/revoke", agenthandler.RevokeSession)
    protected.POST("/analyzer/run", agenthandler.Analyze)
    protected.GET("/analyzer/findings", agenthandler.Findings)
    protected.POST("/decisions", agenthandler.CreateDecision)
    protected.POST("/decisions/:id", agenthandler.Decide)
    protected.POST("/executor/pay", agenthandler.Pay)
}
