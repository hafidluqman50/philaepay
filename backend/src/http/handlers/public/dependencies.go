package publichandler

import (
    "philaepay/backend/src/service"
    publicsvc "philaepay/backend/src/service/public"
)

var authService *publicsvc.AuthService

func Configure(services *service.Registry) {
    authService = services.Auth
}
