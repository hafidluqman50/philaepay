package customerhandler

import (
	"philaepay/backend/src/service"
	customersvc "philaepay/backend/src/service/customer"
	publicsvc "philaepay/backend/src/service/public"
)

var (
	transferService  *customersvc.TransferService
	merchantService  *customersvc.MerchantService
	accountService   *customersvc.AccountService
	activityService  *customersvc.ActivityService
	statementService *customersvc.StatementService
	billsService     *customersvc.BillsService
	checkoutService  *customersvc.CheckoutService
	payeeService     *customersvc.PayeeService
	receiptService   *customersvc.ReceiptService
	authService      *publicsvc.AuthService
)

func Configure(services *service.Registry) {
	accountService = services.Account
	activityService = services.Activity
	statementService = services.Statement
	billsService = services.Bills
	transferService = services.Transfer
	merchantService = services.Merchant
	checkoutService = services.Checkout
	payeeService = services.Payee
	receiptService = services.Receipt
	authService = services.Auth
}
