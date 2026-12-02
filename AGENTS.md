# AGENTS.md — Hướng dẫn cho AI agent và thành viên mới

File này được Kiro nạp tự động vào **mọi** phiên làm việc (cũng được nhiều công cụ AI khác đọc). Hãy giữ nó ngắn:
chỉ ghi những điều dễ làm sai. Cách cài đặt và chạy chi tiết nằm ở [README.md](./README.md) và
[DEVELOPMENT_SETUP.md](./DEVELOPMENT_SETUP.md); tài liệu AI service ở [ai-service/README.md](./ai-service/README.md);
tra và sửa lỗi ở [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) (gặp lỗi mới đã giải quyết thì thêm vào đó).

## Dự án

Ứng dụng quản lý tài chính cá nhân, giao diện tiếng Việt, có trợ lý AI (Gemini).

| Phần | Thư mục | Công nghệ | Cổng dev |
|---|---|---|---|
| Frontend | `frontend/` | React 18, TypeScript, Vite, Tailwind 4 | 5173 (proxy `/api` → 5146) |
| Backend | `backend/` | ASP.NET Core 10, EF Core 10, SQL Server, SignalR | 5146 |
| AI service | `ai-service/` | Python 3.11, FastAPI, Google Gen AI SDK | 8001 (chỉ nội bộ) |

Luồng AI: trình duyệt → backend (JWT, hạn mức, mã hóa, ngữ cảnh tài chính) → ai-service (`X-Service-Key`) → Gemini.
Trình duyệt **không bao giờ** gọi ai-service hay Gemini. Khóa Gemini chỉ nằm trong `ai-service/.env`.

## Kiểm tra trước khi báo xong

```powershell
cd backend.Tests; dotnet test --nologo                       # build cả backend, phải 0 lỗi và 0 test fail
cd frontend;      npm test                                   # vitest
cd frontend;      npm run build                              # tsc --noEmit (gồm cả file test) rồi vite build
cd ai-service;    .\.venv\Scripts\python -m unittest discover -s tests
```

GitHub Actions (`.github/workflows/ci.yml`) chạy đúng các lệnh này cho mỗi push và pull request vào `main`.
Đỏ trên CI nghĩa là chưa xong, kể cả khi `dotnet build` ở máy vẫn qua.

Khi đổi API, ngoài test hãy thử thật qua Swagger (`http://localhost:5146/swagger`) hoặc script, và **xóa dữ liệu thử**
sau đó (người dùng thử đặt email dạng `zz-...@example.com`).

## Test

| Phần | Công cụ | Vị trí | Ghi chú |
|---|---|---|---|
| Backend | xUnit + SQLite in-memory | `backend.Tests/` | Không dùng EF InMemory vì `ExecuteUpdate`/`ExecuteDelete` cần provider quan hệ. Decimal lưu dạng double (`DecimalAsDoubleModelCustomizer`). Fake viết tay, không dùng Moq. |
| AI service | `unittest` (stdlib) | `ai-service/tests/` | Không cần key thật, không gọi Gemini. Gọi thẳng hàm endpoint, không dùng `TestClient`. |
| Frontend | vitest (+ jsdom, Testing Library cho component) | `src/**/*.test.ts(x)` | Test chạy trong môi trường Node; file component cần docblock `// @vitest-environment jsdom` và `src/test/dom.tsx`. |

- Thêm hoặc đổi dịch vụ AI, loại thao tác, controller: sửa test tương ứng trong cùng commit.
  `ApiSecurityContractTests` đếm số controller và liệt kê endpoint ẩn danh. Thêm controller thì cập nhật số đó, và
  endpoint mới phải có `[Authorize]` (hoặc `[AllowAnonymous]` có chủ đích).
- Thêm chuỗi vào `vi.ts`: `vi.test.ts` kiểm tra placeholder (`{name}`) ở hai bản phải khớp.
- `test_intent_filter_and_tools.py` đối chiếu tên action và giới hạn 5 với `backend/DTOs/AIActions.cs`. Thêm loại
  thao tác AI mới mà quên một trong hai phía thì test này báo.
