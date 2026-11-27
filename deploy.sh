#!/bin/sh
set -eu

cd "$(dirname "$0")"

IMAGE_TAG=${1:?uso: ./deploy.sh <tag da imagem>}
export IMAGE_TAG
COMPOSE="docker compose -f docker-compose.prod.yml"

docker network create traefik >/dev/null 2>&1 || true
$COMPOSE --project-name traefik up -d traefik

if [ -n "$(docker ps -q -f name=task-flow-api-blue)" ]; then
  CURRENT=task-flow-api-green
  PREVIOUS=task-flow-api-blue
else
  CURRENT=task-flow-api-blue
  PREVIOUS=task-flow-api-green
fi

echo "Subindo $CURRENT com a imagem $IMAGE_TAG"
if ! $COMPOSE --project-name "$CURRENT" up -d --wait api; then
  echo "$CURRENT não ficou saudável. O tráfego continua em $PREVIOUS"
  $COMPOSE --project-name "$CURRENT" logs --tail 50 api
  $COMPOSE --project-name "$CURRENT" down
  exit 1
fi

echo "$CURRENT saudável. Aguardando o Traefik incluí-la no balanceamento"
sleep 10

echo "Parando $PREVIOUS"
$COMPOSE --project-name "$PREVIOUS" down

echo "Deploy concluído: $CURRENT no ar"
