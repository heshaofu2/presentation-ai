#!/usr/bin/env bash
# Install root-owned. The GitHub SSH key is forced to the literal "receive" command.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
unset DOCKER_HOST DOCKER_CONTEXT
cd /opt/presentation-ai
case "${1:-}" in
  receive|status) [[ "$#" == 1 ]] || exit 2 ;;
  approve|reject) [[ "$#" == 2 && "$2" =~ ^[a-f0-9]{64}$ ]] || exit 2 ;;
  *) exit 2 ;;
esac

# Share the application rollout lock so the validator cannot change mid-publish.
exec 9>.ark-deploy.lock
flock --timeout 60 9
test -f copilot-plugins/registry.json
image=$(docker inspect --format '{{.Image}}' presentation-ai-worker-1)
timeout 60 docker run --rm -i --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --memory=192m --pids-limit 32 \
  -v "$PWD/copilot-plugins:/plugins:rw" -e COPILOT_PLUGIN_DIR=/plugins \
  "$image" node build/plugin.mjs "$@"