- File test frontend nằm trong `src/` và được `tsc` kiểm tra: lỗi kiểu trong test làm hỏng `npm run build`.
- `AmountInput.test.tsx` có một `it.fails` ghi lại lỗi đã biết (gõ `.5` ở USD ra `5.`). Khi sửa lỗi, test này sẽ
  báo và cần đổi thành `it`.

## Docker

Mỗi phần có `Dockerfile` riêng (`backend/`, `ai-service/`, `frontend/`) và `docker-compose.yml` ở gốc chạy cả hệ thống:

```powershell
Copy-Item .env.example .env      # điền DB_PASSWORD, SERVICE_KEY, GEMINI_API_KEY, JWT_KEY, ENCRYPTION_MASTER_KEY, SEED_ADMIN_PASSWORD
docker compose up --build        # mở http://localhost:8080
```

- Backend **không tự migrate khi khởi động**. Compose chạy service `migrate` (target `migrate` của `backend/Dockerfile`,
  là EF bundle) trước backend. Đổi model thì tạo migration như mục dưới, image tự áp dụng khi chạy lại.
- ai-service chỉ ở mạng nội bộ của compose (không mở cổng ra ngoài). Trong container nó nghe `0.0.0.0`.
- nginx của frontend chuyển `/api` và `/hubs` (SignalR/WebSocket) sang `backend:8080`, tắt buffer để câu trả lời AI
  stream được. Không đặt proxy khác chen giữa mà bật buffer.
- Bí mật chỉ nằm trong `.env` (git-ignored) hoặc biến môi trường của nơi chạy, không đưa vào image.

## Deploy

`.github/workflows/deploy.yml` chạy sau khi CI xanh trên `main`: build image lên GHCR rồi SSH vào máy chủ chạy
`deploy/docker-compose.prod.yml`. Nó chỉ chạy khi biến repo `DEPLOY_ENABLED=true`. Hướng dẫn cài máy chủ, secret cần
khai báo và cách rollback nằm ở [deploy/README.md](./deploy/README.md). Database production là Azure SQL, không chạy trong compose.

## Quy ước backend

- **Tầng:** `Controllers/` → `Services/Interfaces` + `Services/Implementations` → `Data/AppDbContext`. DTO trong
  `DTOs/Requests`, `DTOs/Responses`. Đăng ký DI trong `Program.cs`.
- **Phân quyền:** controller người dùng kế thừa `UserControllerBase` (có `[Authorize]`, lấy `UserId`); controller admin
  kế thừa `AdminControllerBase` (`[Authorize(Roles = Admin)]`). Mọi truy vấn dữ liệu tài chính phải lọc theo `UserId`.
- **Route** viết cố định, kebab-case: `[Route("api/financial-goals")]`, admin dưới `api/admin/...`.
- **Lỗi:** ném `BadRequestException`, `NotFoundException`, `ConflictException`, `ForbiddenException`,
  `TooManyRequestsException`, `ServiceUnavailableException` (`Helpers/AppExceptions.cs`). Middleware đổi sang
  ProblemDetails. Thông báo cho người dùng viết **tiếng Việt**; comment code viết tiếng Anh.
- **JSON:** camelCase, enum dạng chuỗi (`"Expense"`). Thời gian lưu UTC; khi trả ra dùng `DateTimeKind.Utc` để có `Z`.
  Giao dịch chỉ có ngày được lưu lúc **12:00 UTC** của ngày đó (giống frontend).
- **Validation:** attribute trên record DTO chỉ chạy khi model binding. Service gọi service khác (ví dụ
  `AIActionService`) phải tự kiểm tra dữ liệu.
- **Bí mật:** đọc từ `backend/.env` (DotNetEnv, đã git-ignore). Thêm cấu hình mới thì cập nhật `.env.example`.
  **Không bao giờ đổi `Encryption__MasterKey`** khi đã có dữ liệu chat: dữ liệu cũ sẽ không giải mã được.

- **Số dư tài khoản** = `InitialBalance` + thu − chi − tiền đã góp quỹ từ tài khoản đó (`GoalContributions`).
  Góp quỹ **không** tạo giao dịch (để báo cáo chi tiêu không sai). Mọi chỗ tính số dư phải trừ phần góp quỹ:
  `AccountService`, `FinancialAnalysisService`, `FinancialGoalService.AvailableBalanceAsync`, frontend
  `useWorkspaceData`. Tài khoản còn giao dịch hoặc khoản góp quỹ thì chỉ được **lưu trữ**, không xóa.
