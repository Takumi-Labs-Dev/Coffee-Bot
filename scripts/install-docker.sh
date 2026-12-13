#!/usr/bin/env bash
# Installs Docker Engine + the Compose plugin on Linux (Ubuntu, Debian, Fedora, Mint, ...)
# and makes it start on boot. Run:  bash install-docker.sh
set -euo pipefail

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  echo "Docker and Compose are already installed: $(docker --version)"
else
  echo "Installing Docker with Docker's official script..."
  curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
  sudo sh /tmp/get-docker.sh
  rm -f /tmp/get-docker.sh
fi

sudo systemctl enable --now docker

if ! id -nG "$USER" | grep -qw docker; then
  sudo usermod -aG docker "$USER"
  echo
  echo "Added $USER to the docker group. Log out and back in (or run: newgrp docker) before using docker without sudo."
fi

echo
docker --version || sudo docker --version
docker compose version || sudo docker compose version
echo
echo "Done. Next: cp .env.example .env, paste your BOT_TOKEN, then: docker compose up -d --build"
