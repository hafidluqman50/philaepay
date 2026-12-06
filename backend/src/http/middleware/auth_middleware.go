package middleware

import (
    "net/http"
    "strings"
    "time"

    "github.com/gin-gonic/gin"

    "philaepay/backend/src/repository"
)

func RequireAccount(auth *repository.AuthRepository) gin.HandlerFunc {
    return func(c *gin.Context) {
        token := bearerToken(c)
        session, found, err := auth.ResolveToken(c.Request.Context(), token, time.Now().UTC())
        if err != nil {
            c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": gin.H{"code": "internal", "message": "auth: token lookup failed"}})
            return
        }
        if !found || session.Address == "" {
            c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": gin.H{"code": "unauthorized", "message": "auth: token required"}})
            return
        }
        c.Set("address", session.Address)
        c.Set("token", token)
        c.Next()
    }
}

func RequireSession(auth *repository.AuthRepository) gin.HandlerFunc {
    return func(c *gin.Context) {
        token := bearerToken(c)
        session, found, err := auth.ResolveToken(c.Request.Context(), token, time.Now().UTC())
        if err != nil {
            c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": gin.H{"code": "internal", "message": "auth: token lookup failed"}})
            return
        }
        if !found {
            c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": gin.H{"code": "unauthorized", "message": "auth: token required"}})
            return
        }
        c.Set("address", session.Address)
        c.Set("token", token)
        c.Next()
    }
}

func bearerToken(c *gin.Context) string {
    header := c.GetHeader("Authorization")
    if strings.HasPrefix(header, "Bearer ") {
        return strings.TrimPrefix(header, "Bearer ")
    }
    return ""
}