- **Admin không được xem giao dịch từng người.** `/api/admin/transactions/stats` chỉ trả số liệu tổng hợp; danh mục do
  user tự tạo và danh mục có dưới 3 người dùng được gộp chung (`AdminTransactionService.MinGroupSize`). Đừng thêm
  endpoint admin đọc giao dịch chi tiết.
- **Tài khoản Admin chỉ dùng khu `/admin`**: frontend chuyển admin khỏi mọi trang cá nhân và không tải dữ liệu cá nhân.
- **Nhắc góp quỹ:** `GoalReminderService` (`BackgroundService`, chạy khi khởi động rồi mỗi 30 phút) tạo thông báo vào
  `ReminderDay` theo múi giờ của user; `LastReminderOn` chặn gửi trùng trong ngày. Ngày 29–31 dời về cuối tháng ngắn.
- **Số điện thoại:** `Helpers/PhoneNumberRules.cs` (`[ValidPhoneNumber]`, lưu dạng chuẩn `0901234567` / `+1650…`) và
  `frontend/src/lib/phone.ts` là **cùng một quy tắc**: sửa một bên thì sửa cả bên kia.

### Migration

```powershell
dotnet ef migrations add <Ten> -o Migrations
dotnet ef database update          # không dùng --no-build ngay sau khi vừa tạo migration
```

- Nếu backend đang chạy, file exe bị khóa: thêm `--configuration Release` hoặc dừng backend trước.
- Mở migration vừa tạo để kiểm tra trước khi áp dụng; migration rỗng nghĩa là build cũ chưa có thay đổi model.
- Sau khi `git pull`, chạy `dotnet ef database update`: thiếu migration gây lỗi `Invalid column name` ở chỗ khác hẳn.

## Dữ liệu nhạy cảm và AI

- Nội dung chat (`AIChatMessages`, tiêu đề hội thoại) và chi tiết thao tác AI (`AIActions`) được **mã hóa AES-GCM**
  bằng khóa riêng của từng user (`IEncryptionService`). Không lưu bản rõ, kể cả trong `localStorage` của frontend.
- Ngữ cảnh tài chính gửi cho Gemini (`FinancialAnalysisService.BuildContextAsync`) **không** chứa mô tả giao dịch,
  email hay id người dùng. Ngữ cảnh được cache 60 giây (`FinancialContextCache`) và bị xóa tự động khi
  `SaveChanges` đổi giao dịch, tài khoản, danh mục, ngân sách, quỹ (`FinancialDataChangeInterceptor`).
  **`ExecuteUpdate`/`ExecuteDelete` bỏ qua interceptor**: gọi `contextCache.Invalidate(userId)` ngay sau đó.
- **Hạn mức tin nhắn:** đếm bản ghi `AIProcessingLogs` có `TaskType = "Chat"` và `Status = Completed` từ 00:00 theo
  múi giờ của user. Admin cấp 10 / 20 / 50 / không giới hạn (-1).
- **Model:** do hệ thống chọn, không cho user chọn. Danh sách ưu tiên trong `ai-service/.env`
  (`GEMINI_MODEL_RESPOND`, `GEMINI_FALLBACK_MODELS`). Thử một model với key thật trước khi thêm vào danh sách.
- **Thinking theo họ model** (`ai-service/app/tools.py` → `thinking_for`): `gemini-2.5*` dùng `thinking_budget=0`,
  `gemini-3*` dùng `thinking_level="minimal"`. Dùng sai kiểu sẽ bị 400.

### Thao tác AI (AI đề xuất, user xác nhận)

AI không bao giờ tự lưu. Thêm một loại thao tác mới phải sửa **đủ 4 chỗ**:

1. `ai-service/app/tools.py`: khai báo hàm (tham số snake_case).
2. `backend/DTOs/AIActions.cs`: `AIActionTypes` và trường trong `AIActionPayload`.
3. `backend/Services/Implementations/AIActionService.cs`: `Normalize`, `Resolve`, `ExecuteAsync` (gọi service có sẵn).
4. `frontend/src/components/ambient-ai/AIActionCard.tsx`: tiêu đề, dòng tóm tắt, form sửa, `missing()`.

