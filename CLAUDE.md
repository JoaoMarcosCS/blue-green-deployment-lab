# task-flow-base

Projeto base em NestJS para outros projetos. A organização segue os padrões do backend Express + tsyringe, adaptados ao Nest.

Instruções do framework, ESM e Vitest: @AGENTS.md

## Repositório

- A API NestJS fica na raiz do repositório: código em `src/`, `package.json`, `Dockerfile`, `.env`, `.nvmrc`, `docker-compose.yml`, `Makefile`, hooks do husky (`.husky/`) e `CONTEXT.md`.
- `.github/workflows/ci.yml`: pipeline de CI.

## Comandos

Os comandos de `pnpm` rodam na raiz. Usar a versão do Node do `.nvmrc` (`nvm use`) antes de rodar `pnpm`.
A versão do pnpm é a do campo `packageManager` do `package.json`, aplicada pelo corepack, inclusive no Dockerfile.

```bash
pnpm build
pnpm test
pnpm test:integration
pnpm lint
npx tsc --noEmit -p tsconfig.json
```

## Estrutura de módulo

```
src/modules/<modulo>/
  entity/<entidade>.entity.ts
  repository/<entidade>.repository.ts
  repository/<entidade>-interface.repository.ts
  usecase/<acao>/<acao>-<entidade>.controller.ts
  usecase/<acao>/<acao>-<entidade>.schema.ts
  usecase/<acao>/<acao>-<entidade>.usecase.ts
  usecase/<acao>/<acao>-<entidade>.spec.ts
  <modulo>.module.ts
```

`src/modules/users` é o módulo de referência.

## Versionamento da API

- Todas as rotas ficam sob `/api/v<versão>`, no formato `https://dominio.com.br/api/v1/<endpoint>`.
- O prefixo `api` vem do `app.setGlobalPrefix('api')` e a versão do `app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' })`, ambos em `src/main.ts`.
- Os controllers não repetem `api` nem `v1` em `@Controller('<recurso>')`. Uma versão nova de um endpoint usa `@Version('2')` no controller do use case, mantendo a anterior enquanto existir cliente usando.
- Caminhos que dependem da URL completa, como o `Path` de cookies, usam o prefixo versionado (ex.: `/api/v1/auth`).

## Use cases

- Cada use case tem a própria pasta com controller, schema, usecase e spec.
- Um controller por use case. Todos os controllers do módulo usam o mesmo prefixo em `@Controller('<recurso>')`.
- O controller só valida a entrada e chama `execute`. Regra de negócio fica no usecase.
- Exceções HTTP vêm de `@nestjs/common`. Mensagens ficam em `src/shared/enums/errors.enum.ts`.

## Schemas

- Validação com zod via `@Body({ schema })`, `@Query({ schema })` e `@Param('id', { schema })`. O `StandardSchemaValidationPipe` está registrado como pipe global.
- O schema exporta o tipo inferido com o nome `<Acao><Entidade>Data`, por exemplo `CreateUserData`, `UpdateUserData`, `ListUsersData`. Não usar o sufixo `DTO`.

## Repositories

Todo repository novo segue este formato:

- O contrato é uma classe abstrata em `repository/<entidade>-interface.repository.ts`, chamada `I<Entidade>Repository` (ex.: `IUserRepository`), com todos os métodos `abstract`. Não usar `interface` do TypeScript, token (`Symbol` ou string) nem `@Inject`.
- A implementação fica em `repository/<entidade>.repository.ts`, chamada `<Entidade>Repository` (ex.: `UserRepository`), com `@Injectable()` e `implements I<Entidade>Repository`.
- A ligação fica no `providers` do módulo: `{ provide: IUserRepository, useClass: UserRepository }`. Se outro módulo precisar do repository, exportar a classe abstrata.
- O usecase recebe o contrato direto no construtor: `constructor(private readonly userRepository: IUserRepository) {}`. O import da classe abstrata no usecase é import de valor, não `import type`, porque o Nest usa a classe como token em runtime.
- Tipos de entrada usados por um único usecase vêm do schema desse usecase (`CreateUserData` em `create`, `UpdateUserData` em `update`) e não são redeclarados na interface.
- Ficam no arquivo da interface somente:
  - tipos que se repetem em mais de um usecase, como projeções da entidade (`PublicUser`);
  - tipos de uso exclusivo do repository, como parâmetros de busca (`FindUserByParams`).
