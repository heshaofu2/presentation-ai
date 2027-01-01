#!/usr/bin/env bash
set -euo pipefail
umask 077

cd /opt/presentation-ai
unset COMPOSE_FILE COMPOSE_PROJECT_NAME DOCKER_HOST DOCKER_CONTEXT
export PATH=/usr/sbin:/usr/bin:/sbin:/bin

compose=(docker compose --project-name presentation-ai --project-directory "$PWD")
base=( "${compose[@]}" -f compose.yaml )
override=compose.override.yaml
previous=compose.release.previous.yaml
image_name=presentation-ai-release
candidate=presentation-ai-release-check
public_url=https://ppt.clarkhe.cn
backup=/usr/local/sbin/presentation-db-backup

read -r -t 15 revision
if [[ "$revision" == status ]]; then
  "${compose[@]}" config --quiet
  "${compose[@]}" ps
  exit
fi

read -r -t 15 expected_scripts
read -r -t 15 image_id
installed_scripts=$(cat "$0" "$backup" | sha256sum | cut -d' ' -f1)
if [[ "$expected_scripts" != "$installed_scripts" ]]; then
  echo 'Release scripts differ from the build. Install the reviewed host scripts before retrying.' >&2
  exit 1
fi
if [[ ! "$revision" =~ ^[0-9a-f]{40}$ || ! "$image_id" =~ ^sha256:[0-9a-f]{64}$ ]]; then
  echo 'Expected a main commit SHA and Docker image ID.' >&2
  exit 1
fi

exec 9>.ark-deploy.lock
flock --timeout 60 9
work=$(mktemp -d .cicd.XXXXXX)
rollout_started=0
candidate_started=0
incoming_image=
image=

check_http() {
  local attempt
  for ((attempt = 1; attempt <= 15; attempt++)); do
    if [[ "$(curl --silent --max-time 3 --output /dev/null --write-out '%{http_code}' "$@")" == 200 ]]; then
      return 0
    fi
    sleep 2
  done
  return 1
}

start_live() {
  local services=(app)
  if grep -q '^  worker:' "$override" 2>/dev/null; then
    services+=(worker)
  fi
  "${compose[@]}" up --detach --no-deps --no-build --pull never --wait --wait-timeout 30 "${services[@]}"
}

check_live() {
  check_http --resolve ppt.clarkhe.cn:443:127.0.0.1 "$public_url/auth/signin"
}

check_restored() {
  # The first rollback target predates the container probe.
  if "${compose[@]}" exec -T app test -f /app/scripts/release-smoke.mjs; then
    "${compose[@]}" exec -T app node /app/scripts/release-smoke.mjs
  else
    echo 'Previous image supports the HTTPS check only.' >&2
  fi
}

cleanup() {
  local result=$?
  if (( candidate_started )); then
    docker rm --force "$candidate" >/dev/null || true
  fi
  if (( rollout_started )); then
    echo 'Release failed. Restoring the previous application.' >&2
    # The previous override may have no worker service at all.
    if ! grep -q '^  worker:' "$work/restore.yaml" 2>/dev/null && grep -q '^  worker:' "$override"; then
      "${compose[@]}" stop worker || result=1
    fi
    if [[ -f "$work/restore.yaml" ]]; then
      mv "$work/restore.yaml" "$override"
    else
      rm -f "$override"
    fi
    if start_live && check_live && check_restored; then
      echo 'Previous application passed the live check.'
    else
      echo 'The previous application failed the live check.' >&2
      result=1
    fi
  fi
  if [[ -n "$incoming_image" ]] && docker image inspect "$incoming_image" >/dev/null 2>&1; then
    docker image rm "$incoming_image" >/dev/null || true
  fi
  if [[ -n "$image" ]] && ! grep -Fqs "$image" "$override" "$previous"; then
    docker image rm "$image" >/dev/null || true
  fi
  rm -rf "$work"
  exit "$result"
}

main_head() {
  curl --silent --show-error --fail --max-time 10 \
    https://api.github.com/repos/heshaofu2/presentation-ai/git/ref/heads/main |
    python3 -c 'import json, sys; print(json.load(sys.stdin)["object"]["sha"])'
}

