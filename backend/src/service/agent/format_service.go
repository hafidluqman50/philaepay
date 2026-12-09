package agent

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

// The executor's check labels are fixed so the approval card reads the same
// every time: the backend supplies both the label and the value.

func billStatus(status string) string {
	if status == "" {
		return "active"
	}

	return status
}

func activeValue(active bool) string {
	if active {
		return "active"
	}

	return "not active"
}

func categoryValue(category uint8) string {
	return "category " + strconv.FormatUint(uint64(category), 10)
}

func merchantValue(allowed bool) string {
	if allowed {
		return "on your allowlist"
	}

	return "not on your allowlist"
}

func payoutValue(pinned bool) string {
	if pinned {
		return "Pinned when you allowed this merchant"
	}

	return "Payout has moved"
}

func keyValue(matches bool) string {
	if matches {
		return "registered session key"
	}

	return "not the registered session key"
}

func decisionValue(id uint) string {
	if id == 0 {
		return "autopay decision will be recorded"
	}

	return "decision " + strconv.FormatUint(uint64(id), 10)
}

// formatMicros writes base units the way the UI does: 0.085 tUSD8, never wei.
func formatMicros(amount uint64) string {
	return formatAmount(amount) + " tUSD8"
}

func formatDate(value time.Time) string {
	if value.IsZero() {
		return "no expiry"
	}

	return value.UTC().Format("2 Jan 2006")
}

// formatMicrosWith writes base units using the token's own decimals and symbol,
// so an amount is never quoted as a raw integer.
func formatMicrosWith(amount uint64, symbol string, decimals int) string {
	if decimals <= 0 {
		decimals = 6
	}

	divisor := uint64(1)
	for i := 0; i < decimals; i++ {
		divisor *= 10
	}

	whole := amount / divisor
	fraction := amount % divisor
	if fraction == 0 {
		return fmt.Sprintf("%d %s", whole, symbol)
	}

	digits := strconv.FormatUint(fraction, 10)
	if len(digits) < decimals {
		digits = strings.Repeat("0", decimals-len(digits)) + digits
	}
	digits = strings.TrimRight(digits, "0")
	if len(digits) < 2 {
		digits += strings.Repeat("0", 2-len(digits))
	}

	return fmt.Sprintf("%d.%s %s", whole, digits, symbol)
}
