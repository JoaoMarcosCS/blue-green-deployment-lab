# Task Flow Base

Projeto base para estudos. Ele entrega um sistema completo e funcionando (API, banco, cache, autenticação e dados de exemplo) para servir de ponto de partida a outros projetos, sem precisar montar tudo do zero a cada novo estudo.

A ideia é clonar esta base e evoluir em cima dela.

Tudo o que está aqui pode ser modificado: módulos, regras de negócio, estrutura do banco e entidades. A base existe para poupar o trabalho repetitivo, não para limitar o que vem depois.

## O que já vem pronto

O domínio é um gerenciador de tarefas pessoal: cada usuário organiza as próprias tarefas em boards que só ele enxerga. O glossário completo está em [CONTEXT.md](CONTEXT.md).

API:

- NestJS com ESM, TypeORM e PostgreSQL;
- autenticação com JWT em cookies httpOnly, sessões no Redis, rotação do refresh token e detecção de reuso;
- módulos de usuários, boards e tarefas, com um use case por pasta (controller, schema, usecase e teste);
- validação com zod, rate limit com `@nestjs/throttler`, CORS restrito e versionamento de rotas (`/api/v1`);
- cache no Redis com invalidação por prefixo;
- paginação por cursor e ids UUIDv7;
- exclusão lógica: excluir um board exclui as tarefas dele na mesma transação;
- testes unitários com Vitest e testes de integração com testcontainers;
- seed com um usuário principal, 200 usuários extras, boards e tarefas variados, incluindo um board com 5000 tarefas.

Infraestrutura:

- PostgreSQL no Neon e Redis no Upstash, com TLS;
- `docker-compose.yml` com a API;
- CI no GitHub Actions (`.github/workflows/ci.yml`): lint, testes e publicação da imagem no Docker Hub;
- `Makefile` com os fluxos do dia a dia;
- hooks do husky: lint e formatação no pre-commit, testes no pre-push.

## Estrutura do banco

| Tabela | Colunas principais | Relação |
| --- | --- | --- |
| `users` | `id`, `name`, `email`, `password`, `status` (ativo ou inativo) | dono de zero ou mais boards |
| `boards` | `id`, `user_id`, `title`, `description`, `is_active` | pertence a um usuário, contém zero ou mais tarefas |
| `tasks` | `id`, `board_id`, `title`, `description`, `priority`, `work_status`, `is_active` | pertence a exatamente um board |

Todas as tabelas têm `created_at` e `updated_at`. A tarefa não tem dono próprio: o dono dela é o dono do board.

## Como rodar

Requisitos: Docker, Node na versão do `.nvmrc` (via nvm) e pnpm (via corepack).

1. Crie o `.env` a partir do `.env.example`, com as variáveis validadas em `src/shared/environment/env.ts`: `API_PORT`, `NODE_VERSION`, `ENVIRONMENT`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASS`, `DB_NAME`, `DB_SSL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL` e `JWT_REFRESH_TTL`.
2. Instale as dependências com `pnpm install`.
3. Rode `make up` para aplicar as migrations, subir a API, rodar o seed e acompanhar os logs.

O banco é um Postgres no Neon e o cache um Redis no Upstash, configurados no `.env`. O `make dev` faz o mesmo que o `make up`, sem acompanhar os logs.

Usuário de demonstração criado pelo seed: `teste@gmail.com`, senha `#Demo2026`.

Outros comandos:

| Comando | O que faz |
| --- | --- |
| `make migrate` | aplica as migrations pendentes |
| `make seed` | aplica as migrations e roda o seed (não faz nada se o usuário principal já existir) |
| `make migration-generate name=Nome` | gera uma migration a partir das entidades |
| `make migration-revert` | reverte a última migration |
| `make down` | derruba os containers |

Testes:

```bash
pnpm test
pnpm test:integration
```

Os testes de integração precisam do Docker rodando.

## Documentação

- [CONTEXT.md](CONTEXT.md): glossário do domínio e relações entre as entidades.
- [CLAUDE.md](CLAUDE.md): convenções de código (estrutura de módulos, repositories, schemas e testes).
