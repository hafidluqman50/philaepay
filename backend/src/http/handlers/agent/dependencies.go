package agenthandler

import (
    "philaepay/backend/src/service"
    agentsvc "philaepay/backend/src/service/agent"
)

var (
    sessionService  *agentsvc.SessionService
    analyzerService *agentsvc.AnalyzerService
    decisionService *agentsvc.DecisionService
    executorService *agentsvc.ExecutorService
)

func Configure(services *service.Registry) {
    sessionService = services.Session
    analyzerService = services.Analyzer
    decisionService = services.Decision
    executorService = services.Executor
}
