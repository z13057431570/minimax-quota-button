#!/bin/bash
# Install minimax-quota-button into a DSH profile.
#
# Usage:
#   ./install.sh                  # installs into profile 'demo' (default)
#   ./install.sh <profile-name>   # installs into the given profile
#   PROFILE=my ./install.sh        # installs via env var
#
# After install: restart `dsh --profile <name>` (or your web launcher).
# The plugin will register `/api/minimax/quota` on the host and mount the
# "额度" button in the chat input left slot.

set -euo pipefail

PLUGIN_DIR="$(cd "$(dirname "$0")" && pwd)"
PROFILE="${1:-${PROFILE:-demo}}"

cd "$PLUGIN_DIR"

echo "[install] plugin dir: $PLUGIN_DIR"
echo "[install] target profile: $PROFILE"

# Pre-flight: confirm mmx is on PATH so the host endpoint can spawn it.
if ! command -v mmx >/dev/null 2>&1; then
  echo "[install] WARNING: 'mmx' CLI not found on PATH." >&2
  echo "[install]          The host endpoint will return errors until you" >&2
  echo "[install]          install it (e.g. via the inference.sh CLI)." >&2
fi

# Forward to dsh plugin manager.
dsh plugin --profile "$PROFILE" add "$PLUGIN_DIR"

echo
echo "[install] done. To verify:"
echo "  dsh --profile $PROFILE --dump-config   # look for 'minimax-quota-button' layer"
echo "  dsh --profile $PROFILE                  # boot and click ⚡ 额度 in chat input"