package routes

import (
    "github.com/gin-gonic/gin"

    agentroutes "philaepay/backend/src/http/routes/agent"
    customerroutes "philaepay/backend/src/http/routes/customer"
    publicroutes "philaepay/backend/src/http/routes/public"
    "philaepay/backend/src/repository"
)

func Register(router *gin.Engine, auth *repository.AuthRepository) {
    api := router.Group("/api/v1")
    publicroutes.RegisterRoutes(api.Group("/public"), auth)
    customerroutes.RegisterRoutes(api.Group("/customer"), auth)
    agentroutes.RegisterRoutes(api.Group("/agent"), auth)
}
