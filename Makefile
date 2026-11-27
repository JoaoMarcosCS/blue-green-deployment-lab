SHELL := /bin/bash
.SHELLFLAGS := -o pipefail -c

NODE := source $${NVM_DIR:-$$HOME/.nvm}/nvm.sh >/dev/null && nvm use >/dev/null &&
COMPOSE := docker compose --env-file .env

.PHONY: dev up migrate seed api logs down migration-generate migration-revert

dev: api
	$(NODE) pnpm seed

up: api
	$(NODE) pnpm seed
	@$(MAKE) --no-print-directory logs

migrate:
	$(NODE) pnpm migration:run

seed: migrate
	$(NODE) pnpm seed

api: migrate
	$(COMPOSE) up -d --build --wait api

logs:
	$(COMPOSE) logs -f api

down:
	$(COMPOSE) down

migration-generate:
	@test -n "$(name)" || (echo "Uso: make migration-generate name=NomeDaMigration" && exit 1)
	$(NODE) pnpm migration:generate src/infra/database/migrations/$(name)

migration-revert:
	$(NODE) pnpm migration:revert
