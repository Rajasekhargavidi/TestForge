#!/bin/bash
# One-time setup script for Oracle Cloud Ubuntu ARM instance
# Run this once after SSH-ing into your new server
set -e

echo "==> Updating system packages..."
sudo apt-get update && sudo apt-get upgrade -y

echo "==> Installing Docker..."
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
  https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

echo "==> Adding current user to docker group..."
sudo usermod -aG docker "$USER"

echo "==> Opening port 3000 in firewall (Oracle Cloud requires this)..."
sudo apt-get install -y iptables-persistent
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 3000 -j ACCEPT
sudo netfilter-persistent save

echo "==> Cloning the repository..."
read -rp "Enter your GitHub repo URL (e.g. https://github.com/your-username/testforge): " REPO_URL
git clone "$REPO_URL" ~/testforge
cd ~/testforge

echo "==> Starting TestForge..."
# Apply docker group without logout (newgrp spins a subshell)
sudo docker compose up -d

echo ""
echo "✓ Setup complete!"
echo "  App is running at http://$(curl -s ifconfig.me):3000"
echo "  Ollama models are downloading in the background — this takes 5-15 minutes on first run."
echo "  Monitor progress with: sudo docker compose logs -f ollama-init"
