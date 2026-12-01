**Language / Ngôn ngữ:** [Tiếng Việt](./CLOUD.md) · English

# Deploy to Render + Vercel + Azure SQL + Cloud Run

Branch: `deploy` (Render and Vercel watch this branch). Diagram:

```text
Browser → Vercel (frontend) ──VITE_API_URL──► Render (backend) ──X-Service-Key──► Cloud Run (ai-service) → Gemini
                                                      └──► Azure SQL
```

Order of work: Azure SQL → Cloud Run → Render → Vercel → go back to Render and fill in CORS. Enter secrets only on the dashboards.

## 1. Azure SQL
1. Create the database (the free offer if it is still available). Firewall: turn on "Allow Azure services and resources" or add your own IP
   (to run migrations from your machine). Render's free plan has no fixed IP, so you need to turn on the first option or open a wider range.
2. Connection string:
   `Server=tcp:<server>.database.windows.net,1433;Database=<db>;User ID=<user>;Password=<pw>;Encrypt=True;TrustServerCertificate=False;Connection Timeout=30;`
3. Apply the migrations once from your machine (the backend does not migrate itself):
   ```powershell
   cd backend
   $env:ConnectionStrings__DefaultConnection = "<connection string>"
   dotnet ef database update
   ```
   Repeat whenever there is a new migration, before deploying the backend.

## 2. AI service on Google Cloud Run
Cloud Run scales to 0 when not in use (it has a free tier) and supports HTTP streaming. You need a project with billing.
```powershell
gcloud run deploy moneymind-ai --source ai-service --region asia-southeast1 `
  --allow-unauthenticated --min-instances 0 --max-instances 2 --timeout 300 `
  --set-env-vars "GEMINI_MODEL_RESPOND=<model>,GEMINI_FALLBACK_MODELS=<m1,m2>" `
  --set-secrets "GEMINI_API_KEY=gemini-api-key:latest,SERVICE_KEY=ai-service-key:latest"
```
- Create the secrets first: `gcloud secrets create gemini-api-key --data-file=-` (the same for `ai-service-key`).
- `--allow-unauthenticated` is required because Render has no Google identity; the service is protected by `X-Service-Key`,
  so `SERVICE_KEY` must be random and ≥ 32 characters (`openssl rand -hex 32`). Use the same value as the backend's `AIService__ServiceKey`.
- Cloud Run sets `PORT=8080`; `ai-service` reads `PORT` itself, so no code change is needed.
- The command returns a URL like `https://moneymind-ai-xxxx.a.run.app`: use it as `AIService__BaseUrl`.
- The first call after scaling to 0 is slow by a few seconds (cold start). Set `--min-instances 1` if you want to remove this delay (it costs money).
- Alternative: Fly.io (`fly launch` in `ai-service/`, with the same environment variables as above).

## 3. Backend on Render
1. New → Blueprint → choose the repo, branch `deploy`. Render reads `render.yaml` and creates the `moneymind-backend` service (Docker, free).
2. Fill in the `sync:false` variables: the connection string, `Jwt__Key`, `Encryption__MasterKey` (never change it later),
   `AIService__BaseUrl` (the Cloud Run URL), `AIService__ServiceKey`, `Seed__*`, `Google__ClientId`, `Smtp__*`.
3. `Cors__AllowedOrigins__0` = the Vercel URL (for example `https://moneymind.vercel.app`, with no trailing `/`). Add `__1` if you have a custom domain.
4. Render's free plan sleeps after about 15 minutes without use: the first request takes 30–60 seconds.

## 4. Frontend on Vercel
1. Import the repo, **Root Directory = `frontend`**, Production Branch = `deploy`. `frontend/vercel.json` already sets the build and the SPA rewrite.
2. Environment variables (build time): `VITE_API_URL=https://<service>.onrender.com` (no `/api`, no trailing `/`),
   and `VITE_GOOGLE_CLIENT_ID` if you use Google sign-in.
3. Google Cloud Console: add the Vercel URL to "Authorized JavaScript origins" of the OAuth client.
4. After changing a `VITE_*` variable you must redeploy for it to take effect.

## Verification
- `https://<service>.onrender.com/swagger` does not open (Production turns Swagger off); try logging in from the Vercel page.
- AI chat reports 503: check `AIService__BaseUrl`, whether `SERVICE_KEY` matches on both sides, and the Cloud Run log.
- CORS error: `Cors__AllowedOrigins__0` must match the origin exactly (scheme + host).

## Notes
- `.github/workflows/deploy.yml` (SSH + GHCR) is left as is and does not run while `DEPLOY_ENABLED` is not set. Do not turn it on together with Render/Vercel.
- The backend uses `UseForwardedHeaders` to get the correct scheme/IP behind Render's proxy.
