**Language / Ngôn ngữ:** [Tiếng Việt](./DEVELOPMENT_SETUP.md) · English

# 🛠️ MoneyMind AI - Development Setup

This document explains how to set up the development environment and run the
**MoneyMind AI** system on Windows.

The system consists of three processes that must run at the same time:

```text
React/Vite  ──>  ASP.NET Core API  ──>  Python/FastAPI
                                      └──>  Google Gemini
                         │
                         └──> SQL Server
```

## 📋 Table of contents

1. [Requirements](#1-requirements)
2. [Local configuration](#2-local-configuration)
3. [Database setup](#3-database-setup)
4. [Run the AI service](#4-run-the-ai-service)
5. [Run the backend](#5-run-the-backend)
6. [Run the frontend](#6-run-the-frontend)
7. [Google sign-in](#7-google-sign-in)
8. [Run the tests](#8-run-the-tests)
9. [Quick command reference](#9-quick-command-reference)
10. [Troubleshooting common errors](#10-troubleshooting-common-errors)

---

## 1. Requirements

| Tool | Recommended version | Check |
|---|---|---|
| Windows | 10/11 | - |
| .NET SDK | 10.0 or later | `dotnet --version` |
| SQL Server | 2019+ or Express | SQL Server Configuration Manager |
| Node.js | 20 or later | `node --version` |
| npm | Comes with Node.js | `npm --version` |
| Python | 3.11 or later | `python --version` |
| Git | Current version | `git --version` |
| EF Core CLI | 10.0.0 | `dotnet ef --version` |

> SQL Server Management Studio is optional, but it is useful for inspecting the database,
> seeded data and migrations.

### Clone the source

```powershell
git clone https://github.com/tuanPeo27/MoneyMind_AI.git
cd MoneyMind_AI
```

---

## 2. Local configuration

Create the three configuration files from the templates:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item ai-service/.env.example ai-service/.env
Copy-Item frontend/.env.example frontend/.env.local
```

These files are git-ignored and must not be committed.

### 2.1 Backend configuration

Open `backend/.env` and set the required values:

```dotenv
ConnectionStrings__DefaultConnection="Server=localhost;Database=MoneyMindAI;Trusted_Connection=True;MultipleActiveResultSets=true;TrustServerCertificate=True"

Jwt__Key="<at least 32 random characters>"
Encryption__MasterKey="<base64-encoded 32-byte key>"
AIService__ServiceKey="<at least 32 random characters>"
```

#### Connect to SQL Server Express

```dotenv
ConnectionStrings__DefaultConnection="Server=localhost\SQLEXPRESS;Database=MoneyMindAI;Trusted_Connection=True;MultipleActiveResultSets=true;TrustServerCertificate=True"
```

#### Generate a Base64 key for data encryption

```powershell
[Convert]::ToBase64String(
    [Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
)
```

#### Generate random keys for JWT and the AI service

```powershell
[Convert]::ToHexString(
    [Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
)
```

### 2.2 Optional backend configuration

```dotenv
# Admin account created by the seeder
Seed__AdminEmail="admin@example.com"
Seed__AdminPassword="<strong password>"
Seed__AdminFullName="System Admin"

# Google OAuth Web application
Google__ClientId=""

# SMTP
Smtp__Host=""
Smtp__Port=587
Smtp__EnableSsl=true
Smtp__Username=""
Smtp__Password=""
Smtp__FromAddress=""
Smtp__FromName="MoneyMind AI"

# CORS
Cors__AllowedOrigins__0=http://localhost:5173
Cors__AllowedOrigins__1=http://localhost:3000
```

<table>
<tr><td>🔑</td><td><strong>Admin seeder</strong></td><td>Only creates the account when both email and password are set</td></tr>
<tr><td>📧</td><td><strong>SMTP</strong></td><td>Leave Host empty to write the reset link to the log instead of sending mail</td></tr>
<tr><td>🌐</td><td><strong>Google</strong></td><td>Only needed when using Google sign-in</td></tr>
<tr><td>🔒</td><td><strong>CORS</strong></td><td>Not required when using the default Vite proxy</td></tr>
</table>

### 2.3 AI service configuration

Open `ai-service/.env`:

```dotenv
GEMINI_API_KEY="<Google Gemini API key>"
GEMINI_MODEL_RESPOND="gemini-2.5-flash"
GEMINI_FALLBACK_MODELS="gemini-3.5-flash-lite,gemini-3.1-flash-lite"
SERVICE_KEY="<exactly the same as AIService__ServiceKey>"
HOST="127.0.0.1"
PORT=8001
REQUEST_TIMEOUT_SECONDS=45
ATTEMPT_TIMEOUT_SECONDS=25
MAX_OUTPUT_TOKENS=2048
```

> [!IMPORTANT]
> `AIService__ServiceKey` in `backend/.env` must be exactly the same as
> `SERVICE_KEY` in `ai-service/.env`.

The availability of the models in the list can change depending on the API key.
Check a model before adding it to the fallback list.

### 2.4 Frontend configuration

File `frontend/.env.local`:

```dotenv
# Leave empty to use the Vite proxy
VITE_API_URL=

# Google OAuth Web client ID
VITE_GOOGLE_CLIENT_ID=
```

When `VITE_API_URL` is empty, Vite forwards every `/api` request
to `http://localhost:5146`.

---

## 3. Database setup

### 3.1 Install the EF Core CLI

```powershell
dotnet tool install --global dotnet-ef --version 10.0.0
dotnet ef --version
```

### 3.2 Restore packages and update the database

```powershell
cd backend
dotnet restore
dotnet ef database update
```

The migrations create or update the database according to the connection string in `backend/.env`.

### 3.3 Seed data

On the first start, the seeder creates:

- The `Admin` role
- The `User` role
- Default income/expense categories
- The default AI message quota
- An admin account if seed credentials are configured

The seeder can run repeatedly and does not overwrite existing data.

---

## 4. Run the AI service

Open the first terminal:

```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python run.py
```

When it starts successfully:

```text
http://127.0.0.1:8001
```

### Check the AI service

```powershell
$headers = @{ "X-Service-Key" = "<SERVICE_KEY>" }
Invoke-RestMethod `
    -Uri "http://127.0.0.1:8001/health" `
    -Headers $headers
```

The AI service is an internal component. Do not let browsers or external networks call it directly.

---

## 5. Run the backend

Open the second terminal:

```powershell
cd backend
dotnet restore
dotnet build
dotnet run --launch-profile http
```

### Development endpoints

| Component | Address |
|---|---|
| Backend API | <http://localhost:5146> |
| Swagger UI | <http://localhost:5146/swagger> |
| OpenAPI document | <http://localhost:5146/openapi/v1.json> |
| Health check | <http://localhost:5146/api/health> |
| Notification hub | `ws://localhost:5146/hubs/notifications` |

### Check the backend

```powershell
Invoke-RestMethod -Uri "http://localhost:5146/api/health"
```

Expected result:

```json
{
  "status": "Healthy",
  "checkedAt": "..."
}
```

If the database cannot be reached, it returns HTTP `503`.

---

## 6. Run the frontend

Open the third terminal:

```powershell
cd frontend
npm ci --legacy-peer-deps
npm run dev
```

Open the browser:

```text
http://localhost:5173
```

### Build the production bundle

```powershell
npm run build
npm run preview
```

The default Vite proxy forwards `/api` requests to the backend
at `http://localhost:5146`.

---

## 7. Google sign-in

<table>
<tr><th>Step</th><th>Action</th></tr>
<tr><td>1</td><td>Create an OAuth 2.0 client of type <strong>Web application</strong></td></tr>
<tr><td>2</td><td>Add <code>http://localhost:5173</code> to the authorized JavaScript origins</td></tr>
<tr><td>3</td><td>Set <code>Google__ClientId</code> in <code>backend/.env</code></td></tr>
<tr><td>4</td><td>Set <code>VITE_GOOGLE_CLIENT_ID</code> in <code>frontend/.env.local</code></td></tr>
<tr><td>5</td><td>Restart the frontend and backend</td></tr>
</table>

Both client ID values must belong to the same OAuth client. The client ID may be public in the frontend,
but credentials and secrets must never be exposed to the browser.

---

## 8. Run the tests

### AI service

```powershell
cd ai-service
.\.venv\Scripts\Activate.ps1
python -m unittest discover -s tests -v
```

The tests currently cover:

- Model fallback
- 429 quota and cooldown
- Timeouts and provider errors
- Invalid AI responses
- All models failing at once

### Backend

The repository has no test project yet. When adding tests, prioritize integration tests for:

- Sign-up, sign-in and refresh tokens
- Sessions and logout
- Per-user data access control
- Transactions, budgets and goals
- Dashboard and reports
- AI quota
- The `Admin` role

### Frontend

The repository has no Vitest or Playwright yet. When setting up a test runner, start with:

- Authentication redirect
- Transaction CRUD
- Budget CRUD
- Opening/creating AI conversations
- Admin role navigation

---

## 9. Quick command reference

<details>
<summary><strong>Backend commands</strong></summary>

```powershell
cd backend
dotnet restore
dotnet build
dotnet run --launch-profile http
dotnet ef migrations add <MigrationName>
dotnet ef database update
dotnet ef migrations remove
```

</details>

<details>
<summary><strong>Frontend commands</strong></summary>

```powershell
cd frontend
npm ci --legacy-peer-deps
npm run dev
npm run build
npm run preview
```

</details>

<details>
<summary><strong>AI service commands</strong></summary>

```powershell
cd ai-service
.\.venv\Scripts\Activate.ps1
python run.py
python -m unittest discover -s tests -v
```

</details>

---

## 10. Troubleshooting common errors

This section only covers first-time setup errors. For runtime errors, AI chat, tests, merges and deployment, see
[TROUBLESHOOTING.en.md](./TROUBLESHOOTING.en.md).

### ❌ Missing or wrong .NET SDK

```powershell
dotnet --list-sdks
dotnet --version
```

Install the .NET 10 SDK and reopen the terminal or VS Code.

### ❌ Backend cannot find the database connection

Check that `backend/.env` contains:

```dotenv
ConnectionStrings__DefaultConnection="..."
```

Host environment variables take precedence over the `.env` file.

### ❌ Missing JWT or encryption key

Make sure:

- `Jwt__Key`: at least 32 characters
- `Encryption__MasterKey`: Base64 of 32 bytes
- `AIService__ServiceKey`: at least 32 characters

> [!CAUTION]
> Do not change `Encryption__MasterKey` after data has been encrypted.

### ❌ Cannot connect to SQL Server

Check the following in order:

- The SQL Server service is running
- The instance name is correct
- Access rights of the Windows account or SQL login
- The firewall allows local connections
- The connection string has `TrustServerCertificate=True`

SQL Server Express usually uses:

```text
localhost\SQLEXPRESS
```

### ❌ `dotnet ef` not found

```powershell
dotnet tool install --global dotnet-ef --version 10.0.0
dotnet ef --version
```

If it is installed but the command is not found, check the tools folder:

```powershell
& "$env:USERPROFILE\.dotnet\tools\dotnet-ef.exe" --version
```

### ❌ Frontend cannot call the API

Check:

1. The backend is running on port `5146`
2. The frontend is running on port `5173`
3. `VITE_API_URL` is empty for the default proxy setup
4. Restart Vite after editing `.env.local`

### ❌ AI request fails

Check:

1. `GEMINI_API_KEY` is valid
2. `SERVICE_KEY` equals `AIService__ServiceKey`
3. The AI service is running at `127.0.0.1:8001`
4. The configured Gemini model is supported by the API key
5. The backend is not timing out or using a wrong `AIService:BaseUrl`

### ❌ Password reset email is not sent

In the local environment, leave `Smtp__Host` empty so the reset link is written to the log.
To send real mail, fully configure the SMTP host, port, SSL, username,
password and from address.

---

## 🔐 Security rules

- Do not commit `.env`, `.env.local`, private keys or credentials
- Use separate secrets for development and production
- Do not put the Gemini key or SMTP password in the frontend
- Do not change the master encryption key after data exists
- Any change to authentication, authorization or financial calculations needs review
- Production must use HTTPS and restricted CORS