Hiện có 7 loại: thêm giao dịch, thêm tài khoản, thêm danh mục, tạo ngân sách, tạo quỹ, góp quỹ, **đề xuất nhiều
ngân sách** (`propose_budgets`). Chưa có sửa hay xóa.

Ngân hàng / ví (Vietcombank, MoMo) là **tài khoản**, không phải danh mục: `ProposeAsync` bỏ `create_category` trùng tên
một tài khoản. Tiền nhận vào tài khoản mới là `create_transaction` riêng, không đặt vào `initial_balance`.

**Nhập nhanh** (`QuickEntry.tsx` trên trang Tổng quan): `POST api/ai/chat/messages` với `mode: "capture"`. Tin nhắn
được lưu vào một hội thoại ẩn mỗi user (`AIConversation.Kind = QuickEntry`, không hiện trong danh sách chat, không gửi
lịch sử) và vẫn tính vào hạn mức tin nhắn. Truy vấn danh sách hội thoại chat phải lọc `Kind == Chat`.

**`propose_budgets`** (một thẻ `BudgetProposalCard`, không phải `AIActionCard`): AI gửi tên danh mục + số tiền + lý do;
backend đối chiếu tên sang id của user (`Match`), bỏ tên không khớp, danh mục trùng, danh mục đã có ngân sách chồng kỳ
(ghi vào `skippedCategories`), rồi **tự tính** `averageSpent` / `historyMonths` / `currentSpent` từ DB (không lấy số của model). Khi xác nhận, client chỉ gửi
`categoryId` + `amount` của mục được chọn; `SelectBudgets` chỉ nhận danh mục có trong đề xuất đã lưu, rồi
`BudgetService.CreateManyAsync` tạo tất cả trong **một transaction Serializable** (lỗi là rollback toàn bộ, không ghi đè;
409 nêu tên danh mục đã có). `POST /api/budgets/bulk` dùng cùng hàm đó. Ngữ cảnh gửi Gemini (dạng gọn, không id) có
`expenseHistory.byCategory` (tên → số VND của 3 tháng đầy đủ + tháng hiện tại); không đủ lịch sử thì AI phải giải thích, không gọi hàm.
Nếu backend phải bỏ hết đề xuất, câu trả lời được thay bằng lời giải thích (`NoBudgetProposal`), không để "xem bên dưới".

## Quy ước frontend

- Gọi API qua `src/services/` (`http` axios + `getData`); kiểu trong `src/services/types.ts` khớp DTO backend.
  Streaming dùng `postStream` trong `client.ts` (axios không stream được trong trình duyệt). Giữ axios: đã cân nhắc
  đổi sang `fetch` (gói đầu nhẹ hơn ~22 KB gzip) nhưng chủ dự án chọn giữ thư viện.
- **PWA (cài như app):** `public/manifest.webmanifest`, `public/sw.js`, icon `public/icon-*.png`; service worker chỉ
  đăng ký ở bản build (`src/main.tsx`). `sw.js` **không bao giờ cache `/api` hay `/hubs`** (dữ liệu tài chính). Đổi
  logo/icon thì tăng `VERSION` trong `sw.js`. Chỉ cài được qua HTTPS (hoặc `localhost`).
- **App Android/Windows:** cùng bản build web, đóng gói bằng Capacitor (`capacitor.config.json`) và Tauri
  (`src-tauri/`) trong `.github/workflows/app.yml` (chạy khi push `deploy`, push tag `app-v*` hoặc bấm tay), phát hành lên GitHub Releases
  (`MoneyMind-AI.apk`, `MoneyMind-AI-Setup.exe`). App gọi backend `https://moneymind-backend-1joa.onrender.com`
  (đổi bằng biến repo `APP_API_URL`); build với `VITE_NATIVE=1` (không service
  worker) và không có nút Google. CORS backend phải có `https://localhost` (Android) và `http://tauri.localhost` (Windows).
  Thư mục `android/` và icon được tạo trong CI, không commit.
- **i18n:** chuỗi trong code viết tiếng Anh `t('Save changes')`, bản dịch tiếng Việt trong `src/i18n/vi.ts`.
  **Khóa trùng trong `vi.ts` làm hỏng build (TS1117)**: tìm khóa trước khi thêm.
