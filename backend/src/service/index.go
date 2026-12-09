package service

import (
	"context"

	"philaepay/backend/src/config"
	"philaepay/backend/src/repository"
	agentsvc "philaepay/backend/src/service/agent"
	customersvc "philaepay/backend/src/service/customer"
	"philaepay/backend/src/service/external"
	publicsvc "philaepay/backend/src/service/public"
)

type Config struct {
	Repos  *repository.Registry
	Chain  external.Client
	Agent  config.AgentConfig
	Signer agentsvc.AgentSigner
}

type Registry struct {
	Account       *customersvc.AccountService
	Activity      *customersvc.ActivityService
	Statement     *customersvc.StatementService
	Bills         *customersvc.BillsService
	Checkout      *customersvc.CheckoutService
	Payee         *customersvc.PayeeService
	Receipt       *customersvc.ReceiptService
	Auth          *publicsvc.AuthService
	AccountDeploy *publicsvc.AccountService
	Session       *agentsvc.SessionService
	Subscription  *agentsvc.SubscriptionService
	Decision      *agentsvc.DecisionService
	Executor      *agentsvc.ExecutorService
	Agent         *agentsvc.ChatService
}

func NewRegistry(cfg Config) *Registry {
	subscription := &agentsvc.SubscriptionService{
		Users: cfg.Repos.Users, Bills: cfg.Repos.Bills, Receipts: cfg.Repos.Receipts,
		Transfers: cfg.Repos.Transfers, Decisions: cfg.Repos.Decisions, Labels: cfg.Repos.Labels, Chain: cfg.Chain,
	}

	auth := &publicsvc.AuthService{Auth: cfg.Repos.Auth, Users: cfg.Repos.Users, Chain: cfg.Chain}
	checkout := &customersvc.CheckoutService{Users: cfg.Repos.Users, Receipts: cfg.Repos.Receipts, Transfers: cfg.Repos.Transfers, Chain: cfg.Chain}

	executor := &agentsvc.ExecutorService{
		Users: cfg.Repos.Users, Bills: cfg.Repos.Bills, Receipts: cfg.Repos.Receipts,
		Transfers: cfg.Repos.Transfers, Decisions: cfg.Repos.Decisions, Grants: cfg.Repos.Grants,
		Chain: cfg.Chain, Payments: checkout, Signer: cfg.Signer, Verifier: auth,
		KeyHash: cfg.Chain.AccountKeyHash, Nonces: cfg.Repos.Auth,
	}

	if reader, ok := any(cfg.Chain).(external.DigestReader); ok {
		executor.Digests = reader
	}

	if reader, ok := any(cfg.Chain).(external.SessionReader); ok {
		executor.SessionOn = reader
	}

	return &Registry{
		Account:       &customersvc.AccountService{Chain: cfg.Chain},
		Activity:      &customersvc.ActivityService{Transfers: cfg.Repos.Transfers, Receipts: cfg.Repos.Receipts, Labels: cfg.Repos.Labels},
		Statement:     &customersvc.StatementService{Transfers: cfg.Repos.Transfers, Receipts: cfg.Repos.Receipts},
		Bills:         &customersvc.BillsService{Bills: cfg.Repos.Bills},
		Checkout:      checkout,
		Payee:         &customersvc.PayeeService{Bills: cfg.Repos.Bills, Chain: cfg.Chain},
		Receipt:       &customersvc.ReceiptService{Receipts: cfg.Repos.Receipts},
		AccountDeploy: &publicsvc.AccountService{Chain: cfg.Chain, Explorer: external.NewExplorer(), Accounts: cfg.Repos.Account},
		Auth:          auth,
		Session:       &agentsvc.SessionService{Chain: cfg.Chain},
		Subscription:  subscription,
		Decision:      &agentsvc.DecisionService{Users: cfg.Repos.Users, Decisions: cfg.Repos.Decisions, Bills: cfg.Repos.Bills},
		Executor:      executor,
	}
}

// BuildAgent attaches the chat runtime to the registry. It is separate from
// NewRegistry because booting the model is allowed to fail without taking the
// rest of the server down.
func (registry *Registry) BuildAgent(ctx context.Context, cfg config.AgentConfig, deps agentsvc.RuntimeDeps) error {
	runtime, err := agentsvc.NewRuntime(ctx, cfg, deps)
	if err != nil {
		return err
	}

	registry.Agent = &agentsvc.ChatService{Config: cfg, Runtime: runtime}

	return nil
}

// AgentDeps is the assembler for RuntimeDeps, kept here so bootstrap does not
// need to know which service implements which port.
func (registry *Registry) AgentDeps(data *agentsvc.AgentData) agentsvc.RuntimeDeps {
	return agentsvc.RuntimeDeps{
		Summary:  data,
		Data:     data,
		Findings: registry.Subscription,
		Payer:    registry.Executor,
		Detector: registry.Subscription,
	}
}
