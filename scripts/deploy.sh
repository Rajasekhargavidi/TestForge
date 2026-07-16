#!/bin/bash
# Run this on the Oracle server every time you want to deploy an update
set -e

cd ~/testforge

echo "==> Pulling latest code..."
git pull

echo "==> Rebuilding and restarting app..."
sudo docker compose up -d --build app

echo "==> Cleaning up old images..."
sudo docker image prune -f

echo ""
echo "✓ Update deployed! App is live at http://$(curl -s ifconfig.me):3000"