trap cleanup EXIT
trap 'exit 1' HUP INT TERM
head=$(main_head)
if [[ "$revision" != "$head" ]]; then
  # Drain the streamed archive so the sender can complete without a broken pipe.
  cat >/dev/null
  echo "Skipping $revision because main is now $head."
  exit 0
fi

if [[ -f "$override" ]]; then
  if ! head -1 "$override" | grep -Fxq '# Managed by deploy-aliyun.sh'; then
    echo "Existing $override needs to be integrated before deployment." >&2
    exit 1
  fi
  cp "$override" "$work/restore.yaml"
fi

incoming_image="$image_name:$revision"
docker image load
actual=$(docker image inspect --format '{{.Id}} {{index .Config.Labels "org.opencontainers.image.revision"}}' "$incoming_image")
if [ "$actual" != "$image_id $revision" ]; then
  echo 'The transferred image ID or revision did not match the build.' >&2
  exit 1
fi
image="$image_name:${image_id#sha256:}"
docker image tag "$incoming_image" "$image"

cat > "$work/release.yaml" <<EOF
# Managed by deploy-aliyun.sh
# Revision: $revision
services:
  app:
    image: $image
    pull_policy: never
    working_dir: /app
EOF
# Web pins a revision at enqueue. The worker reads the same immutable bytes.
registry=/opt/presentation-ai/copilot-plugins
if [[ -d "$registry/versions" && ! -f "$registry/registry.json" ]]; then
  echo 'Missing Copilot registry. Restore the known state before deploying.' >&2
  exit 1
fi
if [[ -d copilot-skills/slides-author && ! -e "$registry/registry.json" ]]; then
  install -d -m 0750 -o 1000 -g 1000 "$registry"
  docker run --rm --network none --read-only --cap-drop ALL \
    -v "$registry:/plugins:rw" -v "$PWD/copilot-skills/slides-author:/legacy:ro" \
    -e COPILOT_PLUGIN_DIR=/plugins "$image" node build/plugin.mjs bootstrap
fi
mount_registry() {
  cat >> "$work/release.yaml" <<'PLUGIN'
      COPILOT_PLUGIN_DIR: /run/copilot-plugins
      COPILOT_SKILL_PATHS: ""
    volumes: !override
      - ./copilot-plugins:/run/copilot-plugins:ro
PLUGIN
}
if [[ -f "$registry/registry.json" ]]; then
  echo '    environment:' >> "$work/release.yaml"
  mount_registry
else
  echo '    volumes: !reset []' >> "$work/release.yaml"
fi
cat >> "$work/release.yaml" <<EOF
  worker:
    image: $image
    pull_policy: never
    working_dir: /app
    init: true
    command: ["node", "build/copilot.mjs"]
    restart: unless-stopped
    environment:
EOF
# The host has its own Compose file. Pass only the worker's runtime settings.
cat >> "$work/release.yaml" <<'ENV'
      NODE_ENV: production
      DATABASE_URL: "${DATABASE_URL:?Set DATABASE_URL}"
      ARK_DEEPSEEK_MODEL: "${ARK_DEEPSEEK_MODEL:-}"
      ARK_API_KEY: "${ARK_API_KEY:-}"
      DASHSCOPE_API_KEY: "${DASHSCOPE_API_KEY:-}"
      LLM_PROVIDER: "${LLM_PROVIDER:-}"
      LLM_MODEL: "${LLM_MODEL:-}"
      OPENAI_API_KEY: "${OPENAI_API_KEY:-}"
      OPENAI_BASE_URL: "${OPENAI_BASE_URL:-}"
      S3_ENDPOINT: "${S3_ENDPOINT:-}"
      S3_BUCKET: "${S3_BUCKET:-}"
      S3_REGION: "${S3_REGION:-}"
      S3_FORCE_PATH_STYLE: "${S3_FORCE_PATH_STYLE:-}"
      S3_ACCESS_KEY_ID: "${S3_ACCESS_KEY_ID:-}"
      S3_SECRET_ACCESS_KEY: "${S3_SECRET_ACCESS_KEY:-}"
ENV
if [[ -f "$registry/registry.json" ]]; then
  mount_registry
