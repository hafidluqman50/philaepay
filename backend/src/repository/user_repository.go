package repository

import (
	"context"
	"errors"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"philaepay/backend/src/model"
)

type UserRepository struct {
	DB *gorm.DB
}

func (repository *UserRepository) FindByAddress(ctx context.Context, address string) (model.User, bool, error) {
	var account model.User
	err := repository.DB.WithContext(ctx).Where("address = ?", address).First(&account).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.User{}, false, nil
	}
	if err != nil {
		return model.User{}, false, err
	}
	return account, true, nil
}

func (repository *UserRepository) FindByEmail(ctx context.Context, email string) (model.User, bool, error) {
	var account model.User
	err := repository.DB.WithContext(ctx).Where("email = ?", email).First(&account).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.User{}, false, nil
	}
	if err != nil {
		return model.User{}, false, err
	}
	return account, true, nil
}

func (repository *UserRepository) FindByID(ctx context.Context, id uint) (model.User, bool, error) {
	var user model.User
	err := repository.DB.WithContext(ctx).Where("id = ?", id).First(&user).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.User{}, false, nil
	}
	if err != nil {
		return model.User{}, false, err
	}
	return user, true, nil
}

func (repository *UserRepository) EnsureByAddress(ctx context.Context, address string) (model.User, error) {
	user, found, err := repository.FindByAddress(ctx, address)
	if err != nil {
		return model.User{}, err
	}
	if found {
		return user, nil
	}
	user = model.User{Address: address}
	return user, repository.DB.WithContext(ctx).Create(&user).Error
}

func (repository *UserRepository) EnsureByEmail(ctx context.Context, email string) (model.User, error) {
	user, found, err := repository.FindByEmail(ctx, email)
	if err != nil {
		return model.User{}, err
	}
	if found {
		return user, nil
	}
	user = model.User{Email: email}
	return user, repository.DB.WithContext(ctx).Create(&user).Error
}

func (repository *UserRepository) UpdateAddress(ctx context.Context, email string, address string) error {
	return repository.DB.WithContext(ctx).Model(&model.User{}).Where("email = ?", email).Update("address", address).Error
}

func (repository *UserRepository) Upsert(ctx context.Context, account model.User) error {
	return repository.DB.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "address"}},
		DoUpdates: clause.AssignmentColumns([]string{"email", "last_login_at"}),
	}).Create(&account).Error
}

func (repository *UserRepository) List(ctx context.Context) ([]model.User, error) {
	var users []model.User
	err := repository.DB.WithContext(ctx).Where("address <> ''").Find(&users).Error
	return users, err
}
