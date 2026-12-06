package app

import "net/http"

type AppError struct {
    Message    string
    StatusCode int
    Code       string
    Cause      error
}

func (appError *AppError) Error() string {
    return appError.Message
}

func (appError *AppError) Unwrap() error {
    return appError.Cause
}

func Error(message string, statusCode int, code string, cause error) *AppError {
    return &AppError{Message: message, StatusCode: statusCode, Code: code, Cause: cause}
}

var ErrUnauthorized = Error("auth: token required", http.StatusUnauthorized, "unauthorized", nil)