fi
trial=( "${base[@]}" -f "$work/release.yaml" )
"${trial[@]}" config --quiet

release_db() {
  "${trial[@]}" run --rm --no-deps -T --entrypoint node app /app/scripts/release-db.mjs "$@"
}

plan=$(release_db plan)
if [[ "$plan" =~ ^[0-9a-f]{64}$ ]]; then
  "$backup" pre-migration
elif [[ "$plan" != safe ]]; then
  echo 'Unexpected database migration plan' >&2
  exit 1
fi
release_db migrate "$plan"
# Check the candidate without claiming any queued production work.
"${trial[@]}" run --rm --no-deps -T worker node build/copilot.mjs --check

# Exercise the new image with the existing database before changing Caddy's upstream.
if docker container inspect "$candidate" >/dev/null 2>&1; then
  docker rm --force "$candidate" >/dev/null
fi
candidate_started=1
"${trial[@]}" run --detach --no-deps --name "$candidate" \
  --publish 127.0.0.1::3000 app
candidate_url="http://$(docker port "$candidate" 3000/tcp)"
check_http "$candidate_url/auth/signin"
printf -v probe_token 'slides_%064d' 0
for endpoint in validate images; do
  response=$(curl --silent --show-error --max-time 10 --write-out '\n%{http_code}' \
    --request POST --header "Authorization: Bearer $probe_token" \
    "$candidate_url/api/slides/$endpoint")
  if [[ "$response" != *$'\n401' ]]; then
    echo "Candidate failed the database-backed Slides $endpoint check." >&2
    exit 1
  fi
done
docker exec "$candidate" node /app/scripts/release-smoke.mjs
docker rm --force "$candidate" >/dev/null
candidate_started=0

head=$(main_head)
if [[ "$revision" != "$head" ]]; then
  echo "Skipping $revision because main is now $head."
  exit 0
fi

rollout_started=1
mv "$work/release.yaml" "$override"
start_live
check_live
"${compose[@]}" exec -T worker node build/copilot.mjs --check
"${compose[@]}" exec -T app node /app/scripts/release-smoke.mjs
rollout_started=0

docker run --rm --network none --entrypoint cat "$image" /app/scripts/presentation-history.sh > "$work/history.sh"
install -m 0750 "$work/history.sh" /usr/local/sbin/presentation-history
cat > /etc/systemd/system/presentation-history-prune.service <<'UNIT'
[Unit]
Description=Prune expired Presentation AI revisions
[Service]
Type=oneshot
WorkingDirectory=/opt/presentation-ai
ExecStart=/usr/local/sbin/presentation-history prune
UNIT
cat > /etc/systemd/system/presentation-history-prune.timer <<'UNIT'
[Unit]
Description=Check Presentation AI history retention hourly
[Timer]
OnCalendar=hourly
Persistent=true
[Install]
WantedBy=timers.target
UNIT
cat > /etc/systemd/system/presentation-db-backup.service <<'UNIT'
[Unit]
Description=Back up Presentation AI PostgreSQL
[Service]
Type=oneshot
WorkingDirectory=/opt/presentation-ai
ExecStart=/usr/bin/flock -w 1800 .ark-deploy.lock /usr/local/sbin/presentation-db-backup daily
UNIT
cat > /etc/systemd/system/presentation-db-backup.timer <<'UNIT'
[Unit]
Description=Back up Presentation AI daily
[Timer]
OnCalendar=*-*-* 03:00:00 Asia/Shanghai
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now presentation-db-backup.timer
systemctl enable --now presentation-history-prune.timer

retired_image=
if [[ -f "$previous" ]]; then
  retired_image=$(sed -n 's/^    image: //p' "$previous")
fi
if [[ -f "$work/restore.yaml" ]]; then
  mv "$work/restore.yaml" "$previous"
fi
if [[ "$retired_image" =~ ^presentation-ai-release:[0-9a-f]{64}$ && "$retired_image" != "$image" ]] &&
   ! grep -Fq "$retired_image" "$previous"; then
  docker image rm "$retired_image" || echo "Could not remove retired image $retired_image." >&2
fi
echo "Deployed $revision as $image."
