package agent

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// loadBackendEnv reads backend/.env, walking up from the test's working
// directory. It never prints a value, and it never overrides a variable the
// runner already set, so a CI run with real environment variables wins.
func loadBackendEnv(t *testing.T) {
	t.Helper()

	directory, err := os.Getwd()
	if err != nil {
		return
	}

	for {
		candidate := filepath.Join(directory, ".env")
		if data, readErr := os.ReadFile(candidate); readErr == nil {
			applyEnvFile(string(data))
			return
		}

		parent := filepath.Dir(directory)
		if parent == directory {
			return
		}

		directory = parent
	}
}

func applyEnvFile(data string) {
	for _, line := range strings.Split(data, "\n") {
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
