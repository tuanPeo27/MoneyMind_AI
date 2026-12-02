**Language / Ngôn ngữ:** [Tiếng Việt](./README.md) · English

<div align="center">

# ✦ MoneyMind AI

**Understand your money. Take charge of your future.**

A personal finance app that combines income and expense data, budgets,
savings goals and a smart AI assistant that speaks Vietnamese.

[![.NET](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)](https://dotnet.microsoft.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=111827)](https://react.dev/)
[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![SQL Server](https://img.shields.io/badge/SQL%20Server-Database-CC2927?logo=microsoftsqlserver&logoColor=white)](https://www.microsoft.com/sql-server)
[![License](https://img.shields.io/badge/License-Academic-blueviolet)](#)

[Try it](#-try-it) · [Quick start](#-quick-start) · [Architecture](#-architecture) · [Setup](./DEVELOPMENT_SETUP.en.md) · [AI Service](./ai-service/README.md)

</div>

---

## 📲 Try it

| Platform | Link | How to install |
|---|---|---|
| 🌐 **Web** | **[money-mind-manager.vercel.app](https://money-mind-manager.vercel.app)** | Open it in a browser. In Chrome/Edge you can click **Install app** to use it like an app (PWA). |
| 🤖 **Android** | **[Download MoneyMind-AI.apk](https://github.com/tuanPeo27/MoneyMind_AI/releases/latest/download/MoneyMind-AI.apk)** | Open the downloaded file, allow *Install unknown apps*, then install. |
| 🪟 **Windows** | **[Download MoneyMind-AI-Setup.exe](https://github.com/tuanPeo27/MoneyMind_AI/releases/latest/download/MoneyMind-AI-Setup.exe)** | Run the installer. If SmartScreen warns you, choose *More info* → *Run anyway*. |

All versions: [Releases](https://github.com/tuanPeo27/MoneyMind_AI/releases).

> The server runs on a free plan and may be asleep: the first visit takes about 30–60 seconds, later ones are fast.
> The Android/Windows apps sign in with email; Google sign-in is available on the web only.

---

## 🌟 What is MoneyMind AI?

MoneyMind AI turns income and expense data into a clear, useful picture of your finances.
Users can track accounts, set budgets, manage savings goals
and chat with an AI assistant that works from their own financial data.

| 💰 Finance management | 🤖 AI assistant | 🛡 Administration & security |
|---|---|---|
| Transactions, accounts, categories | Natural-language Q&A | JWT, refresh tokens, roles |
| Budgets and goals | Conversation history and feedback | User/Admin authorization |
| Dashboard and charts | Gemini fallback and quota | Data separated per account |

---

## ✨ Features

### 👤 Personal workspace

- Sign up, sign in and sign in with Google
- Manage payment accounts
- Add, edit, delete and filter transactions
- Manage income/expense categories
- Create and track budgets
- Create savings goals and record contributions
- View overview, trends and reports by period
- Manage notifications, profile, time zone and security

### 🧠 Financial assistant

- Financial Q&A in Vietnamese
- Uses the user's own data as context
- Saves conversation history
- Rename, archive and delete conversations
- Send feedback on AI answers
- Daily limit on the number of questions
- Automatically switches to a backup Gemini model when the main model has problems

### 🛠 Administration area

- Manage users, lock/unlock accounts
- Configure the AI quota for each user
- Manage system notifications
- Manage categories and transactions
- View AI logs, health checks and activity logs
- Configure system parameters

---

## 🏗 Architecture

```mermaid
flowchart LR
    U[Người dùng] --> FE[React + TypeScript]
    FE -->|REST / JWT| API[ASP.NET Core 10]
    FE -->|WebSocket / JWT| HUB[SignalR Hub]
    API --> DB[(SQL Server)]
    API --> AI[FastAPI AI Service]
    AI --> GEMINI[Google Gemini]
    API --> SMTP[SMTP]
```

> **Security principle:** the browser never calls Gemini or the AI service directly.
> ASP.NET Core handles authentication, authorization, quota checks and AI orchestration.

| Component | Technology | Main responsibility |
|---|---|---|
| Frontend | React 18, TypeScript 5, Vite 6, Tailwind CSS 4 | UI, routing and user experience |
| Backend | ASP.NET Core 10, Entity Framework Core 10 | Authentication, authorization and financial logic |
| Database | SQL Server | Stores accounts, transactions, budgets and AI logs |
| AI Service | Python, FastAPI, Google Gen AI SDK | Calls Gemini and handles model fallback |
| Realtime | ASP.NET Core SignalR | Receives notifications in real time |

---

## 📁 Project structure

```text
MoneyMind_AI/
├── frontend/                 # React + TypeScript
├── backend/                  # ASP.NET Core Web API
├── ai-service/               # FastAPI + Google Gemini
├── README.md                 # Project overview
└── DEVELOPMENT_SETUP.md      # Development environment guide
```

---

## 🔧 Requirements

| Tool | Recommended version |
|---|---|
| Windows | Windows 10/11 |
| .NET SDK | 10.0 or later |
| SQL Server | SQL Server 2019+ or SQL Server Express |
| Node.js | 20 or later |
| npm | Comes with Node.js |
| Python | 3.11 or later |
| Git | Latest version |

---

## 🚀 Quick start

For detailed instructions, see [DEVELOPMENT_SETUP.en.md](./DEVELOPMENT_SETUP.en.md).

### 1. Create the local configuration files

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item ai-service/.env.example ai-service/.env
Copy-Item frontend/.env.example frontend/.env.local
```

### 2. Start the AI service

```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python run.py
```

### 3. Start the backend

Open a second terminal:

```powershell
cd backend
dotnet restore
dotnet ef database update
dotnet run --launch-profile http
```

### 4. Start the frontend

Open a third terminal:

```powershell
cd frontend
npm ci --legacy-peer-deps
npm run dev
```

Open your browser at **<http://localhost:5173>**.

---

## 🌐 Local addresses

| Component | Address |
|---|---|
| UI | <http://localhost:5173> |
| Backend API | <http://localhost:5146> |
| Swagger UI | <http://localhost:5146/swagger> |
| Health check | <http://localhost:5146/api/health> |
| Notification Hub | `ws://localhost:5146/hubs/notifications` |
| Internal AI | <http://127.0.0.1:8001> |

---

## ⚙ Key configuration

| Variable | Component | Purpose |
|---|---|---|
| `ConnectionStrings__DefaultConnection` | Backend | SQL Server connection |
| `Jwt__Key` | Backend | Signs access tokens |
| `Encryption__MasterKey` | Backend | Encrypts data keys |
| `AIService__ServiceKey` | Backend | Authenticates the backend to the AI service |
| `SERVICE_KEY` | AI Service | Required key; must match the backend's |
| `GEMINI_API_KEY` | AI Service | Access to Google Gemini |
| `Google__ClientId` | Backend | Verifies the Google ID token |
| `VITE_GOOGLE_CLIENT_ID` | Frontend | Shows the Google sign-in button |

<div align="center">

> [!WARNING]
> Do not commit `.env`, `.env.local`, API keys, JWT keys or passwords.
> Do not change `Encryption__MasterKey` after data has been encrypted.

</div>

Generate local keys with PowerShell:

```powershell
# 32-byte Base64 key for Encryption__MasterKey
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))

# 32-byte hex key for JWT or the AI service
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

---

## 🧪 Testing

The AI service currently has unit tests for:

- Model fallback
- API quota and cooldown
- Timeouts and provider errors
- Invalid responses
- Model switching rules

```powershell
cd ai-service
python -m unittest discover -s tests -v
```

> The repository has no test project for the backend or frontend yet.
> Prioritize adding integration tests before release.

---

## 🔐 Security rules

- The frontend does not contain the Gemini API key
- The AI service is for internal access by the backend only
- All financial data must be checked for ownership
- Admin endpoints must require the `Admin` role
- Refresh tokens and sessions must be revoked on the server
- Production uses HTTPS, separate secrets and restricted CORS
- Never return provider responses or credentials to the outside

---

## 🛠 Development commands

<details>
<summary><strong>Backend</strong></summary>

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
<summary><strong>Frontend</strong></summary>

```powershell
cd frontend
npm ci --legacy-peer-deps
npm run dev
npm run build
npm run preview
```

</details>

<details>
<summary><strong>AI Service</strong></summary>

```powershell
cd ai-service
.\.venv\Scripts\Activate.ps1
python run.py
python -m unittest discover -s tests -v
```

</details>

---

## 📚 Documentation

- [Setup and development guide](./DEVELOPMENT_SETUP.en.md)
- [Troubleshooting](./TROUBLESHOOTING.en.md)
- [AI Service documentation](./ai-service/README.md)

---

<div align="center">

**Understand your money. Take charge of your future.**

Made for personal finance management

</div>
