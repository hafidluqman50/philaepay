package config

import (
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Port                 string
	DatabaseURL          string
	FrontendOrigin       string
	RenewalWorkerEnabled bool
	SessionKey           string
	RPCURL               string
	TUSD8Address         string
	RouterAddress        string
	FaucetAddress        string
	IndexerEnabled       bool
	IndexerStartBlock    uint64
	IndexerChunk         uint64
	IndexerInterval      time.Duration
}

func Load() Config {
	loadDotEnv()
	return Config{
		Port:                 env("PORT", "8080"),
		DatabaseURL:          env("DATABASE_URL", "postgres://philaepay:philaepay@127.0.0.1:5433/philaepay?sslmode=disable"),
		FrontendOrigin:       env("FRONTEND_ORIGIN", "http://localhost:3000"),
		RenewalWorkerEnabled: envBool("RENEWAL_WORKER_ENABLED", false),
		SessionKey:           env("SESSION_KEY", ""),
		RPCURL:               env("RPC_URL", "https://rpc-test.qday.info"),
		TUSD8Address:         env("TUSD8_ADDRESS", "0x456569838f1d43009A91ebA4263147Afd7233483"),
		RouterAddress:        env("ROUTER_ADDRESS", ""),
		FaucetAddress:        env("FAUCET_ADDRESS", env("RELAYER_ADDRESS", "")),
		IndexerEnabled:       envBool("INDEXER_ENABLED", true),
		IndexerStartBlock:    envUint("INDEXER_START_BLOCK", 0),
		IndexerChunk:         envUint("INDEXER_CHUNK", 1000),
		IndexerInterval:      time.Duration(envUint("INDEXER_POLL_SECONDS", 5)) * time.Second,
	}
}

func loadDotEnv() {
	data, err := os.ReadFile(".env")
	if err != nil {
		return
	}
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, found := strings.Cut(line, "=")
		if !found || key == "" {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.Trim(strings.TrimSpace(value), "\"")
		if os.Getenv(key) == "" {
			_ = os.Setenv(key, value)
		}
	}
}

func env(key string, fallback string) string {
	value := os.Getenv(key)
	if value == "" {
		return fallback
	}
	return value
}

func envUint(key string, fallback uint64) uint64 {
	value := os.Getenv(key)
	if value == "" {
		return fallback
	}
	parsed, err := strconv.ParseUint(value, 10, 64)
	if err != nil {
		return fallback
	}
	return parsed
}

func envBool(key string, fallback bool) bool {
	value := os.Getenv(key)
	if value == "" {
		return fallback
	}
	parsed, err := strconv.ParseBool(value)
	if err != nil {
		return fallback
	}
	return parsed
}