- O repository não tem funções de mapeamento. O formato de retorno é resolvido na própria query: uma constante com as colunas e aliases (`created_at AS "createdAt"`) é usada tanto no `select` quanto no `returning`, e as leituras usam `getRawOne`/`getRawMany`. Assim leitura e escrita devolvem objetos simples com o mesmo formato. Quando não for possível resolver na query, o mapeamento fica no usecase.
- Nos métodos de um repository não deve haver validações, como verificar se um usuário já existe com o mesmo email que está sendo cadastrado, pois essas validações são regras de negócios e devem ficar no usecase.
- A única função auxiliar permitida no repository é a tradução de erros do banco, como `toConflict` para violação de unique constraint.
- Colunas sensíveis usam `select: false` na entity e só são lidas por métodos explícitos.

## Testes

- Unitários: `<acao>-<entidade>.spec.ts` dentro da pasta do usecase. Instanciam a classe direto, com o repository mockado: `{ [K in keyof IUserRepository]: Mock<IUserRepository[K]> }`.
- Integração: `src/tests/integration/modules/<modulo>/*.integration.spec.ts`, com config própria (`vitest.integration.config.ts`). Sobem um Postgres descartável com testcontainers (precisa de Docker), criam o schema com `synchronize` e truncam as tabelas antes de cada teste.
- Todo repository tem teste de integração cobrindo cada método, inclusive o formato exato do retorno (chaves em camelCase, sem colunas sensíveis).
- E2E: `src/tests/integration/e2e/`, rodam junto com a integração. Sobem o `AppModule` inteiro com `configureApp` (`src/app.setup.ts`, o mesmo usado pelo `main.ts`) e exercitam a API via supertest. O storage do throttler é trocado por um que reinicia a cada teste.
- Variáveis de ambiente de teste ficam em `src/tests/setup.ts`. Toda variável do schema precisa estar lá: o `process.loadEnvFile` não sobrescreve o que já existe, mas preenche o que falta com o `.env`, e um teste acabaria usando o Neon ou o Upstash.

## Git hooks (husky)

- pre-commit: `lint-staged` roda `oxlint --fix` e `prettier --write` nos arquivos `.ts` staged.
- pre-push: testes unitários e de integração.

## Docker

- O Postgres fica no Neon (`DB_SSL=true`) e o Redis no Upstash (`REDIS_URL` com `rediss://`, que liga o TLS). O `docker-compose.yml` tem só o serviço `api`.
- O `Makefile` da raiz concentra os fluxos: `make up` aplica as migrations, sobe a API e roda o seed. Também há `make migrate`, `make seed`, `make migration-generate name=<Nome>`, `make migration-revert` e `make down`.
- O `.env` fica na raiz. O compose lê dele as variáveis do próprio arquivo (`${API_PORT}`, `${NODE_VERSION}`) e o `env_file` o injeta no container. A porta da API fica publicada só em `127.0.0.1`.
- O `Dockerfile` é multi-stage: `build` compila, `prod-deps` instala só dependências de produção, e a imagem final roda como o usuário `node`, com o código pertencente ao root e somente leitura. `NODE_VERSION` e `API_PORT` têm valor padrão, o store do pnpm usa cache mount do BuildKit e o `HEALTHCHECK` consulta `/api/health` (é o sinal que o deploy blue-green espera antes de trocar a cor).
- Migrations são geradas e aplicadas no host (`make migrate`), contra o banco do `.env`. A imagem também consegue aplicá-las: `node ./node_modules/typeorm/cli.js migration:run -d dist/infra/database/data-source.js`.

