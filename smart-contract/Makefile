.PHONY: build test fmt audit

build:
	forge build

test:
	forge test

fmt:
	forge fmt

audit:
	forge fmt --check
	forge build
	forge test
	slither . --config-file slither.config.json
	npx solhint 'src/**/*.sol'
