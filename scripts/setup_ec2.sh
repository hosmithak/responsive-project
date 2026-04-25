#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# setup_ec2.sh
#
# One-shot provisioning script for an Ubuntu 22.04 EC2 instance.
# Installs Node 20, Python 3.11, poppler (for PDF extraction), tmux, and the
# project's own dependencies.
#
# Usage (on the EC2 box, after `git clone`):
#   cd ~/responsive-project
#   bash scripts/setup_ec2.sh
# -----------------------------------------------------------------------------
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
echo "==> Repo directory: $REPO_DIR"

# 1. System packages -----------------------------------------------------------
echo "==> Updating apt and installing system packages"
sudo apt-get update -y
sudo apt-get install -y \
    git curl ca-certificates \
    python3.11 python3.11-venv python3-pip \
    poppler-utils \
    tmux build-essential

# 2. Node.js 20 ----------------------------------------------------------------
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v)" != v20* ]]; then
    echo "==> Installing Node.js 20"
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
    sudo apt-get install -y nodejs
else
    echo "==> Node.js already installed: $(node -v)"
fi

# 3. Server (Node) deps --------------------------------------------------------
echo "==> Installing server npm dependencies"
cd "$REPO_DIR/server"
npm install --omit=dev --no-audit --no-fund

# 4. Docling (Python) deps -----------------------------------------------------
echo "==> Setting up docling-service Python venv"
cd "$REPO_DIR/docling-service"
if [[ ! -d venv ]]; then
    python3.11 -m venv venv
fi
# shellcheck disable=SC1091
source venv/bin/activate
pip install --upgrade pip wheel
pip install -r requirements.txt
deactivate

# 5. .env reminder -------------------------------------------------------------
if [[ ! -f "$REPO_DIR/server/.env" ]]; then
    cat <<EOF

────────────────────────────────────────────────────────────────────────────
WARNING: $REPO_DIR/server/.env is missing.

Copy it from your laptop:

    scp -i your-key.pem ./server/.env ubuntu@<EC2_IP>:$REPO_DIR/server/.env

It must contain at least:
    MONGO_URI=...
    OPENAI_API_KEY=...
    GROQ_API_KEY=...           (optional, for legacy fallback)
    OPENAI_CHAT_MODEL=gpt-4o-mini
    OPENAI_EMBED_MODEL=text-embedding-3-large
    DOCLING_SERVICE_URL=http://localhost:5001

Also: in MongoDB Atlas → Network Access, add this EC2's public IP.
────────────────────────────────────────────────────────────────────────────
EOF
fi

cat <<EOF

==> Setup complete.

Next steps (see EC2_INGEST_README.md):
  1) Make sure server/.env is in place and Atlas IP whitelist includes this box.
  2) Start docling-service in the background:
        cd $REPO_DIR/docling-service
        source venv/bin/activate
        nohup python app.py > docling.log 2>&1 &
        curl http://localhost:5001/health
  3) Upload your documents to ~/docs-to-ingest (scp / rsync / aws s3 sync).
  4) Run the ingester inside tmux:
        tmux new -s ingest
        cd $REPO_DIR/server
        node bulk_ingest.js ~/docs-to-ingest --concurrency=3
        # detach with: Ctrl+B then D
EOF
