package agenthandler

import (
	"philaepay/backend/src/service"
	agentsvc "philaepay/backend/src/service/agent"
)

var (
	sessionService      *agentsvc.SessionService
	subscriptionService *agentsvc.SubscriptionService
	decisionService     *agentsvc.DecisionService
	executorService     *agentsvc.ExecutorService
	chatService         *agentsvc.ChatService
	agentData           *agentsvc.AgentData
)

func Configure(services *service.Registry) {
	sessionService = services.Session
	subscriptionService = services.Subscription
	decisionService = services.Decision
	executorService = services.Executor
	chatService = services.Agent
}

// ConfigureData hands the handlers the read surface the subscription endpoints
// need when they must run detection without the model.
func ConfigureData(data *agentsvc.AgentData) {
	agentData = data
}