- Sau khi một thao tác ngoài trang hiện tại đổi dữ liệu, phát `window` event `mm-finance-changed`
  (`FINANCE_CHANGED_EVENT`) để App tải lại giao dịch, ngân sách, quỹ, thông báo.
- Team dùng **npm** (`frontend/package-lock.json`, cài bằng `npm ci --legacy-peer-deps`). `pnpm-lock.yaml` là phần thừa từ trước.
  Thêm hoặc đổi dependency thì chạy `npm install --legacy-peer-deps` và commit `package-lock.json`, nếu không CI và Docker sẽ lỗi.
- **Tiền:** dữ liệu luôn là **VND**. Hiển thị chỉ qua `money` / `formatAmount` / `compact` / `percent` trong
  `src/lib/currency.ts` (tiếng Việt → VND, tiếng Anh → USD theo tỉ giá thật, cache 12 giờ, dự phòng 26.000).
  Các hàm này tự trả `••••••` khi user bật ẩn số dư (`setAmountsHidden` gọi trong `App.tsx`), nên **không** tự
  format tiền bằng `Intl`. Ô nhập tiền dùng `AmountInput` (chặn chữ, nhóm 3 số, gửi VND qua input ẩn).
- **Thành phần dùng chung:** ô chọn dùng `Select` / `FormSelect` (`components/Select.tsx`), menu dùng `DropdownMenu`,
  hộp thoại dùng `Modal` (portal ra `body`, `z-[90]`, nằm trên trang AI). Không dùng `<select>` gốc hay
  `window.confirm`.
- **Phân tích thông minh** (`pages/Intelligence.tsx`): mọi phát hiện tính bằng **luật** trong `lib/insights.ts`
  (`analyse()`) từ giao dịch + ngân sách thật của user; ngưỡng ghi ở đầu file. Không hiển thị con số hay kết luận do
  model sinh ra như dữ liệu; phần sinh nội dung chỉ nằm ở trợ lý AI (câu hỏi gợi ý mở trang AI). Dưới 3 giao dịch
  trong kỳ thì hiện trạng thái "chưa đủ dữ liệu". Mức độ dùng token `alert` (cam) / `caution` (vàng), không dùng
  `positive`/`negative`. Không ghi chữ kỹ thuật kiểu "mô phỏng", "dữ liệu mẫu" lên giao diện.
- **Trang Giao dịch** (`pages/Transactions.tsx`, lazy riêng, không nằm trong `Management.tsx`): thẻ tổng và nhận xét
  theo **kỳ ở đầu trang** (bộ chọn thời gian duy nhất); bộ lọc chỉ áp lên bảng. Biểu đồ 7 ngày / 30 ngày / 6 tháng
  tính từ mọi giao dịch, kết thúc ở cuối kỳ nhưng không quá hôm nay. Hàm thuần ở `lib/cashflow.ts`. Khoản chi bất
  thường dùng chung `unusualExpenses()` trong `lib/insights.ts` với trang Phân tích thông minh: sửa luật ở một chỗ.
  `TransactionTable` trong `components/transactions.tsx` vẫn dùng cho Tổng quan.
- **Trang Ngân sách** (`pages/Budgets.tsx`, lazy riêng; `BudgetForm` vẫn ở `Management.tsx`): số liệu thuần ở
  `lib/budgets.ts` (`summarizeBudgets`, `budgetTrend`). Trạng thái: vượt (đỏ) > sắp vượt (cam, ≥90% hoặc theo đà sẽ
  vượt) > cần chú ý (vàng, ≥ `alertThreshold`) > trong hạn mức (xanh). Dự báo cuối kỳ = chi đến nay ÷ phần kỳ đã qua,
  chỉ khi đã qua ≥25% kỳ (cùng ngưỡng Phân tích thông minh), làm tròn 1.000 ₫. Thẻ "MoneyMind AI Insight" và đề xuất
  là **luật**, không do model sinh; chỉ nút "Hỏi AI" gọi trợ lý thật. Không có ngân sách thì không hiện insight.
