# Công nghệ và tổ chức mã nguồn

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
| Lớp | Lựa chọn | Lý do |
|---|---|---|
| Web | React, Vite, TypeScript, React Router | Dashboard responsive, tách route demo và cá nhân |
| UI | Tailwind CSS, shadcn/ui, Lucide, Geist, Recharts | Dùng lại giao diện web và tray, biểu đồ theo nhu cầu |
| Dữ liệu UI | TanStack Query, React Hook Form, Zod | Cache theo tài khoản, xác thực form và dữ liệu API. Chỉ thêm Zustand nếu state giao diện cần chia sẻ phức tạp. |
| Cloud | Hono trên Workers, Static Assets | Một origin cho SPA và REST, giảm cấu hình cookie và CORS |
| Lưu trữ | Drizzle, D1 với BLOB cho PDF, SQLite local | Tách dữ liệu đồng bộ, công việc local và file PDF |
| Desktop | Tauri v2, Rust, React, Node.js sidecar | Rust quản lý vòng đời, tái sử dụng collector và Codex hiện có |
| Công cụ | pnpm Workspaces, Turborepo, ESLint, Prettier, Vitest, Playwright | Kiểm tra độc lập theo package và cache build |
| Phát hành | GitHub Actions, Cloudflare, GitHub Releases | Tách deploy web và installer Windows x64 |

## Cấu trúc đích

```text
apps/
  web/               routes, features, i18n, demo
  api/               Hono, middleware, modules, wrangler.jsonc
  desktop/           React và src-tauri
  worker/            collectors, analyzers, commands, sync
packages/
  ui/                component và token dùng chung
  database/          schema D1, migration cloud
  local-database/    schema SQLite, migration local
  contracts/         Zod, DTO, version giao thức
  shared/            quy tắc nghiệp vụ thuần
  prompts/           prompt, output schema và phiên bản
  config/            TypeScript, ESLint, cấu hình test
scripts/             import dữ liệu và tạo fixture demo
docs/                tài liệu, quyết định và quy trình
.github/workflows/   CI, staging, production, desktop release
data/                dữ liệu cá nhân, Git bỏ qua
```

Giữ API và web là hai package dù deploy cùng nhau. Web và desktop UI không import thư viện chứa bí mật hay driver database. API không import Node.js sidecar. Hai bộ migration có lịch sử riêng. Chỉ chia sẻ kiểu dữ liệu và quy tắc thật sự giống nhau.

## Quy ước triển khai

- Bật `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride` và `noImplicitReturns`. Kiểm tra dữ liệu ngoài tiến trình bằng Zod ngay cả khi kiểu TypeScript khớp.
- Chuyển từng module JS sang TS, giữ test hành vi cho đến khi có test thay thế. Giữ lệnh npm hiện tại trong giai đoạn chuyển tiếp. Sau khi chuyển package manager, chỉ giữ một lockfile và cập nhật README cùng CI.
- Turbo chạy lint, typecheck, test và build theo dependency graph. Không cache task đọc CV, truy cập phiên Edge, chạy Codex thật, migration hoặc deploy.
- Thử nghiệm sớm quy trình đóng gói Node, driver SQLite và Playwright trên Windows sạch. Xác minh khả năng dùng CLI đã cài ngoài qua PATH trước khi chốt bộ công cụ đóng gói.
