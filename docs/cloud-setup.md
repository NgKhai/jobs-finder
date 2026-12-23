# Milestone 3 · Cấu hình đăng nhập và phát hành Jobs Finder

[README](../README.md) · [Workflow](../.github/workflows/ci.yml) · [Cấu hình Worker](../apps/api/scripts/cloud.mjs) · [API đăng nhập](../apps/api/src/access.ts)

Mã nguồn hỗ trợ ba môi trường. `pnpm dev` giữ nguyên đường chạy localhost bằng Wrangler local, không yêu cầu đăng nhập. Không mở cổng dev ra Internet. `pnpm build` rồi `pnpm cloud:check` kiểm tra gói phát hành staging và production bằng ID giả, không cần secrets. Kết quả xanh ở bước này chỉ xác nhận đóng gói. Xác nhận deploy thật qua job `deploy`, URL Worker và bài thử đăng nhập ở dưới.

## 1. Cloudflare

Mở [Cloudflare Dashboard](https://dash.cloudflare.com/), chọn tài khoản và mở Workers & Pages. Tạo hoặc xem [subdomain workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). Nếu là `khai.workers.dev` thì `WORKERS_SUBDOMAIN` là `khai`. Ghi lại Account ID. Nếu R2 yêu cầu kích hoạt thanh toán, kiểm tra điều kiện và ngân sách trước khi bật.

Tại root repo, mở PowerShell. Đăng nhập Wrangler với đúng tài khoản. Kiểm tra tài nguyên đang có và chỉ chạy lệnh create cho tài nguyên còn thiếu. Có thể tạo tương đương trên dashboard. Giữ hai bucket ở chế độ private. Worker do Actions tạo trong lần phát hành đầu tiên.

```powershell
pnpm --filter @jobs/api exec wrangler login
pnpm --filter @jobs/api exec wrangler whoami
pnpm --filter @jobs/api exec wrangler d1 list
pnpm --filter @jobs/api exec wrangler r2 bucket list
pnpm --filter @jobs/api exec wrangler d1 create jobs-finder-staging
pnpm --filter @jobs/api exec wrangler d1 create jobs-finder-production
pnpm --filter @jobs/api exec wrangler r2 bucket create jobs-finder-staging-private
pnpm --filter @jobs/api exec wrangler r2 bucket create jobs-finder-production-private
```

Ghi lại database ID riêng của từng D1. Không dùng ID của `apps/api/wrangler.jsonc` cho cloud. Tạo [API token cho Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) giới hạn trong tài khoản triển khai, với quyền sửa Workers Scripts và D1. Cấp quyền đọc thông tin tài khoản và R2 cần thiết cho binding khi được yêu cầu. Tách token giữa hai môi trường. Với cùng tài khoản, token có quyền sửa D1 toàn account có thể tiếp cận cả hai DB. Dùng tài khoản riêng nếu cần ranh giới hạ tầng độc lập. Không chia sẻ token hoặc Global API Key qua chat.

## 2. Google Cloud

Mở [Google Auth Platform](https://console.cloud.google.com/auth/overview). Chọn project, điền Branding với tên Jobs Finder, email hỗ trợ và liên hệ. Trong Audience chọn External, Testing và thêm email chủ tài khoản vào Test users. Thêm một email thử nghiệm khác ở Google nhưng để ngoài danh sách Jobs Finder để thử từ chối. Chỉ yêu cầu `openid email`. Xem [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).

Trong Clients, tạo hai OAuth client loại **Web application**. Thay `SUBDOMAIN` bằng giá trị ở bước 1 và đặt đúng một Authorized redirect URI cho mỗi client. Không thêm dấu gạch chéo cuối. Không cần JavaScript origin cho luồng chuyển hướng server này.

| Client | Authorized redirect URI |
|---|---|
| Staging | `https://jobs-finder-staging.SUBDOMAIN.workers.dev/api/v1/auth/google/callback` |
| Production | `https://jobs-finder-production.SUBDOMAIN.workers.dev/api/v1/auth/google/callback` |

Lưu Client ID và Client Secret vào đúng môi trường ở bước sau. Không đặt vào biến `VITE_*`, file nguồn hoặc Git. Nếu ứng dụng Google ở Testing, quyền đăng nhập còn phụ thuộc cấu hình Test users của Google.

## 3. GitHub Environments

Mở [Settings → Environments](https://github.com/NgKhai/jobs-finder/settings/environments). Repo đã có `staging` cho `refs/pull/*/merge` và `production` cho `main`. Cả hai yêu cầu NgKhai duyệt trong Actions trước khi job nhận secrets. Tại **mỗi** environment thêm các giá trị tương ứng.

| Kiểu | Tên | Nội dung |
|---|---|---|
| Variable | `CLOUDFLARE_ACCOUNT_ID` | Account ID |
| Variable | `WORKERS_SUBDOMAIN` | Phần trước `.workers.dev` |
| Variable | `D1_DATABASE_ID` | ID đúng DB của môi trường |
| Secret | `CLOUDFLARE_API_TOKEN` | Token của môi trường |
| Secret | `GOOGLE_CLIENT_ID` | OAuth Web client ID |
| Secret | `GOOGLE_CLIENT_SECRET` | Secret tương ứng |
| Secret | `OWNER_EMAIL` | Email Google đã xác minh của chủ tài khoản |
| Secret tùy chọn | `INVITED_EMAILS` | Mảng JSON các email được mời thêm, ví dụ `["test@example.org"]`. Mặc định `[]` |

Chỉ job deploy nhận các giá trị này. CLI ghi tạm secrets của ứng dụng vào thư mục tạm của runner, đưa vào Worker bằng `--secrets-file` và dọn sau đó. Token Cloudflare chỉ dùng ở runner. Không bật logging giá trị secrets.

## 4. Duyệt bản phát hành

1. CI chạy trên Windows bằng fixture. Đọc diff của PR, đặc biệt workflow và scripts. Trước khi cho phép dùng secrets, kiểm tra mã nguồn và nhánh đích đáng tin cậy.
2. Vào [Settings → Actions → Variables](https://github.com/NgKhai/jobs-finder/settings/variables/actions) của **repository**. Đặt `STAGING_SHA` bằng đủ 40 ký tự SHA đầu nhánh PR được duyệt. Chạy lại toàn bộ workflow PR hoặc mở lại PR. Job deploy chỉ chạy cho PR cùng repo khớp SHA. GitHub kiểm thử và deploy bản merge thử của PR. Commit mới cần duyệt lại. Xóa biến sau khi dùng.
3. Job lưu thông tin [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) vào log trước migration, chạy migration, chỉ seed mẫu trên staging và deploy Worker cùng web. [Smoke test](../apps/api/scripts/smoke.mjs) kiểm tra URL thật, guest, callback redirect, API 404 JSON và deep link. Nếu mới cấp tên miền, kiểm tra DNS trước khi thử lại một job lỗi.
4. Hoàn tất kiểm tra thủ công bên dưới trên staging. Khi được duyệt, merge PR vào main. Đặt biến repository `PRODUCTION_SHA` bằng SHA đầy đủ của commit trên main đã kiểm tra. Chọn [Actions → Jobs Finder → Run workflow](https://github.com/NgKhai/jobs-finder/actions/workflows/ci.yml) trên `main`. Job production yêu cầu khớp commit và qua CI. Xóa biến khi xong. Không có hai biến duyệt thì job deploy bị bỏ qua.
5. Xác nhận lại login, demo và đăng xuất trên production. Dashboard trống khi chưa có dữ liệu thuộc tài khoản. Quy trình release không đọc SQLite của laptop, không upload báo cáo, PDF, phiên Edge hay khóa Codex. Migration M2 chỉ nhập local. Không bật đồng bộ trước mốc agent và cloud sync.

## 5. Kiểm tra vận hành và quay lui

- Trình duyệt riêng tư mở `/app/discover` phải chuyển đến `/login`. Truy cập trực tiếp `/api/v1/jobs` trả 401. `/demo` và `/demo/saved` dùng 5 tin giả đóng gói trong trình duyệt, không gọi API.
- Chủ tài khoản đăng nhập Google sẽ thấy một vị trí mẫu ở staging. Mở chi tiết rồi đăng xuất, thử Back, refresh và gọi API. Tài khoản thử ngoài allowlist phải bị từ chối. Trên production kiểm tra một tài khoản khác không đọc được ID công việc của chủ tài khoản khi có dữ liệu.
- Cookie `__Host-flow` có hiệu lực 10 phút. State dùng một lần, gắn với trình duyệt và PKCE. Worker kiểm tra ID token Google, nonce và email đã xác minh, gắn `sub` khi chấp nhận lần đầu. Cookie `__Host-jobs` có hiệu lực 7 ngày, HttpOnly, Secure, SameSite=Lax. D1 chỉ lưu hash token. Logout kiểm tra Origin và header chống CSRF.
- Thu hồi tài khoản đã đăng nhập bằng câu lệnh sau trong console D1 của đúng môi trường, thay địa chỉ mẫu. Trigger xóa phiên ngay. Đồng thời cập nhật allowlist rồi deploy lại. Chỉ gỡ `revoked_at` khi có chủ đích cấp lại quyền.

```sql
UPDATE invitations SET revoked_at = unixepoch() WHERE email = 'test@example.org';
```

- Lỗi sau deploy cần ngừng ghi, chọn phiên bản Worker tương thích trước đó trong Deployments và kiểm tra lại secrets, binding, smoke test. Nếu không có bản trước, tắt route công khai. Migration M3 chỉ thêm bảng và trigger. Không xóa bảng khi quay lui ứng dụng. Nếu dữ liệu bị lỗi, kiểm tra bookmark trước migration, sao lưu trạng thái hiện tại và xác nhận phạm vi phục hồi trước thao tác khôi phục D1. Sau phục hồi, thu hồi các phiên có thể đã được khôi phục cùng DB.