- **Tailwind:** có token màu `--color-base`, nên `text-base` là **màu nền** chứ không phải cỡ chữ: dùng `text-[1rem]`.
- **Đang tải:** dùng skeleton (`components/Skeleton.tsx`: `Skeleton`, `SkeletonText`, `useFadeIn`, `PageSkeleton`), không
  dùng spinner. Skeleton phải cùng kích thước với nội dung thật (đo bằng CLS). Mọi trang dữ liệu đều có skeleton. Cờ tải lần đầu là `data.ready` / `notifications.ready` /
  `savings.ready`; khi chưa sẵn sàng thì không hiện trạng thái rỗng ("Chưa có…").
- **Màu:** thương hiệu là gradient indigo → tím `#6366F1` → `#A855F7` (`accent` → `accent-2`), nền trắng lạnh dịu `#EEF1F6` / đen xám `#1C1C1F`; trang AI theo gradient của nút AI (`.ai-theme`, `.ai-backdrop`),
  nền trang có vòng tròn đồng tâm mảnh (từ góc trên phải) + vùng sáng tím để kính mờ hiện rõ (chế độ tối vẫn bật blur 16px; nếu vệt sáng quay lại trên Chromium thì tắt ở `index.css`).
  Thẻ Tổng số dư dùng class `.hero-card`. Chỉ dùng biến trong `index.css` (`brand`, `accent`,
  `accent-2`, `on-accent`, `ink`, `muted`, `line`…), không ghi cứng mã hex. Xanh/đỏ (`positive`/`negative`) chỉ dành cho thu/chi.
  Gradient AI `ai-from` → `ai-to` → `ai-warm` (indigo → tím → vàng cam `#F59E0B`) chỉ cho nút mở AI, huy hiệu phân tích tự động và đường biểu đồ dự đoán.
- **Hiệu năng (đã tối ưu, đừng làm hỏng):**
  - Mọi trang là `React.lazy` trong `App.tsx`; trang mới cũng phải lazy. `App.tsx` không import từ `pages/Overview`
    (dùng `lib/totals`), nếu không chunk Overview và biểu đồ sẽ vào bundle đầu.
  - framer-motion chạy qua `<LazyMotion>`: viết `<m.div>`, **không** `<motion.div>` (kéo cả engine vào bundle đầu).
  - GSAP chỉ import động trong `components/ambient-ai/aiIntro.ts` (hiệu ứng mở trang AI + biểu tượng bay từ nút, tải trước
    khi rê chuột vào nút AI; bỏ qua khi mở thẳng link `/assistant`). Không import tĩnh `gsap` ở nơi khác. Dùng `fromTo` với cả hai đầu,
    đọc DOM một lượt trước khi ghi, chỉ animate `transform`/`opacity` (không layout, không `filter`).
  - Trang nằm sau trang AI dùng `useAmbientAIView()` (chỉ `highlight` + hàm ổn định), không dùng `useAmbientAI()`: context đầy đủ
    đổi mỗi lần mở/đóng AI và làm Overview + biểu đồ render lại giữa hiệu ứng. `Overview` là `memo`; callback từ App truyền xuống
    phải ổn định (`useStableCallback`).
  - Component dùng chung cho nhiều trang không được đặt trong `pages/Overview.tsx` (ví dụ `components/SummaryCards.tsx`):
    import từ Overview kéo cả recharts (~110 KB gzip) vào trang không có biểu đồ.
  - Trang AI (`ambient-ai/AmbientAIPage.tsx`) là chunk lazy, tải khi rê chuột vào nút AI; `AmbientAI.tsx` chỉ giữ phần
    luôn hiện (nút, `HighlightCard`). Hằng số sự kiện nằm ở `ambient-ai/events.ts`, không import từ `AIActionCard`.
  - `recharts` chỉ import trong component lazy (`components/charts.tsx`, `admin/AdminCharts.tsx`); dữ liệu biểu đồ thuần
    nằm ở `lib/chartData.ts`.
  - Font Inter tự host (`@fontsource-variable/inter`), chỉ khai báo subset latin + vietnamese trong `index.css`, preload
    trong `index.html`. Logo giao diện là `public/logo-96.png` (`logo.png` 500 px chỉ là bản gốc).
  - Đo Lighthouse trên `npm run build` + `npx vite preview` (cổng 4173), **không** trên dev server (dev cho kết quả sai rất xa).

