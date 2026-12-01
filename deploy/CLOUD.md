**Ngôn ngữ / Language:** Tiếng Việt · [English](./CLOUD.en.md)

# Deploy lên Render + Vercel + Azure SQL + Cloud Run

Branch: `deploy` (Render và Vercel theo dõi branch này). Sơ đồ:

```text
Trình duyệt → Vercel (frontend) ──VITE_API_URL──► Render (backend) ──X-Service-Key──► Cloud Run (ai-service) → Gemini
                                                      └──► Azure SQL
```

Thứ tự làm: Azure SQL → Cloud Run → Render → Vercel → quay lại Render điền CORS. Các bí mật chỉ nhập trên dashboard.

## 1. Azure SQL
1. Tạo database (free offer nếu còn). Firewall: bật "Allow Azure services and resources" hoặc thêm IP của bạn
   (để chạy migration từ máy). Render free không có IP cố định, nên cần bật mục đầu hoặc mở dải rộng hơn.
2. Connection string:
   `Server=tcp:<server>.database.windows.net,1433;Database=<db>;User ID=<user>;Password=<pw>;Encrypt=True;TrustServerCertificate=False;Connection Timeout=30;`
3. Áp dụng migration một lần từ máy bạn (backend không tự migrate):
   ```powershell
   cd backend
   $env:ConnectionStrings__DefaultConnection = "<connection string>"
   dotnet ef database update
   ```
   Lặp lại mỗi khi có migration mới, trước khi deploy backend.

## 2. AI service trên Google Cloud Run
Cloud Run scale về 0 khi không dùng (có free tier), hỗ trợ streaming HTTP. Cần project có billing.
```powershell
gcloud run deploy moneymind-ai --source ai-service --region asia-southeast1 `
  --allow-unauthenticated --min-instances 0 --max-instances 2 --timeout 300 `
  --set-env-vars "GEMINI_MODEL_RESPOND=<model>,GEMINI_FALLBACK_MODELS=<m1,m2>" `
  --set-secrets "GEMINI_API_KEY=gemini-api-key:latest,SERVICE_KEY=ai-service-key:latest"
```
- Tạo secret trước: `gcloud secrets create gemini-api-key --data-file=-` (tương tự `ai-service-key`).
- `--allow-unauthenticated` là cần thiết vì Render không có danh tính Google; service được bảo vệ bằng `X-Service-Key`,
  nên `SERVICE_KEY` phải ngẫu nhiên, ≥ 32 ký tự (`openssl rand -hex 32`). Cùng giá trị với `AIService__ServiceKey` của backend.
- Cloud Run đặt `PORT=8080`, `ai-service` tự đọc `PORT`, không cần sửa code.
- Lệnh trả về URL dạng `https://moneymind-ai-xxxx.a.run.app`: dùng làm `AIService__BaseUrl`.
- Lần gọi đầu sau khi scale về 0 chậm vài giây (cold start). Đặt `--min-instances 1` nếu muốn bỏ độ trễ này (tốn phí).
- Phương án khác: Fly.io (`fly launch` trong `ai-service/`, cùng các biến môi trường trên).

## 3. Backend trên Render
1. New → Blueprint → chọn repo, branch `deploy`. Render đọc `render.yaml` và tạo service `moneymind-backend` (Docker, free).
2. Điền các biến `sync:false`: connection string, `Jwt__Key`, `Encryption__MasterKey` (không bao giờ đổi sau này),
   `AIService__BaseUrl` (URL Cloud Run), `AIService__ServiceKey`, `Seed__*`, `Google__ClientId`, `Smtp__*`.
3. `Cors__AllowedOrigins__0` = URL Vercel (ví dụ `https://moneymind.vercel.app`, không có dấu `/` cuối). Thêm `__1` nếu có tên miền riêng.
4. Gói free của Render ngủ sau ~15 phút không dùng: request đầu mất 30–60 giây.

## 4. Frontend trên Vercel
1. Import repo, **Root Directory = `frontend`**, Production Branch = `deploy`. `frontend/vercel.json` đã đặt build và rewrite SPA.
2. Biến môi trường (build time): `VITE_API_URL=https://<service>.onrender.com` (không có `/api`, không có `/` cuối),
   và `VITE_GOOGLE_CLIENT_ID` nếu dùng đăng nhập Google.
3. Google Cloud Console: thêm URL Vercel vào "Authorized JavaScript origins" của OAuth client.
4. Đổi biến `VITE_*` thì phải redeploy mới có hiệu lực.

## Kiểm tra
- Mở `https://<service>.onrender.com/swagger` không có (Production tắt Swagger); thử đăng nhập từ trang Vercel.
- Chat AI báo 503: kiểm tra `AIService__BaseUrl`, `SERVICE_KEY` hai bên có khớp, và log Cloud Run.
- Lỗi CORS: `Cors__AllowedOrigins__0` phải khớp chính xác origin (scheme + host).

## Ghi chú
- `.github/workflows/deploy.yml` (SSH + GHCR) giữ nguyên và không chạy khi `DEPLOY_ENABLED` chưa bật. Đừng bật nó cùng Render/Vercel.
- Backend dùng `UseForwardedHeaders` để nhận đúng scheme/IP sau proxy của Render.