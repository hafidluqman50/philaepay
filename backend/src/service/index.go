package service

import (
	"philaepay/backend/src/repository"
	agentsvc "philaepay/backend/src/service/agent"
	customersvc "philaepay/backend/src/service/customer"
	"philaepay/backend/src/service/external"
	publicsvc "philaepay/backend/src/service/public"
)

type Config struct {
	Repos *repository.Registry
	Chain external.Client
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
	Analyzer      *agentsvc.AnalyzerService
	Decision      *agentsvc.DecisionService
	Executor      *agentsvc.ExecutorService
}

func NewRegistry(cfg Config) *Registry {
	return &Registry{
		Account:       &customersvc.AccountService{Chain: cfg.Chain},
		Activity:      &customersvc.ActivityService{Transfers: cfg.Repos.Transfers, Receipts: cfg.Repos.Receipts, Labels: cfg.Repos.Labels},
		Statement:     &customersvc.StatementService{Transfers: cfg.Repos.Transfers, Receipts: cfg.Repos.Receipts},
		Bills:         &customersvc.BillsService{Bills: cfg.Repos.Bills},
		Checkout:      &customersvc.CheckoutService{Users: cfg.Repos.Users, Receipts: cfg.Repos.Receipts, Transfers: cfg.Repos.Transfers, Chain: cfg.Chain},
		Payee:         &customersvc.PayeeService{Bills: cfg.Repos.Bills, Chain: cfg.Chain},
		Receipt:       &customersvc.ReceiptService{Receipts: cfg.Repos.Receipts},
		AccountDeploy: &publicsvc.AccountService{Chain: cfg.Chain, Explorer: external.NewExplorer(), Accounts: cfg.Repos.Account},
		Auth:          &publicsvc.AuthService{Auth: cfg.Repos.Auth, Users: cfg.Repos.Users, Chain: cfg.Chain},
		Session:       &agentsvc.SessionService{Chain: cfg.Chain},
		Analyzer:      &agentsvc.AnalyzerService{Users: cfg.Repos.Users, Bills: cfg.Repos.Bills, Receipts: cfg.Repos.Receipts, Transfers: cfg.Repos.Transfers, Decisions: cfg.Repos.Decisions},
		Decision:      &agentsvc.DecisionService{Users: cfg.Repos.Users, Decisions: cfg.Repos.Decisions, Bills: cfg.Repos.Bills},
		Executor:      &agentsvc.ExecutorService{Users: cfg.Repos.Users, Bills: cfg.Repos.Bills, Receipts: cfg.Repos.Receipts, Transfers: cfg.Repos.Transfers, Chain: cfg.Chain},
	}
}
