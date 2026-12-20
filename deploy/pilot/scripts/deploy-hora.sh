#!/usr/bin/env bash
# Deploy one release of Hora (Jyotish Kundali) next to Vanshavali on the pilot VM (ADR-0042;
# docs/operations/release-runbook.md, "Hora").
#
#   deploy/pilot/scripts/deploy-hora.sh <version>     # version = Hora's image tag (its commit SHA)
#   deploy/pilot/scripts/deploy-hora.sh --rollback    # back to the previous Hora release
#
# Hora is a separate Compose project: this never restarts, migrates or rolls back Vanshavali, and
# Vanshavali's deploy.sh never touches Hora. Hora is stateless (no database, no uploads), so a
# rollback is only a matter of starting the previous images.
#
# Steps: preflight (HORA_DOMAIN, hora.env, edge network, images pull; SKIP_PULL=1 for images built
# on this machine) -> Caddy picks up the Hora site -> start -> smoke test through Caddy -> record.
# A failed start or smoke test starts the previous Hora release again (NO_AUTO_ROLLBACK=1 to keep it).
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

load_env "$VSH_CONFIG_DIR/compose.env"
[[ -n "${HORA_DOMAIN:-}" ]] || die "HORA_DOMAIN is not set in $VSH_CONFIG_DIR/compose.env (Hora is off)"
check_secret_file "$VSH_CONFIG_DIR/hora.env"
mkdir -p "$VSH_STATE_DIR/hora"
exec 9>"$VSH_STATE_DIR/hora/deploy.lock"
flock -n 9 || die "another Hora deploy is running"

PREVIOUS="$(hora_current_version)"
VERSION="${1:-}"
if [[ "$VERSION" == --rollback ]]; then
  VERSION="$(hora_previous_version)"
  [[ -n "$VERSION" ]] || die "no previous Hora release recorded; pass a version"
fi
[[ "$VERSION" =~ ^[A-Za-z0-9._-]{1,128}$ ]] || die "usage: deploy-hora.sh <image tag>|--rollback, got '${VERSION}'"
log "deploying Hora $VERSION at $HORA_DOMAIN (current: ${PREVIOUS:-none})"
started=$SECONDS

hora_smoke() { # through Caddy, as a visitor would reach it (DNS excepted)
  local tls=() check path want code
  # Drills (VSH_TLS=internal): Caddy's local CA is root-only on the host; skip verification there.
  [[ "${VSH_TLS}" == internal ]] && tls=(--insecure)
  for check in "/ 200" "/admin/benchmark 404" "/api/benchmark/dataset 404"; do
    path="${check% *}" want="${check##* }"
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "${tls[@]}" \
      --resolve "$HORA_DOMAIN:443:127.0.0.1" "https://$HORA_DOMAIN$path")" || code=000
    [[ "$code" == "$want" ]] || { log "smoke: $HORA_DOMAIN$path answered $code, expected $want"; return 1; }
  done
  # The old address below Vanshavali's name redirects here.
  code="$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 20 "${tls[@]}" \
    --resolve "$VSH_DOMAIN:443:127.0.0.1" "https://$VSH_DOMAIN/jyotish/hora")" || code=000
  [[ "$code" == "308 https://$HORA_DOMAIN/" ]] || { log "smoke: /jyotish/hora answered '$code'"; return 1; }
}

rollback() {
  log "FAILED: $1"
  if [[ -n "${NO_AUTO_ROLLBACK:-}" || -z "$PREVIOUS" || "$PREVIOUS" == "$VERSION" ]]; then
    die "left Hora $VERSION running for diagnosis (no automatic rollback)"
  fi
  log "starting Hora $PREVIOUS again"
  HORA_VERSION="$PREVIOUS" hdc up -d --remove-orphans --wait --wait-timeout 300 ||
    log "previous Hora release is not healthy either"
  die "Hora deploy of $VERSION failed; $PREVIOUS restored"
}

log "1/5 preflight"
docker network inspect vanshavali-hora-edge >/dev/null 2>&1 ||
  die "network vanshavali-hora-edge is missing: deploy Vanshavali first (deploy.sh creates it)"
HORA_VERSION="$VERSION" hdc config -q
if [[ -z "${SKIP_PULL:-}" ]]; then
  HORA_VERSION="$VERSION" hdc pull --quiet
fi

log "2/5 edge: Caddy serves $HORA_DOMAIN (recreated only if its settings changed)"
dc up -d --no-deps caddy

log "3/5 start Hora $VERSION"
HORA_VERSION="$VERSION" hdc up -d --remove-orphans --wait --wait-timeout 300 ||
  rollback "containers did not start healthy"

if [[ -z "${SKIP_SMOKE:-}" ]]; then
  log "4/5 smoke test"
  hora_smoke || rollback "smoke test failed"
else
  log "4/5 smoke test skipped (SKIP_SMOKE set)"
fi

log "5/5 record release"
[[ -n "$PREVIOUS" && "$PREVIOUS" != "$VERSION" ]] && echo "$PREVIOUS" >"$VSH_STATE_DIR/hora/previous"
echo "$VERSION" >"$VSH_STATE_DIR/hora/current"
echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $VERSION (from ${PREVIOUS:-none}) in $((SECONDS - started))s" \
  >>"$VSH_STATE_DIR/hora/history"
log "Hora $VERSION deployed in $((SECONDS - started))s"
