package main

import (
	"github.com/joho/godotenv"

	"philaepay/backend/src/bootstrap"
)

func main() {
	// A .env is a developer convenience; on Fly the values are real environment
	// variables and this returns an error that is safe to ignore.
	_ = godotenv.Load()

	bootstrap.Run()
}
