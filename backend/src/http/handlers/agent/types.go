package agenthandler

import (
	agentsvc "philaepay/backend/src/service/agent"

	"github.com/gin-gonic/gin"
)

// The handler binds straight into the service types; these aliases keep the
// handler readable without exporting a second copy of every field.
type agentsvcTurn = agentsvc.Turn

type agentsvcChatInput = agentsvc.ChatInput

// addressOf reads the account the middleware bound to this request.
func addressOf(c *gin.Context) string {
	return c.GetString("address")
}