## CI

- `.github/workflows/ci.yml`: o job `test` roda lint, typecheck, unitários e integração (testcontainers) em todo PR e push na `main`.
- O job `image` só roda em push na `main`, depois do `test`, e publica `joaomarcos2024/task-flow-api:<sha do commit>` no Docker Hub. Precisa do secret `DOCKERHUB_TOKEN`.
- O job `migrate` roda depois do `image`, no environment `production`, e aplica as migrations com a imagem publicada.
- O job `deploy` roda depois do `migrate`: conecta na VPS por SSH (usuário `deploy`, `known_hosts` vindo do secret `SSH_KNOWN_HOSTS`), envia `deploy/`, reescreve `app.env` e `deploy.env` a partir dos secrets, sobe o `taskflow-proxy` e roda `deploy/deploy.sh <sha do commit>`.
- `TRUST_PROXY` é o número de proxies confiáveis na frente da API (0 local, 1 numa VPS dedicada, 2 atrás da borda e do proxy do projeto). Sem ele o throttler enxerga o IP do proxy para todos os clientes.

## Deploy na VPS

- `deploy/compose.proxy.yml` é o Traefik do projeto (`taskflow-proxy`) como se a VPS fosse dedicada: publica 80 e 443 e emite o certificado. Lê as rotas de `deploy/proxy/dynamic/`, cujos `.yml` são gerados no servidor e ficam fora do git.
- `deploy/compose.edge.yml` é o override para a VPS compartilhada: sem portas, só HTTP, na rede `edge` com labels para o Traefik de borda (repositório `proxy-dos-projetos`), e confiando nos `X-Forwarded-*` vindos de `EDGE_SUBNET`. Exige `API_DOMAIN` e `EDGE_SUBNET`, que ficam no `deploy.env` do servidor.
- Na VPS os arquivos ficam em `/opt/taskflow`, do usuário `deploy`: `docker compose --env-file deploy.env -f deploy/compose.proxy.yml -f deploy/compose.edge.yml up -d --wait`.
- `deploy/compose.api.yml` sobe uma cor da API: `COLOR=blue IMAGE_TAG=<sha> docker compose -f deploy/compose.api.yml up -d --wait`. O projeto se chama `taskflow-<cor>` e o container `taskflow-api-<cor>`, que é o nome usado no `routes.yml` (o nome do serviço, `api`, é igual nas duas cores e não serve para endereçar uma delas). As variáveis da aplicação vêm do `app.env` do servidor, escrito a partir dos secrets do environment `production`.
- A rede `taskflow` é criada pelo proxy. As cores da API entram nela.
- Com a borda, a API tem dois proxies na frente: `TRUST_PROXY=2`. Numa VPS dedicada, `1`.
- `deploy/deploy.sh <tag>` faz o blue-green: sobe a cor inativa com a imagem, espera `healthy`, faz o smoke test pelo `taskflow-proxy` (`/api/health` 200 e `/api/v1/users/me` 401), reescreve o `routes.yml` com `mv` atômico, espera `DRAIN_SECONDS` e para a cor antiga, que fica parada para rollback. `deploy.sh rollback` religa a cor parada e volta o tráfego para ela. `deploy.sh status` mostra a cor ativa. Um `flock` impede dois deploys ao mesmo tempo. Se a cor nova falhar, o tráfego não muda e o script sai com erro.

## Ambiente

- Variáveis de ambiente são lidas somente pelo objeto `env` de `src/shared/environment/env.ts`, validado com zod no import. Nunca acessar `process.env` direto.
- Variável nova entra no schema de `env.ts`.

## Código

- ESM: imports relativos terminam em `.js`, usar `import.meta.dirname` no lugar de `__dirname`.
