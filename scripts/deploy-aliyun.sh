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
registry_image=ghcr.io/heshaofu2/presentation-ai
candidate=presentation-ai-release-check
public_url=https://42.121.128.193

read -r -t 15 revision
if [[ "$revision" == status ]]; then
  "${compose[@]}" config --quiet
  "${compose[@]}" ps
  exit
fi

read -r -t 15 digest
read -r -t 15 registry_user
read -r -t 15 registry_token
[[ "$revision" =~ ^[0-9a-f]{40}$ && "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
[[ "$registry_user" =~ ^[A-Za-z0-9_-]+(\[bot\])?$ && "$registry_token" =~ ^[A-Za-z0-9_.-]+$ ]]

exec 9>.ark-deploy.lock
flock --timeout 60 9
work=$(mktemp -d .cicd.XXXXXX)
export DOCKER_CONFIG="$PWD/$work/docker"
mkdir "$DOCKER_CONFIG"
rollout_started=0
candidate_started=0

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
  "${compose[@]}" up --detach --no-deps --no-build --pull never --wait --wait-timeout 30 app
}

check_live() {
  check_http --resolve 42.121.128.193:443:127.0.0.1 "$public_url/auth/signin"
}

cleanup() {
  local result=$?
  if (( candidate_started )); then
    docker rm --force "$candidate" >/dev/null || true
  fi
  if (( rollout_started )); then
    echo 'Release failed. Restoring the previous application.' >&2
    if [[ -f "$work/restore.yaml" ]]; then
      mv "$work/restore.yaml" "$override"
    else
      rm -f "$override"
    fi
    if start_live && check_live; then
      echo 'Previous application passed the live check.'
    else
      echo 'The previous application failed the live check.' >&2
      result=1
    fi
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

image="$registry_image@$digest"
printf '%s\n' "$registry_token" | docker login ghcr.io --username "$registry_user" --password-stdin
unset registry_token
docker pull "$image"
docker logout ghcr.io >/dev/null
[[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" == "$revision" ]]

cat > "$work/release.yaml" <<EOF
# Managed by deploy-aliyun.sh
# Revision: $revision
services:
  app:
    image: $image
    pull_policy: never
    working_dir: /app
    volumes: !reset []
EOF
trial=( "${base[@]}" -f "$work/release.yaml" )
"${trial[@]}" config --quiet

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
rollout_started=0

retired_image=
if [[ -f "$previous" ]]; then
  retired_image=$(sed -n 's/^    image: //p' "$previous")
fi
if [[ -f "$work/restore.yaml" ]]; then
  mv "$work/restore.yaml" "$previous"
fi
if [[ "$retired_image" == "$registry_image"@sha256:* && "$retired_image" != "$image" ]] &&
   ! grep -Fq "$retired_image" "$previous"; then
  docker image rm "$retired_image" || echo "Could not remove retired image $retired_image." >&2
fi
echo "Deployed $revision as $image."
