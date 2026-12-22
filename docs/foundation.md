# Milestone 1 · Foundation

[README](../README.md) · [Mục lục](README.md) · [Roadmap](roadmap.md)

Xem [Discover M2](discover.md) để nhập dữ liệu và chạy ứng dụng hiện tại. Trang này mô tả riêng mốc Foundation.

## Phạm vi chạy được

| Package | Thực hiện trong M1 |
|---|---|
| apps/web | React, Vite, Tailwind, React Router, TanStack Query, i18next, Geist. Route /demo và /demo/saved với 5 vị trí giả, tìm theo tên, địa điểm hoặc kỹ năng và bookmark trên browser. |
| apps/api | Hono chạy qua Wrangler local. Health check truy vấn D1, danh sách demo dùng Drizzle, Zod kiểm tra input và output, lỗi JSON có requestId. |
| apps/desktop | Thử nghiệm Tauri v2 trên Windows x64. Giao diện React chỉ kiểm tra phiên bản Node sidecar. |
| apps/worker | Worker JavaScript và test Node được chuyển nguyên chức năng. Chạy các lệnh từ root để giữ đúng vị trí dữ liệu. |
| packages/config, contracts, shared | TS strict, Zod contract, đường dẫn API và hằng số nghiệp vụ. |
| packages/ui | Button theo mẫu shadcn với Radix Slot, CVA, Tailwind và các token dùng chung. |
| packages/database, local-database | Migration D1 local, SQLite cục bộ và seed lặp lại an toàn. |
| packages/prompts | Prompt Codex dùng từ worker, tách riêng để giữ nguyên cache key. |

Các route demo ở M1 kiểm tra kết nối qua **bảng fixture riêng** trên D1 local. Chỉ trạng thái demo của trình duyệt được thay đổi. Chưa có auth thật, trình nhập dữ liệu riêng, nguồn Facebook trên UI, đồng bộ thiết bị, khay hệ thống, gửi đơn, installer hoặc deploy. Không dùng cấu hình này để đưa dữ liệu cá nhân lên Internet.

## Phát triển

Dùng Node 24.13 trở lên trong nhánh 24 và pnpm 12.4.2. Từ thư mục gốc chạy `pnpm install --frozen-lockfile`, sau đó `pnpm dev`. Lệnh dev áp dụng migration và seed fixture local trước khi chạy hai server qua Turborepo. Nếu Wrangler hỏi xác nhận migration, kiểm tra đích là local. Ctrl+C dừng cả hai. Không yêu cầu Cloudflare account, Edge profile hay Codex khi chạy demo.

| Lệnh tại root | Hành vi |
|---|---|
| `pnpm db:migrate` | Áp dụng SQL cho D1 local và tạo SQLite `data/foundation.sqlite` |
| `pnpm db:seed` | Upsert 5 bản ghi demo và một event SQLite đã synced. Chạy sau migrate. |
| `pnpm dev:api` | Hono trên port 8787, không tự migrate |
| `pnpm dev:web` | Vite trên 5173, proxy /api đến 127.0.0.1:8787 |
| `pnpm dev:desktop` | Chạy thử Tauri, dev server port 1420 |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck` | ESLint, Prettier, TypeScript ở root và các package TS |
| `pnpm format` | Định dạng mã mới. Bỏ qua dữ liệu cá nhân, mã worker cũ và prompt để tránh thay đổi cache. |
| `pnpm test` | Turbo chạy Node tests và Vitest. Cần Edge cho feed giả lập. |
| `pnpm test:e2e` | Sau migrate và seed, dừng hai dev server trước. Playwright tự mở Vite và Wrangler local, kiểm tra HTTP và UI trên Edge. |
| `pnpm build` | Build hai giao diện và bundle API bằng Wrangler dry-run. Không deploy, không build installer. |

## API hiện có

- `GET /api/v1/health` trả `{"status":"ok","database":"connected"}` sau SELECT 1, lỗi kết nối trả 503. Không xác nhận bảng đã seed.
- `GET /api/v1/demo/jobs?limit=2` trả `items` sắp xếp score giảm rồi id tăng. Mặc định 10, cho 1–20. Trường lạ hoặc limit không hợp lệ trả 400. Đường dẫn không tồn tại trả 404. Xem [contract](../packages/contracts/src/index.ts).
- Nếu trang báo lỗi tải, kiểm tra API, chạy lại migration và seed. Xem [Wrangler config](../apps/api/wrangler.jsonc) với ID local giả. Không dùng --remote. Dữ liệu D1 trong `apps/api/.wrangler/`. SQLite tách biệt, chưa thay thế các file JSON thật.

## Hai thử nghiệm sớm

**Desktop.** Windows x64 cần Rust stable MSVC, công cụ build C++ và WebView2. Chạy `pnpm --filter @jobs/desktop probe` để sao chép Node hiện tại vào thư mục binaries riêng và kiểm tra phiên bản. Chạy `pnpm --filter @jobs/desktop build` rồi `cargo check --locked --manifest-path apps/desktop/src-tauri/Cargo.toml` để kiểm tra phần Rust. Trong dev dùng nút Check Node sidecar. Rust chỉ cho gọi lệnh cố định --version. Đây là phép thử runtime. Chưa đóng gói worker và các dependency Node vào installer.

**OAuth.** [Test mô phỏng](../apps/api/src/oauth.test.ts) kiểm tra callback, state và email trong danh sách mời bằng dữ liệu giả. Chưa kết nối Google, đổi code lấy token hay tạo session. Trước M3 cần kiểm tra callback đã đăng ký trên staging và xác minh token theo [security](security.md).

## CI và dữ liệu cá nhân

[GitHub Actions](../.github/workflows/ci.yml) chạy Windows khi có PR hoặc push main. CI chỉ có fixture, không sử dụng tài khoản cá nhân. Turbo không cache test. Không chạy collector, Codex hoặc deploy trong CI.

Riêng trên máy có đúng bộ 401 bài, dùng `node scripts/check-cache.mjs` để kiểm tra trước và sau refactor. Script chặn spawn, đọc bài từ root, yêu cầu khớp 338 nội dung và báo cáo cũ, không ghi lại báo cáo. Nếu thiếu cache hoặc đã thay đổi hồ sơ thì dừng. Đây là kiểm tra lịch sử, không phải lệnh cần chạy khi clone mới.
