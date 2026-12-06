package repository

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"time"

	"gorm.io/gorm"

	"philaepay/backend/src/model"
)

type AuthRepository struct {
	DB *gorm.DB
}

func (repository *AuthRepository) SaveCode(ctx context.Context, code model.EmailCode) error {
	return repository.DB.WithContext(ctx).Create(&code).Error
}

func (repository *AuthRepository) ConsumeCode(ctx context.Context, email string, codeHash string, now time.Time) (bool, error) {
	result := repository.DB.WithContext(ctx).Model(&model.EmailCode{}).
		Where("email = ? AND code_hash = ? AND consumed = ? AND expires_at > ?", email, codeHash, false, now).
		Update("consumed", true)
	return result.RowsAffected > 0, result.Error
}

func (repository *AuthRepository) SaveNonce(ctx context.Context, nonce model.UserNonce) error {
	return repository.DB.WithContext(ctx).Create(&nonce).Error
}

func (repository *AuthRepository) ConsumeNonce(ctx context.Context, address string, nonce string, now time.Time) (bool, error) {
	result := repository.DB.WithContext(ctx).Model(&model.UserNonce{}).
		Where("address = ? AND nonce = ? AND (consumed IS NOT TRUE) AND expires_at > ?", address, nonce, now).
		Update("consumed", true)
	return result.RowsAffected > 0, result.Error
}

func (repository *AuthRepository) SaveToken(ctx context.Context, token string, subject string, address string, userID uint, expiresAt time.Time) error {
	return repository.DB.WithContext(ctx).Create(&model.UserSession{
		TokenHash: hashToken(token),
		Subject:   subject,
		Address:   address,
		UserID:    userID,
		ExpiresAt: expiresAt,
	}).Error
}

func (repository *AuthRepository) ResolveToken(ctx context.Context, token string, now time.Time) (model.UserSession, bool, error) {
	var stored model.UserSession
	err := repository.DB.WithContext(ctx).Where("token_hash = ? AND expires_at > ?", hashToken(token), now).First(&stored).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.UserSession{}, false, nil
	}
	if err != nil {
		return model.UserSession{}, false, err
	}
	return stored, true, nil
}

func (repository *AuthRepository) BindToken(ctx context.Context, token string, address string) error {
	return repository.DB.WithContext(ctx).Model(&model.UserSession{}).Where("token_hash = ?", hashToken(token)).Update("address", address).Error
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func (repository *AuthRepository) DeleteToken(ctx context.Context, token string) error {
	return repository.DB.WithContext(ctx).Where("token_hash = ?", hashToken(token)).Delete(&model.UserSession{}).Error
}
