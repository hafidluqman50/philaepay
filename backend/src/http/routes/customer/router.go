package customer

import (
    "github.com/gin-gonic/gin"

    customerhandler "philaepay/backend/src/http/handlers/customer"
    "philaepay/backend/src/http/middleware"
    "philaepay/backend/src/repository"
)

func RegisterRoutes(rg *gin.RouterGroup, auth *repository.AuthRepository) {
    protected := rg.Group("/")
    protected.Use(middleware.RequireAccount(auth))

    protected.POST("/onboarding/faucet", customerhandler.Faucet)
    protected.GET("/account", customerhandler.Account)
    protected.GET("/activity", customerhandler.Activity)
    protected.GET("/statement", customerhandler.Statement)
    protected.GET("/receipts/:digest", customerhandler.Receipt)
    protected.GET("/bills", customerhandler.Bills)
    protected.GET("/payees", customerhandler.Payees)
    protected.POST("/bills/:id/autopay", customerhandler.Autopay)
    protected.POST("/checkout/intent", customerhandler.Intent)
    protected.POST("/checkout/submit", customerhandler.Submit)
    protected.POST("/checkout/relay", customerhandler.Relay)
    protected.POST("/checkout/send", customerhandler.Send)
}
