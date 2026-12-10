package bootstrap

import (
	"context"
	"fmt"
	"log"
	"math/big"
	"net/http"
	"os"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"

	"philaepay/backend/src/config"
	agenthandler "philaepay/backend/src/http/handlers/agent"
	customerhandler "philaepay/backend/src/http/handlers/customer"
	publichandler "philaepay/backend/src/http/handlers/public"
	"philaepay/backend/src/http/routes"
	"philaepay/backend/src/indexer"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service"
	agentsvc "philaepay/backend/src/service/agent"
	"philaepay/backend/src/service/external"
	"philaepay/backend/src/service/renewal"
)

func Run() {
	cfg := config.Load()

	database, err := gorm.Open(postgres.Open(cfg.DatabaseURL), &gorm.Config{})
	if err != nil {
		panic(err)
	}

	if len(os.Args) > 1 && os.Args[1] == "migrate" {
		if err := Migrate(database); err != nil {
			panic(err)
		}

		fmt.Println("migrate complete")
		return
	}

	if err := Migrate(database); err != nil {
		panic(err)
	}

	registry := repository.NewRegistry(database)

	// The signer is the authority for the session key: the chain client reads
	// sessions(account, Signer.KeyHash()), so it cannot be constructed with a key
	// the agent has no way to sign for (0010 §3.1). An unconfigured signer yields
	// an empty key, which leaves the client unconfigured and CanPay false.
	signer, err := agentsvc.NewAgentSigner(cfg.Agent.SignerSeed, cfg.Agent.SignerKeyHash)
	if err != nil {
		panic(err)
	}

	if _, missing := signer.(*agentsvc.UnconfiguredSigner); missing {
		log.Print("agent: signing key not configured, executor disabled")
	}

	sessionKey, err := signer.KeyHash(context.Background())
	if err != nil {
		sessionKey = ""
	}

	chain := external.NewClient(cfg.RPCURL, cfg.RouterAddress, cfg.TUSD8Address, sessionKey)

	serviceRegistry := service.NewRegistry(service.Config{Repos: registry, Chain: chain, Agent: cfg.Agent, Signer: signer})

	data := &agentsvc.AgentData{TransferRepo: registry.Transfers, BillRepo: registry.Bills, Chain: chain}

	// One receipt read surface: the detector reads through AgentData, which pages
	// the transfers table, so there is no adapter and no second cap (0010 §3.5).
	serviceRegistry.Subscription.Receipts = data

	if cfg.Agent.Enabled {
		if err := serviceRegistry.BuildAgent(context.Background(), cfg.Agent, serviceRegistry.AgentDeps(data)); err != nil {
			log.Printf("agent: runtime not built, /agent/chat will answer agent_disabled: %v", err)
		}
	}

	if cfg.IndexerEnabled {
		worker := &indexer.Indexer{
			Chain: chain, Users: registry.Users, Transfers: registry.Transfers,
			State: registry.Indexer,
			StartBlock: cfg.IndexerStartBlock, Chunk: cfg.IndexerChunk, MaxBackfill: cfg.IndexerMaxBackfill,
			Interval: cfg.IndexerInterval,
			ChainID:  big.NewInt(44005), Token: cfg.TUSD8Address,
		}
		go worker.Run(context.Background())
	}

	// The renewal worker pays a bill when it comes due. It goes through the same
	// PayBill as the UI, so only a live payment grant can authorize a payment, and
	// it never calls the model (0010 §3.3).
	if cfg.RenewalWorkerEnabled {
		worker := &renewal.RenewalService{
			Bills: registry.Bills, Executor: serviceRegistry.Executor,
			Interval: cfg.RenewalInterval, Window: cfg.RenewalWindowDays,
		}
		go worker.Run(context.Background())
	}

	publichandler.Configure(serviceRegistry)
	customerhandler.Configure(serviceRegistry)
	agenthandler.Configure(serviceRegistry)
	agenthandler.ConfigureData(data)

	router := gin.New()
	router.Use(gin.Logger(), gin.Recovery(), cors(cfg.FrontendOrigin))
	routes.Register(router, registry.Auth)

	if err := router.Run(":" + cfg.Port); err != nil {
		panic(err)
	}
}

func cors(origin string) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Access-Control-Allow-Origin", origin)
		c.Header("Access-Control-Allow-Headers", "Authorization, Content-Type")
		c.Header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}
