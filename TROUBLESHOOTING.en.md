**Language / Ngôn ngữ:** [Tiếng Việt](./TROUBLESHOOTING.md) · English

# 🩺 MoneyMind AI: Troubleshooting

A guide for developers: common errors, how to tell which part is failing, and how to fix them. Every entry here is an error
that actually happened in the project, or a trap present in the current code.

- First-time setup: [DEVELOPMENT_SETUP.en.md](./DEVELOPMENT_SETUP.en.md). Code conventions: [AGENTS.md](./AGENTS.md).
- Commands are written for **PowerShell on Windows** and run from the repo root unless stated otherwise.

## Table of contents

1. [Diagnostic procedure](#1-diagnostic-procedure)
2. [One-minute quick check](#2-one-minute-quick-check)
3. [Lookup by UI message](#3-lookup-by-ui-message)
4. [Database and migrations](#4-database-and-migrations)
5. [Backend](#5-backend)
6. [Login and authorization](#6-login-and-authorization)
7. [AI assistant](#7-ai-assistant)
8. [AI actions and budget proposals](#8-ai-actions-and-budget-proposals)
9. [Frontend](#9-frontend)
10. [Wrong financial figures](#10-wrong-financial-figures)
11. [Tests and CI](#11-tests-and-ci)
12. [After a pull or merge](#12-after-a-pull-or-merge)
13. [Docker and deploy](#13-docker-and-deploy)
14. [Windows / PowerShell traps](#14-windows--powershell-traps)
15. [Preventing bugs when adding features](#15-preventing-bugs-when-adding-features)
16. [Bug report template](#16-bug-report-template)

---

## 1. Diagnostic procedure

Follow the steps in order. Most problems end at step 1 or 2.

1. **Are all 4 parts running?** SQL Server, backend (5146), ai-service (8001), frontend (5173 dev / 4173 preview).
   A chat 503 or a blank page is often just one part being down.
2. **Which layer is failing?** Open DevTools → Network and look at the failing request:
   - No request was sent → frontend error (check the Console).
   - The request returned an HTTP status → read `detail` in the body (ProblemDetails, in Vietnamese) and look it up in [section 3](#3-lookup-by-ui-message).
   - Status `0` / `(failed)` → backend is down, wrong port, or blocked by CORS.
3. **Read the log in the right place:**
   - Backend: the console window of `dotnet run`. A 500 error always has an `Unhandled exception for {Method} {Path}` line with a stack trace
     (`Middleware/ExceptionHandlingMiddleware.cs`). The browser only sees `An unexpected error occurred.`
   - ai-service: the console of `python run.py` (every Gemini call, which model failed, switches to a fallback model).
   - Database: the `AIProcessingLogs` table (each AI call, `Status`, `ErrorCode`), `ServiceHealthChecks`, `AuditLogs`.
4. **Reproduce with Swagger** (`http://localhost:5146/swagger`, click Authorize with an access token). If Swagger also fails,
   the bug is in the backend; otherwise it is in the frontend.
5. **Write a test that reproduces it** before fixing (see [section 11](#11-tests-and-ci)), then run all 4 verification commands.

## 2. One-minute quick check

```powershell
# Which ports are open, which process holds them
Get-NetTCPConnection -LocalPort 5146,8001,5173,4173 -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { $p = Get-Process -Id $_.OwningProcess; "$($_.LocalPort) -> $($p.Id) $($p.ProcessName)" }

# Backend + database: 200 {"status":"Healthy"}; 503 {"status":"Unhealthy"} means the backend runs but cannot reach the DB
Invoke-WebRequest http://localhost:5146/api/health -UseBasicParsing | Select StatusCode, Content

# ai-service: a 401 without the header is NORMAL (it means the service is running)
Invoke-WebRequest http://localhost:8001/health -Headers @{ 'X-Service-Key' = '<SERVICE_KEY in ai-service/.env>' } -UseBasicParsing

# SQL Server
Get-Service -Name 'MSSQL*'

# Migrations not yet applied (when the backend is running, add --configuration Release)
cd backend; dotnet ef migrations list --configuration Release   # a line with "(Pending)" has not been applied
```

Admins have a system check page: `GET /api/admin/system/health`, `POST /api/admin/system/health/check`
(Database, AIService, Email).

## 3. Lookup by UI message

The frontend turns HTTP errors into Vietnamese sentences (`useErrorText` in `pages/Auth.tsx`). To look them up in reverse:

| What the UI shows | HTTP | Common cause | See |
|---|---|---|---|
| "Không thể kết nối máy chủ…" ("Cannot connect to the server…") | 0 | Backend down / wrong `VITE_API_URL` / CORS | [5.1](#51-backend-does-not-start-or-does-not-accept-requests) |
| "Máy chủ chưa có chức năng này…" ("The server does not have this feature yet…") | 404 `REQUEST_FAILED` | The backend is running an **old build** without the new endpoint | [12](#12-after-a-pull-or-merge) |
| "Hệ thống đang gặp sự cố…" ("The system is having a problem…") | 500 | Unhandled exception → read the backend log | [5.2](#52-500-errors) |
| A specific Vietnamese sentence (e.g. "Danh mục không tồn tại." ("The category does not exist.")) | 400 / 404 / 409 | Business-rule error; the sentence is the `detail` from the backend | [5.3](#53-business-errors-400--404--409) |
| "Bạn thử quá nhiều lần…" ("You have tried too many times…") / "Bạn đã dùng hết N tin nhắn AI hôm nay…" ("You have used all N AI messages today…") | 429 | Rate limit, or the daily AI message quota is used up | [7.3](#73-429-and-409-in-chat) |
| Chat: "Dịch vụ AI tạm thời không khả dụng" ("The AI service is temporarily unavailable") | 503 | ai-service is down, or every Gemini model failed | [7.1](#71-chat-returns-503) |
| The chat page shows `Invalid column name …` | 500 | Missing migration | [4.2](#42-missing-migrations) |
| Kicked back to the login page repeatedly | 401 | Token expired and refresh failed, or `Jwt__Key` changed | [6](#6-login-and-authorization) |

## 4. Database and migrations

### 4.1 Cannot connect to SQL Server

**Symptoms:** `A network-related or instance-specific error…`, `The wait operation timed out`, `error: 258`,
`/api/health` returns 503, `dotnet ef` reports *Unable to determine which migrations have been applied*.

**Fix:**
1. Run `Get-Service MSSQL*`. If the service is stopped, start it again (SQL Server Configuration Manager or `Start-Service`).
2. Check `ConnectionStrings__DefaultConnection` in `backend/.env` (instance name, `TrustServerCertificate=True` in dev).
3. A named instance (`.\SQLEXPRESS`) needs the **SQL Server Browser** service running, or an explicit port.

### 4.2 Missing migrations

The error `Invalid column name …` or `Invalid object name …` means the code has a new model but the database does not have the migration. The error often shows up **somewhere completely different** from what you just changed (for example the column
`AIConversations.Kind` breaking the chat page).

```powershell
cd backend
dotnet ef migrations list --configuration Release   # look for the (Pending) line
dotnet ef database update --configuration Release
```

### 4.3 Creating a migration gives an empty or wrong result

| Symptom | Cause | Fix |
|---|---|---|
| The new migration has no `AddColumn`… | Old build, the model was not recompiled | Delete the empty migration, build, and create it again. Do not use `--no-build` right after editing the model |
| `The process cannot access the file … backend.exe` | The running backend holds the exe file | Add `--configuration Release`, or stop the backend |
| `No project was found` | Wrong directory | Run it inside `backend/` |
| The migration has an unwanted `DropColumn` / `DropTable` | A model was deleted by mistake, or the snapshot drifted after a merge | **Do not apply it.** Open the file and compare with `AppDbContextModelSnapshot.cs` |

Always open the migration you just created and read it before `database update`. A migration that deletes data needs the project owner's approval.

### 4.4 Chat data cannot be decrypted

**Symptoms:** chat history, conversation titles or AI action cards fail to load (`CryptographicException`,
`The computed authentication tag did not match`).

**Cause:** `Encryption__MasterKey` in `backend/.env` was changed (or a `.env` from another machine is used with the same DB).
**There is no way to recover** data encrypted with the old key. Restore the old key. If it is lost for good, the chat data in that DB has to be deleted.

## 5. Backend

### 5.1 Backend does not start or does not accept requests

| Symptom | Cause | Fix |
|---|---|---|
| `Failed to bind to address … address already in use` | An old process holds port 5146 | Use the command in [section 2](#2-one-minute-quick-check); only stop it when you are sure it is an old copy of this project |
| `… is not configured` / a startup exception about `Jwt`, `Encryption`, `ConnectionStrings` | A key is missing from `backend/.env` | Compare with `backend/.env.example` |
| `The framework 'Microsoft.NETCore.App', version '10…' was not found` | The .NET 10 SDK is missing | `dotnet --list-sdks` |
| The browser reports CORS | The frontend runs on an origin that is not declared | In dev, use the Vite proxy (`/api` → 5146) and leave `VITE_API_URL` empty. For another origin, add it to `Cors:AllowedOrigins` (in `.env`: `Cors__AllowedOrigins__0=http://...`) |
| A request to `/api/...` returns the frontend's HTML | The request hit the frontend port while the proxy is not enabled | Check the proxy in `vite.config.ts` and `VITE_API_URL` |

### 5.2 500 errors

The browser only sees `An unexpected error occurred.`; the real cause is in the backend log.

| Log / symptom | Cause | Fix |
|---|---|---|
| `InvalidOperationException` during binding, **every request** to one endpoint returns 500 | A record DTO uses `[property: Required]` | Put the attribute on the **parameter** (`[Required] string Name`). The test `DtoValidationTests.RequestRecordsKeepValidationOnConstructorParameters` catches this |
| `DbUpdateException` / `SqlException 2627, 2601` | Unique index violation | Check for duplicates before saving and throw `ConflictException` |
| `DbUpdateConcurrencyException` | The record was deleted/changed by another request | Read it again and retry, or return 409 |
| `NullReferenceException` in a service | Optional data (`CategoryName`, `AccountId`…) is null | Check for null and throw `BadRequestException` with a message |
| `InvalidOperationException: The configured execution strategy … does not support user-initiated transactions` | `EnableRetryOnFailure` is on but the code opens a transaction manually (`BudgetService.CreateManyAsync`) | Wrap it in `db.Database.CreateExecutionStrategy().ExecuteAsync(...)` |

Rule: an error caused by the user must be an `AppException` (400/404/409/429/503, `Helpers/AppExceptions.cs`) with a Vietnamese
message, and must not fall through to 500.

### 5.3 Business errors (400 / 404 / 409)

The sentence in `detail` is the one thrown by the service; search for that sentence in `backend/Services` to find the condition.

- **404 for data that "exists":** every query filters by `UserId`, so another user's record is always a 404. Check that you are
  logged in with the right account.
- **409 on budgets:** "Đã có ngân sách cho danh mục này trong khoảng thời gian đó." ("A budget already exists for this category in that period.") A category cannot have two
  budgets with overlapping dates. Edit the existing budget instead of creating a new one.
- **Deleting an account does not delete it:** an account that still has transactions or fund contributions can only be **archived** (by design).
- **Deleting a category does not delete it:** a category in use is only **disabled** (`IsActive = false`); it does not disappear from old transactions.

### 5.4 Data changed but the AI still answers with old figures

The financial context sent to the AI is cached for 60 seconds (`FinancialContextCache`). `SaveChanges` clears the cache automatically
(`FinancialDataChangeInterceptor`), but **`ExecuteUpdate` / `ExecuteDelete` do not**. After those calls you must call
`contextCache.Invalidate(userId)`.

## 6. Login and authorization

| Symptom | Cause | Fix |
|---|---|---|
| Every user is logged out after the backend restarts | `Jwt__Key` changed | Keep the key fixed in `.env` |
| 429 on login | `auth` rate limit: 10 requests/minute | Wait 1 minute; do not write scripts that log in repeatedly |
| The Google button is missing | `VITE_GOOGLE_CLIENT_ID` is empty (the button is hidden on purpose) | Set it in `frontend/.env.local`, with the same value as the backend's `Google__ClientId` |
| Google reports `origin_mismatch` / no popup | The origin is not declared in Google Cloud | Add `http://localhost:5173` (and `:4173` if you use preview) to Authorized JavaScript origins |
| 403 on `/api/admin/...` | The account does not have the Admin role | Log in with the seeded admin (`Seed__AdminEmail`) |
| An admin opening a personal page is redirected to `/admin` | By design: admins only use the `/admin` area | Use a regular user account |

## 7. AI assistant

Flow: browser → `POST /api/ai/chat/messages/stream` (backend: JWT, quota, encryption, context) → ai-service
`/v1/chat/stream` (`X-Service-Key`) → Gemini. The stream is **NDJSON**: each line is one JSON object, `start` / `delta` / `done` / `error`.

### 7.1 Chat returns 503

Check in this order:
1. **Is ai-service running** (port 8001)? This is the most common cause.
2. **Does the service key match?** `AIService__ServiceKey` (backend) must equal `SERVICE_KEY` (ai-service). If they differ,
   ai-service returns 401 and the backend log shows an error when calling `v1/chat/stream`.
3. **Gemini:** look at the ai-service console.

| ai-service log | Meaning | Fix |
|---|---|---|
| `Model X failed (unavailable / quota …). Skipping it for Ns.` then `Answering with fallback model …` | The main model is overloaded or out of quota, and the service switched to a fallback model | Normal. If it keeps repeating, add models to `GEMINI_FALLBACK_MODELS` |
| Every model failed | The whole key is out of quota, or a network problem | Wait, or change `GEMINI_API_KEY` |
| 400 `Thinking level is not supported` / `thinking_budget` | Wrong thinking type for the model family | `tools.py` → `thinking_for`: `gemini-2.5*` uses `thinking_budget=0`, `gemini-3*` uses `thinking_level="minimal"` |
| 400 / 401 / 403 `API key not valid` | Wrong key: it does **not** switch to a fallback model | Fix `GEMINI_API_KEY` |
| 404 model | The model name is wrong or the model was retired | Try the model with the real key before adding it to the list |

### 7.2 422 from ai-service

`ChatRequest` limits: `message` 1–4000 characters, `history` at most 30 turns (each ≤ 8000), `financial_context`
≤ 30,000 characters (`ai-service/app/schemas.py`). If you add data to `BuildContextAsync` and exceed 30,000 characters, every
message fails. Keep the context compact: whole VND numbers, no ids, no nulls (`CompactJson`).

### 7.3 429 and 409 in chat

| Code | Cause | Fix |
|---|---|---|
| 429 "Bạn đã dùng hết N tin nhắn AI hôm nay…" ("You have used all N AI messages today…") | The daily message quota is used up (counts `AIProcessingLogs` with `TaskType = "Chat"`, `Status = Completed` since 00:00 in the user's time zone) | An admin raises the quota (10 / 20 / 50 / unlimited), or wait until the next day |
| 429 right after many requests | `ai` rate limit: 20 requests/minute | Wait 1 minute |
| 409 | Each user can run only **one** AI request at a time (`UserRequestGate`) | Wait for the previous answer to finish; check that the frontend does not send twice |

Quick entry (`mode: "capture"`) also counts toward the quota.

### 7.4 Wrong or odd answers

| Symptom | Cause | Fix |
|---|---|---|
| The answer arrives all at once instead of word by word | A proxy has buffering on (nginx, IIS…) | Turn off buffering for `/api` (`X-Accel-Buffering: no` is already sent); see [section 13](#13-docker-and-deploy) |
| The text `[[intent:…]]` appears | `IntentTagFilter` was bypassed | Text must pass through the filter in `gemini_service.py` |
| The AI invents figures | The data is not in the context | Add the data to `BuildContextAsync` (no transaction descriptions, no email/user id) and update the description in `SYSTEM_INSTRUCTION` |
| The AI says "đã lưu" ("saved") | The prompt was edited wrongly | The rule "never say it has been saved" in `SYSTEM_INSTRUCTION` must stay |
| Quick entry conversations do not show in the history | By design: `Kind = QuickEntry` is hidden | The chat list query must filter `Kind == Chat` |
| Vietnamese printed to the Python console raises `UnicodeEncodeError` | Windows console | `$env:PYTHONIOENCODING='utf-8'` |

## 8. AI actions and budget proposals

The AI only **proposes**; each action is stored in the `AIActions` table (encrypted payload), and the backend only carries it out when the user clicks confirm.

### 8.1 The AI answers in text instead of showing a card

1. Is the function name in both `tools.py` (`ACTION_NAMES`) **and** `AIActionTypes.All` (`backend/DTOs/AIActions.cs`)?
   If one side is missing, the action is **silently dropped**. The test `test_intent_filter_and_tools.py` compares the two sides.
2. Does the prompt clearly ask to call the function? For budget proposals, the model once listed them in text on its own: the rule "BẮT BUỘC gọi
   `propose_budgets`, không liệt kê bằng văn bản" ("MUST call `propose_budgets`, do not list in plain text") in `SYSTEM_INSTRUCTION` must stay.
3. Quick entry mode only has `CAPTURE_TOOLS` (transactions, categories, accounts), so there are no budgets there.

### 8.2 The card shows up but is missing a category / account

The backend matches the AI's **name** against the user's data (`Match`: exact name, then accent-stripped). If nothing matches, the id is `null` and the card opens
with the select box ready. If it never matches: check whether the names in the context (`expenseCategories`, `incomeCategories`, `accounts`) equal the
real names, and whether the category is `IsActive`.

The AI creates a category "Vietcombank": a bank/wallet is an **account**; `ProposeAsync` already drops a `create_category` whose name matches an account.

### 8.3 Confirming an action fails

| Code | Meaning | Note |
|---|---|---|
| 400 | The data on the card is not valid yet | The card stays pending; fix it and confirm again |
| 409 "Thao tác này đã được xử lý." ("This action has already been processed.") | Already confirmed / cancelled earlier (double click, 2 tabs) | By design: it never runs twice |
| 404 | The action belongs to another user, or was deleted along with its conversation | |

If execution fails, `ConfirmAsync` puts the action back to `Pending` so the user can try again.

### 8.4 Budget proposals (`propose_budgets`)

| Symptom | Cause |
|---|---|
| The AI says there is not enough data | `expenseHistory` is empty: no spending in the last 3 months. By design |
| The sentence "Mình chưa lập được đề xuất ngân sách…" ("I could not put together a budget proposal…") | The backend dropped every item: the names did not match, or every category already has a budget overlapping the period |
| A category the AI mentioned is not on the card | It already has a budget in the period; the name is in the line "Đã có ngân sách trong kỳ nên không đưa vào" ("Already has a budget in this period, so it is not included") (`skippedCategories`) |
| 409 when clicking "Xác nhận tạo" ("Confirm and create") | A new budget was created for that category after the AI made its proposal. Everything is rolled back; untick that category and create again |
| Created, but the Budgets page does not show it | It is a budget for **next month**: the page only shows the selected period, so you will see it when that month starts |
| "TB … /tháng" ("Avg … /month") differs from the figure the AI wrote | The average is calculated by the **backend** from the DB; the AI must not calculate it itself. Trust the figure on the card |

`POST /api/budgets/bulk` and the confirm button both use `BudgetService.CreateManyAsync`: one Serializable transaction;
if one item fails nothing is saved, and an existing budget is never overwritten.

## 9. Frontend

### 9.1 Broken build (`npm run build` = `tsc --noEmit && vite build`)

| Error | Cause | Fix |
|---|---|---|
| `TS1117: An object literal cannot have multiple properties with the same name` in `vi.ts` | Duplicate translation key | Search for the key before adding; keep one copy |
| Type error in a `*.test.ts(x)` file | Test files are also checked by `tsc` | Fix the test together with the code |
| `Property 'x' does not exist on type 'AIActionPayload'` | `services/types.ts` is out of step with the backend DTO | Add the field to match C# (camelCase) |
| `Type '"new_type"' is not assignable to type 'AIActionType'` | A new action type was added but the union type was forgotten | Add it to `AIActionType` and to `meta` in `AIActionCard.tsx` |

### 9.2 Wrong UI

| Symptom | Cause | Fix |
|---|---|---|
| Text "disappears" (same color as the background) | `text-base` was used: in this project that is the **background color** (`--color-base`) | Use `text-[1rem]` |
| Wrong color in light/dark mode | A hard-coded hex or a Tailwind color (`text-amber-500`) | Use the variables in `index.css` (`ink`, `muted`, `alert`, `caution`…) |
| Income/expense are no longer green/red, or a warning shows red | Wrong token | `positive` / `negative` are only for income/expense; for severity use `alert` / `caution` |
| English text in the middle of the Vietnamese UI | A key is missing in `vi.ts` | Add the translation (`vi.test.ts` checks that the `{name}` placeholders in both versions match) |
| An amount has the wrong format / is not hidden when hide-balance is on | It was formatted by hand with `Intl` / `toLocaleString` | Use `money` / `compact` / `percent` in `lib/currency.ts` |
| A dialog is dimmed or covered inside a card | A hand-built `position: fixed` inside an element with `transform` | Use `Modal` (portal to `body`) |
| Other pages do not update after an AI action | The event is missing | Dispatch the `window` event `FINANCE_CHANGED_EVENT` (`mm-finance-changed`) |
| Typing `.5` in USD gives `5.` | Known bug in `AmountInput` | There is an `it.fails` in `AmountInput.test.tsx`; once fixed, change it to `it` |

### 9.3 Slow or bloated bundle

Measure with `npm run build` + `npx vite preview` (port 4173), **not** on the dev server. Common causes:

- A static import of `recharts`, `gsap`, or an import from `pages/Overview` in another page → pulls hundreds of KB into the first bundle.
- Writing `<motion.div>` instead of `<m.div>` (framer-motion must go through `LazyMotion`).
- A new page that does not use `React.lazy` in `App.tsx`.
- A page behind the AI page uses `useAmbientAI()` instead of `useAmbientAIView()` → it re-renders when the AI opens/closes.

Compare chunk sizes in the `vite build` output before and after the change.

## 10. Wrong financial figures

| Symptom | Cause | What must stay in sync |
|---|---|---|
| Account balance differs between pages | The amount contributed to funds was not subtracted | `AccountService`, `FinancialAnalysisService`, `FinancialGoalService.AvailableBalanceAsync`, `useWorkspaceData` |
| The spending report goes up after contributing to a fund | The contribution created an expense transaction | A fund contribution must **not** create a transaction |
| A transaction shifts to the previous/next day | The date was stored at 00:00 instead of 12:00 UTC | A date without a time is stored as `12:00 UTC` (backend and frontend) |
| Budget "spent" differs from the Budgets page | Different periods | `BudgetService.GetSpentAsync` uses `[StartDate, EndDate + 1 day)`; the Budgets page follows the selected period |
| "Today" is the wrong day | UTC time was used instead of the user's time zone | `FinancialAnalysisService.LocalToday(user.TimeZoneId)` |
| Two default wallets / accounts with the same name | The `Accounts` table has no unique index (UserId, Name) yet; two parallel requests | Known, not yet fixed in the backend |

## 11. Tests and CI

```powershell
cd backend.Tests; dotnet test --nologo
cd ai-service;    .\.venv\Scripts\python -m unittest discover -s tests
cd frontend;      npm.cmd test          # or: node node_modules\vitest\vitest.mjs run
cd frontend;      npm run build
```

Run a single test: `dotnet test --filter "FullyQualifiedName~BulkBudgetTests"`,
`python -m unittest tests.test_model_fallback -v`, `node node_modules\vitest\vitest.mjs run src/pages/Auth.test.tsx`.

| Error | Cause | Fix |
|---|---|---|
| Backend tests do not compile after adding a method to an interface | The hand-written fake does not have the new method yet (`TestSupport.cs`: `FakeBudgetService`, `FakeActions`, `FakeAnalysis`…) | Add the method to the fake |
| `TheApiHasTheExpectedNumberOfControllers` | A controller was added/removed | Update the number; a new endpoint must have `[Authorize]` or a deliberate `[AllowAnonymous]` |
| A test reads a record back and still sees the old value after `ExecuteUpdate` | The DbContext returns the tracked instance | `Db.ChangeTracker.Clear()` before reading |
| You want to use EF InMemory | `ExecuteUpdate`/`ExecuteDelete` need a relational provider | Use SQLite in-memory like `DbTestBase` |
| Decimal comparison is off | SQLite stores decimals as double | Use round values, or compare with a tolerance |
| ai-service `test_action_names` / `test_arguments_the_backend_reads_are_declared` | A tool was added without updating the lists in the test | Update both the test and `AIActions.cs` |
| A test fails only on a machine that has `frontend/.env.local` (seen before: `does not show the Google button…`) | The code reads `import.meta.env.*` at import time, so the developer's `.env.local` values leak into the test | The test must pin the value itself: `vi.mock` the module that reads the variable (see the top of `Auth.test.tsx`) |
| `Cannot find package 'jsdom'` / `Failed to start forks worker`, path contains `npm-cache\_npx` | `npx vitest` was run outside the `frontend` folder, so npx downloaded a different Vitest without jsdom | Run inside `frontend`: `npm.cmd test` or `npx vitest run <file>` |
| `npm test` blocked with "running scripts is disabled" | PowerShell execution policy | `npm.cmd test` |
| A component test fails with `document is not defined` | The DOM environment is missing | Put the docblock `// @vitest-environment jsdom` at the top of the file and render through `src/test/dom.tsx` |
| CI is red, local is green | Missing `npm ci` / lock file out of step / a local `.env` hides the error | Run exactly the 4 commands above; commit `package-lock.json` |
| A UI test passes sometimes and fails sometimes, more often on CI (for example `DropdownMenu` "closes when Tab moves on") | The test presses keys / asserts immediately, while the component does that work in a later frame (`requestAnimationFrame`, `setTimeout`) | Wait for the state before acting: `await waitFor(() => expect(item).toHaveFocus())`. Reproduce locally by slowing down `requestAnimationFrame` (`setTimeout(cb, 80)`) |
| A CI annotation points to a line that does not match the local file | You are looking at the line of a different test | Read the test name in the annotation (`file > describe > it`), not just the line number |

## 12. After a pull or merge

Do all the steps, in order:

```powershell
git status                                   # if "both modified" / "Unmerged" is still there, you are not done
git diff --name-only --diff-filter=U         # files still in conflict
git grep -n -E '^(<<<<<<<|>>>>>>>) '         # leftover conflict markers

cd backend; dotnet ef database update --configuration Release   # other people's new migrations
cd frontend; npm ci --legacy-peer-deps                          # new dependencies (stop the dev server first, otherwise EPERM)
# Stop and restart backend + ai-service: the running processes are still the old code
# Then run all 4 commands from section 11
```

**"Silent" conflicts:** Git merges them automatically but the code is still wrong. Cases that have happened:

- One side changed a function signature (for example `ExecuteAsync` returning `(Guid, payload)`), the other added a new branch using the old signature → a compile error
  on a line Git did not mark.
- One side added a method to an interface, the other added a fake in the tests → the tests do not compile.
- Both sides added an AI action type → merge them in **all of** `tools.py`, `AIActions.cs`, `AIActionService`,
  `AIChatService.IntentFor`, `types.ts`, `AIActionCard.tsx`, and the ai-service tests.
- Both sides changed the shape of the AI context (`BuildContextAsync`) and the prompt (`SYSTEM_INSTRUCTION`) → the two files must describe
  the same field names.
- Both sides added keys at the end of `vi.ts` → check for duplicate keys (TS1117).

If the browser shows "Máy chủ chưa có chức năng này" ("The server does not have this feature yet") right after a pull, the backend is running an old build.

## 13. Docker and deploy

| Symptom | Cause | Fix |
|---|---|---|
| The backend container fails with `Invalid column name` | The `migrate` service did not run / failed | `docker compose logs migrate`; the backend does not migrate itself |
| Chat 503 in Docker | ai-service listens on `127.0.0.1` instead of `0.0.0.0`, or `SERVICE_KEY` does not match | Check the root `.env` and the `ai-service` log |
| AI answers do not stream | A proxy in between has buffering on | The frontend's nginx already turns buffering off for `/api`; do not add another proxy with buffering on |
| Realtime notifications do not arrive | `/hubs` (WebSocket) is not proxied | `frontend/nginx.conf` must forward `/hubs` to the backend with the Upgrade header |
| Deploy does not run after CI is green | The repo variable `DEPLOY_ENABLED` is not `true` | See [deploy/README.en.md](./deploy/README.en.md) |
| Secrets leaked in an image | `.env` was copied into the image | Use only `.env` (git-ignored) or environment variables where it runs |

## 14. Windows / PowerShell traps

- **`Errno 10048` / locked exe:** an old process holds the port or the file. Find it with `Get-NetTCPConnection -LocalPort <port>`;
  only stop it when you are sure it is an old copy of this project.
- **`npm ci` fails with `EPERM … lightningcss…node`:** the running Vite dev server holds the file. Stop it, or use
  `npm install --legacy-peer-deps` (does not delete `node_modules`).
- **Do not use PowerShell `-replace` / regex to edit TSX:** it once broke a whole file with `{t('`. Use a Node script that replaces exact
  strings, and check that each string matches exactly once.
- **Line endings:** the repo has both CRLF and LF; keep each file's own style. Write files as UTF-8 without BOM.
- **PowerShell hashtables are case-insensitive** (`Amount` and `amount` are the same key) when you build JSON to test the API.
- **Lost console output** when running Node/Python: write it to a file (`cmd /c "node x.mjs > out.txt 2>&1"`) and read the file.
- **Creating a script file and running it in the same parallel batch:** the run command may execute before the file is written.
- **C# keywords in LINQ queries:** a variable named `from` cannot be used inside `from … in … where …` (`from.AddMonths(1)` is
  read as a new `from` clause). Compute the value into another variable before the query.

## 15. Preventing bugs when adding features

| When adding… | Also change |
|---|---|
| A column / table | A migration + read it carefully before applying; tell the team to run `database update` |
| An endpoint | Inherit `UserControllerBase` / `AdminControllerBase`; filter by `UserId`; DTO attributes on parameters; try it in Swagger; tests |
| A controller | Update the number in `ApiSecurityContractTests` |
| A method on an interface | The fake in `backend.Tests/TestSupport.cs` |
| An AI action type | `tools.py`, `AIActions.cs`, `AIActionService` (`Normalize`, `Resolve`, `ExecuteAsync`), `AIChatService.IntentFor`, `types.ts`, `AIActionCard.tsx`, `SYSTEM_INSTRUCTION`, ai-service tests |
| Data in the AI context | Stay under 30,000 characters, no transaction descriptions / email / user id; describe the fields in `SYSTEM_INSTRUCTION` |
| A UI string | `vi.ts` (no duplicate key, matching placeholders) |
| A page | `React.lazy`, a skeleton of the same size, empty and error states |
| Configuration / secrets | The matching `.env.example`; do not commit `.env` |
| A dependency | `npm install --legacy-peer-deps` and commit `package-lock.json` |

After trying with real data, **delete the test data**; test users use emails like `zz-...@example.com`.

## 16. Bug report template

```text
Symptom:      <what you see, on which page, with which account (do not include the password)>
Steps:        <the steps to reproduce>
Expected:     <what should have happened>
Failed request: <METHOD /api/...>  status <code>  detail "<sentence in the body>"
Backend log:  <the "Unhandled exception…" line and the first few stack trace lines>
ai-service log (if AI related): <relevant lines>
Version:      <git log -1 --oneline>   Migration pending: <yes/no>
Tried:        <what you have already ruled out>
```

Do not paste `.env`, tokens, passwords or users' real chat content into a bug report.
