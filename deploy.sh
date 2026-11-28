#!/bin/sh
# Faz o deploy blue-green da API: sobe a cor que não está rodando com a imagem nova
# e, depois que ela fica saudável, derruba a cor antiga. Uso: ./deploy.sh <tag da imagem>

# -e: para o script no primeiro comando que falhar. -u: trata variável não definida como erro.
set -eu

# Entra na pasta onde o script está (/opt/taskflow), para o compose achar o docker-compose.prod.yml e o .env.
cd "$(dirname "$0")"

# A tag da imagem é o primeiro argumento (o SHA do commit). Sem ele, o script para e mostra o uso.
IMAGE_TAG=${1:?uso: ./deploy.sh <tag da imagem>}
# Exporta a variável para o compose usar em image: joaomarcos2024/task-flow-api:${IMAGE_TAG}.
export IMAGE_TAG
# Atalho para não repetir o nome do arquivo em todos os comandos do compose.
COMPOSE="docker compose -f docker-compose.prod.yml"

# Descobre a cor ativa: se existe um container rodando com "task-flow-api-blue" no nome, a blue está no ar.
if [ -n "$(docker ps -q -f name=task-flow-api-blue)" ]; then
  # A blue está no ar: a nova versão sobe na green e a blue sai depois.
  CURRENT=task-flow-api-green
  PREVIOUS=task-flow-api-blue
else
  # A blue não está rodando (inclusive no primeiro deploy): a nova versão sobe na blue e a green sai depois.
  CURRENT=task-flow-api-blue
  PREVIOUS=task-flow-api-green
fi
export DEPLOY_COLOR="${CURRENT##*-}"

# Cria a rede que o Traefik e as cores compartilham. Se já existir, o erro é ignorado.
docker network create task-flow >/dev/null 2>&1 || true
# Sobe só o serviço traefik, num projeto próprio. Se ele já estiver rodando sem mudanças, nada acontece.
$COMPOSE --project-name task-flow-traefik up -d traefik

echo "Subindo $CURRENT com a imagem $IMAGE_TAG"
# Baixa a imagem do Docker Hub e sobe só o serviço api no projeto da cor nova.
# O --wait espera o HEALTHCHECK da imagem ficar healthy. Se não ficar, o if trata a falha.
if ! $COMPOSE --project-name "$CURRENT" up -d --wait api; then
  echo "$CURRENT não ficou saudável. O tráfego continua em $PREVIOUS"
  # Mostra as últimas linhas do log da cor nova, para entender o motivo da falha no log do pipeline.
  $COMPOSE --project-name "$CURRENT" logs --tail 50 api
  # Remove a cor nova com defeito. A cor antiga nunca foi tocada e continua recebendo o tráfego.
  $COMPOSE --project-name "$CURRENT" down
  # Sai com erro, o que deixa o job do pipeline vermelho.
  exit 1
fi

echo "$CURRENT saudável. Aguardando o Traefik incluí-la no balanceamento"
# Neste intervalo as duas cores ficam no ar e o Traefik divide as requisições entre elas.
sleep 10

echo "Parando $PREVIOUS"
# Remove a cor antiga. A partir daqui o Traefik só manda requisições para a cor nova.
# No primeiro deploy a cor antiga não existe, e o compose só avisa que não havia nada para remover.
$COMPOSE --project-name "$PREVIOUS" down

echo "Removendo imagens antigas da API"
# O down não apaga imagens. Lista as tags do task-flow-api, tira da lista a tag que acabou de subir e
# remove as demais. Imagens de outros projetos da VPS não são tocadas.
docker images joaomarcos2024/task-flow-api --format '{{.Repository}}:{{.Tag}}' \
  | grep -v ":$IMAGE_TAG$" \
  | xargs -r docker rmi >/dev/null 2>&1 || true

echo "Deploy concluído: $CURRENT no ar"
