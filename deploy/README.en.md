**Language / Ngôn ngữ:** [Tiếng Việt](./README.md) · English

# Deployment (CD)

Flow: push to `main` → CI is green → the `Deploy` workflow builds 4 images and pushes them to GHCR (`ghcr.io/<owner>/moneymind-*`)
→ SSH into the server → `docker compose pull` + `up -d` (the `migrate` service runs before the backend).

The workflow does nothing until you set the variable `DEPLOY_ENABLED=true`, so CI stays green while there is no server yet.

## Preparation (one time)

1. **Free database:** create an Azure SQL Database with the [free offer](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-tier?tabs=azure-portal&view=azuresql)
   (choose "Apply free offer", and turn on auto-pause when the allowance runs out). Open the firewall for the server's IP. Get the connection string.
2. **A Linux server** (Oracle Cloud Always Free, AWS EC2, or any VPS) with Docker and the Docker Compose plugin.
   Open ports 80 and 443. Point a domain name (or DuckDNS) at the server's IP. The images are currently built for `linux/amd64`,
   so choose an x86 machine (Oracle ARM needs a Dockerfile change, see below).
3. **On the server:**
   ```bash
   mkdir -p ~/moneymind && cd ~/moneymind
   # create .env from deploy/.env.example and fill in the real values
   nano .env
   ```
4. **On GitHub** (Settings → Secrets and variables → Actions):
   - Secrets: `SSH_HOST`, `SSH_USER`, `SSH_KEY` (private key, PEM/OpenSSH format), optional `SSH_PORT`.
   - Variables: `DEPLOY_ENABLED=true`, optional `DEPLOY_PATH` (default `~/moneymind`), `GOOGLE_CLIENT_ID`.
   - Settings → Environments → create `production` (you can turn on "Required reviewers" if you want to approve by hand before deploying).
5. Run `Deploy` by hand (Actions → Deploy → Run workflow) to try it the first time.

## Notes

- Secrets live only in `.env` on the server and in GitHub Secrets, not in the image or the repo.
- Do not change `ENCRYPTION_MASTER_KEY` once chat data exists.
- Rollback: on the server run `IMAGE_PREFIX=... IMAGE_TAG=<old sha> docker compose -f docker-compose.prod.yml --env-file .env up -d`.
- Oracle ARM (Ampere): change `-r linux-x64` in the `migrate` target of `backend/Dockerfile` to `linux-arm64`
  and build the images with `platforms: linux/arm64`.
- GHCR packages are private by default. The server logs in to GHCR with the workflow's token during deploy, and does not need to store it.
