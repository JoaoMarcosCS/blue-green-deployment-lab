#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

ROUTES=deploy/proxy/dynamic/routes.yml
DRAIN_SECONDS=${DRAIN_SECONDS:-10}
WAIT_TIMEOUT=${WAIT_TIMEOUT:-120}
STARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)

read_env() { grep -E "^$1=" "$2" | tail -1 | cut -d= -f2-; }

API_PORT=$(read_env API_PORT app.env)
API_DOMAIN=$(read_env API_DOMAIN deploy.env)

log() { echo "[deploy $(date +%H:%M:%S)] $*"; }
fail() { echo "[deploy $(date +%H:%M:%S)] ERRO: $*" >&2; exit 1; }

active_color() { grep -oE 'taskflow-api-(blue|green)' "$ROUTES" 2>/dev/null | head -1 | sed 's/taskflow-api-//' || true; }
other_color() { [ "$1" = blue ] && echo green || echo blue; }
container() { echo "taskflow-api-$1"; }

write_routes() {
  local color=$1 tmp
  tmp=$(mktemp deploy/proxy/.routes.XXXXXX)
  cat > "$tmp" <<EOF
http:
  routers:
    api:
      rule: Host(\`${API_DOMAIN}\`)
      service: api
  services:
    api:
      loadBalancer:
        servers:
          - url: http://$(container "$color"):${API_PORT}
EOF
  chmod 644 "$tmp"
  mv "$tmp" "$ROUTES"
}

wait_healthy() {
  local name=$1 deadline=$((SECONDS + WAIT_TIMEOUT)) status
  while [ $SECONDS -lt $deadline ]; do
    status=$(docker inspect -f '{{.State.Health.Status}}' "$name" 2>/dev/null || echo missing)
    [ "$status" = healthy ] && return 0
    [ "$status" = unhealthy ] && return 1
    sleep 2
  done
  return 1
}

http_status() { docker exec taskflow-proxy wget -S -O /dev/null "$1" 2>&1 | grep -m1 -oE 'HTTP/[0-9.]+ [0-9]{3}' | awk '{print $2}'; }

smoke_test() {
  local base
  base="http://$(container "$1"):${API_PORT}"
  [ "$(http_status "$base/api/health")" = 200 ] || return 1
  [ "$(http_status "$base/api/v1/users/me")" = 401 ] || return 1
}

abort_candidate() {
  log "$1. Logs da cor $2:"
  docker logs --since "$STARTED_AT" --tail 30 "$(container "$2")" 2>&1 || true
  docker stop "$(container "$2")" >/dev/null 2>&1 || true
  fail "deploy abortado. O tráfego continua na cor ${3:-nenhuma}."
}

switch_to() {
  local new=$1 old=$2
  write_routes "$new"
  log "tráfego apontado para $new"
  if [ -n "$old" ] && [ "$old" != "$new" ]; then
    log "aguardando ${DRAIN_SECONDS}s para as requisições em andamento na $old terminarem"
    sleep "$DRAIN_SECONDS"
    docker stop "$(container "$old")" >/dev/null && log "$old parada (fica disponível para rollback)"
  fi
}

deploy() {
  local tag=$1 active new
  active=$(active_color)
  new=$(other_color "${active:-green}")
  log "ativa: ${active:-nenhuma}. Subindo $new com a imagem $tag"

  COLOR=$new IMAGE_TAG=$tag docker compose -f deploy/compose.api.yml up -d --pull always --wait --wait-timeout "$WAIT_TIMEOUT" \
    || abort_candidate "a cor $new não ficou healthy" "$new" "$active"
  log "$new healthy"

  smoke_test "$new" || abort_candidate "o smoke test da cor $new falhou" "$new" "$active"
  log "smoke test da $new ok"

  switch_to "$new" "$active"
  log "deploy concluído: $new no ar com a imagem $tag"
}

rollback() {
  local active previous
  active=$(active_color)
  [ -n "$active" ] || fail "nenhuma cor ativa para voltar"
  previous=$(other_color "$active")
  docker inspect "$(container "$previous")" >/dev/null 2>&1 || fail "a cor $previous não existe para rollback"
  log "rollback: voltando de $active para $previous ($(docker inspect -f '{{.Config.Image}}' "$(container "$previous")"))"

  docker start "$(container "$previous")" >/dev/null
  wait_healthy "$(container "$previous")" || abort_candidate "a cor $previous não ficou healthy" "$previous" "$active"
  smoke_test "$previous" || abort_candidate "o smoke test da cor $previous falhou" "$previous" "$active"

  switch_to "$previous" "$active"
  log "rollback concluído: $previous no ar"
}

status() {
  local active
  active=$(active_color)
  echo "ativa: ${active:-nenhuma}"
  docker ps -a --filter name=taskflow-api- --format '{{.Names}}\t{{.Image}}\t{{.Status}}'
}

exec 9>deploy/.deploy.lock
flock -w 600 9 || fail "outro deploy está em andamento há mais de 10 minutos"

case "${1:-}" in
  rollback) rollback ;;
  status) status ;;
  "") fail "uso: deploy.sh <tag da imagem> | rollback | status" ;;
  *) deploy "$1" ;;
esac