## Bẫy trên Windows / PowerShell

- In tiếng Việt từ Python ra console: đặt `$env:PYTHONIOENCODING='utf-8'`, nếu không sẽ gặp `UnicodeEncodeError`.
- `npm test` bị chặn bởi execution policy của PowerShell: dùng `npm.cmd test`, hoặc `node node_modules\vitest\vitest.mjs run`.
- Hashtable PowerShell **không phân biệt hoa thường** (`'Amount'` và `'amount'` là trùng khóa).
- Ghi file bằng `[IO.File]::WriteAllText(..., UTF8 không BOM)`; giữ nguyên kiểu xuống dòng (repo có cả CRLF và LF).
- Không dùng `-replace` / regex PowerShell để sửa file TSX: chuỗi như `{t('` từng bị biến thành `name` làm hỏng cả
  file. Dùng script Node thay chuỗi chính xác và **kiểm tra mỗi chuỗi khớp đúng 1 lần** trước khi ghi.
- Tạo file script rồi chạy nó trong cùng một lượt gọi song song: lệnh chạy có thể chạy trước khi file được ghi.
- Chat báo 503 thường là **ai-service đang tắt** (cổng 8001), không phải lỗi code. Cần chạy cả 3 phần.
- Lỗi `Errno 10048` / exe bị khóa: một tiến trình cũ đang giữ cổng. Kiểm tra `Get-NetTCPConnection -LocalPort <cổng>`
  và chỉ dừng tiến trình khi chắc nó là bản cũ của dự án.

## Cách làm việc theo phiên

- Chia việc lớn thành nhiều bước nhỏ, mỗi bước build hoặc test xong mới sang bước sau.
- Không chép nội dung README vào file này; cập nhật README khi đổi cách chạy hoặc kiến trúc.
- Khi context gần đầy, mở phiên mới và dán bản bàn giao ngắn:

```text
Mục tiêu: <việc đang làm>
Đã xong: <các bước + lệnh kiểm tra đã chạy>
Còn lại: <bước tiếp theo>
File liên quan: <đường dẫn>
Quyết định đã chốt: <ví dụ: AI phải chờ user xác nhận>
```

## Trạng thái gần nhất (cập nhật 26/11/2026)

26/11: làm lại trang Phân tích thông minh (tóm tắt, phát hiện ưu tiên, xu hướng, hỏi AI) và trang Giao dịch (thẻ tổng
có xu hướng nhỏ, biểu đồ dòng tiền, bộ lọc kết hợp, nhóm theo ngày, hộp chi tiết, nhận xét giao dịch) và trang Ngân
sách (AI insight, 4 thẻ tổng, xu hướng + phân bổ, đề xuất, thẻ theo danh mục); lời chào theo giờ thật.

Đã xong và đã kiểm tra (build + thử trên trình duyệt): trang Tài khoản; góp quỹ lấy tiền từ tài khoản và nhắc góp quỹ
hằng tháng (migration `AddGoalContributionsAndReminders`); thống kê giao dịch tổng hợp và quản lý danh mục mặc định cho
admin; ẩn toàn bộ số tiền; quy đổi VND/USD; validate số điện thoại; đăng nhập Google; tối ưu hiệu năng (Tổng quan
Lighthouse 70 → 94, đăng nhập 88 → 98).

Còn mở:
- **Xác minh khi đổi email / số điện thoại:** chưa làm, đang chờ chốt: gửi SMS bằng gì (đề xuất in mã ra log khi dev),
  có hỏi mật khẩu trước khi đổi email không, và cho thêm migration bảng `ContactVerifications`.
- Bảng `Accounts` chưa có unique index (UserId, Name) cho tài khoản chưa lưu trữ: hai request song song có thể tạo trùng.
  Frontend đã chặn việc tạo ví mặc định hai lần, backend thì chưa.
- Google Sign-In chưa nhận origin `http://localhost:4173` (bản preview); cần thêm trong Google Cloud nếu muốn dùng.
- Dữ liệu thử cũ còn trong DB local: các user `*@example.com` như `goaltest…`, `hide…`, `phone…`, `accounts…`,
  `taskbar…`, `statsuser…` (tạo trước khi có quy ước `zz-`). Xóa nếu cần DB sạch.
