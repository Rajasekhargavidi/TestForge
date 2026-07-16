# Deploying TestForge on Oracle Cloud (Always Free)

## What you get
- **Server:** ARM VM — 4 OCPUs, 24 GB RAM, 200 GB storage (always free)
- **Cost:** $0 forever (within Oracle's Always Free limits)
- **Stack:** Your existing `docker-compose.yml` runs unchanged — Ollama + TestForge app

---

## Step 1 — Create an Oracle Cloud account

1. Go to [cloud.oracle.com](https://cloud.oracle.com) and click **Start for free**
2. Fill in your details — a **credit card is required** for identity verification only; you will not be charged
3. Choose your home region (pick one closest to you — you cannot change it later)
4. Wait for account activation (usually a few minutes, sometimes up to 24 hours)

---

## Step 2 — Create the ARM VM instance

1. In the Oracle Cloud Console, go to **Compute → Instances → Create instance**
2. Set **Name:** `testforge`
3. Under **Image and shape**, click **Change shape**:
   - Shape series: **Ampere**
   - Shape: **VM.Standard.A1.Flex**
   - OCPUs: `4`
   - Memory: `24 GB`
4. Under **Image**, select **Ubuntu 22.04** (or 24.04)
5. Under **Add SSH keys**, either:
   - Paste your existing public key (`~/.ssh/id_rsa.pub` or `~/.ssh/id_ed25519.pub`), OR
   - Let Oracle generate one and download the private key
6. Click **Create**
7. Wait ~2 minutes for the instance to be in **Running** state
8. Note the **Public IP address** shown on the instance page

---

## Step 3 — Open port 3000 in Oracle's network

By default Oracle blocks all ports except 22 (SSH). You need to open port 3000.

1. On the instance page, click the **VCN name** link
2. Click **Security Lists → Default Security List**
3. Click **Add Ingress Rules**
4. Fill in:
   - Source CIDR: `0.0.0.0/0`
   - IP Protocol: `TCP`
   - Destination Port Range: `3000`
5. Click **Add Ingress Rules**

---

## Step 4 — SSH into the server and run setup

```bash
# From your local machine (replace with your server's public IP)
ssh ubuntu@<YOUR_SERVER_PUBLIC_IP>
```

Once connected, run the one-time setup script:

```bash
# Download and run the setup script
curl -fsSL https://raw.githubusercontent.com/<your-username>/testforge/master/scripts/setup-server.sh | bash
```

Or manually copy and run [scripts/setup-server.sh](scripts/setup-server.sh).

The script will:
- Install Docker
- Open port 3000 in Ubuntu's firewall
- Clone your repo
- Start all services via `docker compose up -d`

**First startup takes 10–20 minutes** — Ollama downloads `codellama` (~4 GB) and `llama3.2:3b` (~2 GB). Monitor it with:

```bash
sudo docker compose logs -f ollama-init
```

When you see `>>> All models ready!`, the app is fully live.

---

## Step 5 — Access your app

Open your browser and go to:

```
http://<YOUR_SERVER_PUBLIC_IP>:3000
```

---

## Deploying updates (any time after initial setup)

Every time you push new code and want to update the live app:

```bash
# 1. Push your changes to GitHub from your local machine
git push

# 2. SSH into the server
ssh ubuntu@<YOUR_SERVER_PUBLIC_IP>

# 3. Run the deploy script
bash ~/testforge/scripts/deploy.sh
```

The deploy script pulls the latest code and rebuilds only the app container — Ollama and the downloaded models are untouched, so updates take ~1–2 minutes.

---

## Keeping your Oracle account active

Oracle may reclaim idle free-tier instances after ~6 months of inactivity. To avoid this:

- Log into [cloud.oracle.com](https://cloud.oracle.com) once every few months, OR
- Set up a free uptime monitor at [uptimerobot.com](https://uptimerobot.com) pointing to `http://<YOUR_IP>:3000` — this pings your app every 5 minutes, keeping it active

---

## Useful commands (run on the server)

```bash
# View all running containers
sudo docker compose ps

# View live app logs
sudo docker compose logs -f app

# View Ollama logs
sudo docker compose logs -f ollama

# Restart everything
sudo docker compose restart

# Stop everything
sudo docker compose down

# Check disk usage (models take ~6 GB)
df -h
```
