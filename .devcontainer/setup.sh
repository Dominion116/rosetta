#!/usr/bin/env bash
# Runs once when the Codespace is created. Installs the project and the two tools
# the handover needs. Each tool step reports a failure but never blocks the Codespace.
set -u

echo "==> npm install"
npm install

echo "==> Claude Code"
npm install -g @anthropic-ai/claude-code || echo "Claude Code install failed. Run: npm install -g @anthropic-ai/claude-code"

echo "==> Nexus CLI (official installer from fireworks.ai/product/nexus)"
curl -fsSL https://nexus.fireworks.ai/install.sh | bash || echo "Nexus install failed. Re-run the command above by hand."

cat <<'MSG'

Next, by hand in this terminal (they need your browser):
  nexus login            # if the browser cannot open, use: nexus login --paste-code
  nexus claude           # route Claude Code through Nexus Auto
  nexus claude status    # expect Connection: on
Then start a new Claude Code session here and check /model shows Nexus Auto.
MSG
