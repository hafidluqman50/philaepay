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

	chain := external.NewClient(cfg.RPCURL, cfg.RouterAddress, cfg.TUSD8Address, cfg.SessionKey)

	signer, err := agentsvc.NewAgentSigner(cfg.Agent.SignerSeed, cfg.Agent.SignerKeyHash)
	if err != nil {
		panic(err)
	}

	if _, missing := signer.(*agentsvc.UnconfiguredSigner); missing {
		log.Print("agent: signing key not configured, executor disabled")
	}

	serviceRegistry := service.NewRegistry(service.Config{Repos: registry, Chain: chain, Agent: cfg.Agent, Signer: signer})

	data := &agentsvc.AgentData{TransferRepo: registry.Transfers, ReceiptRepo: registry.Receipts, BillRepo: registry.Bills, Chain: chain}

	if cfg.Agent.Enabled {
		if err := serviceRegistry.BuildAgent(context.Background(), cfg.Agent, serviceRegistry.AgentDeps(data)); err != nil {
			log.Printf("agent: runtime not built, /agent/chat will answer agent_disabled: %v", err)
		}
	}

	if cfg.IndexerEnabled {
		worker := &indexer.Indexer{
			Chain: chain, Users: registry.Users, Transfers: registry.Transfers,
			Receipts: registry.Receipts, State: registry.Indexer,
			StartBlock: cfg.IndexerStartBlock, Chunk: cfg.IndexerChunk, MaxBackfill: cfg.IndexerMaxBackfill,
			Interval: cfg.IndexerInterval,
			ChainID:  big.NewInt(44005), Token: cfg.TUSD8Address,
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
