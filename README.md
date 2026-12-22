# Jobs Finder

Tìm việc từ nhóm Facebook, gộp bài đăng trùng và đối chiếu từng vị trí với CV bằng Codex CLI. Monorepo dùng pnpm Workspaces và Turborepo.

[Hướng dẫn Foundation](docs/foundation.md) · [Vận hành worker](docs/operations.md) · [Tài liệu thiết kế](docs/README.md) · [Roadmap](docs/roadmap.md)

## Chạy demo Milestone 1

Dùng Node.js 24.13+ trong nhánh 24, pnpm 12.4.2 và Windows x64. Mở PowerShell tại root repo.

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

Mở [Discover](http://localhost:5173/demo) để tìm kiếm và lưu việc mẫu, chuyển EN/VI hoặc Light/Dark/System. Lệnh dev chuẩn bị hai database local rồi chạy Vite và Hono. Kiểm tra [health](http://127.0.0.1:8787/api/v1/health) và [API mẫu](http://127.0.0.1:8787/api/v1/demo/jobs). Nhấn Ctrl+C để dừng.

Demo đọc 5 vị trí giả lập qua D1 local. Bookmark lưu trong trình duyệt. Không cần tài khoản Cloudflare, Google, Facebook hoặc Codex cho demo. Chưa nhập dữ liệu cá nhân vào website. Tauri mới có thử nghiệm Node sidecar. Xem [lộ trình migration](docs/migration.md) trước khi chuyển dữ liệu thật.

## Kiểm tra project

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm db:migrate
pnpm db:seed
pnpm test:e2e
```

Bộ test trình duyệt dùng Microsoft Edge với dữ liệu mẫu. Dừng dev server trước khi chạy E2E. Build web, desktop UI và API dry-run không deploy cloud. Xem [CI](.github/workflows/ci.yml) và [các bước kiểm tra Rust](docs/foundation.md).

## Worker Facebook hiện tại

Chạy từ thư mục gốc. Cần Edge và Codex CLI đã đăng nhập. `pnpm worker:scan` quét một lượt, `pnpm worker:analyze` chỉ phân tích dữ liệu đã lưu. Các lệnh bên dưới tiếp tục dùng phiên Edge và cache trong `data/`.

**Quyền riêng tư.** Khi phân tích, worker gửi nội dung bài đã lọc một số mẫu liên hệ và thông tin trong hồ sơ kỹ năng đến Codex. Chỉ dùng dữ liệu bạn có quyền thu thập và xử lý. Giữ `data/` và `groups.json` trên máy riêng.

Chạy trong PowerShell tại thư mục dự án. Các lệnh dưới đây giữ nguyên cấu hình đã có.

```powershell
pnpm install --frozen-lockfile
codex login status
New-Item -ItemType Directory -Force data
if (!(Test-Path groups.json)) { Copy-Item groups.example.json groups.json }
if (!(Test-Path data/profile.json)) { Copy-Item profile.example.json data/profile.json }
```

1. Nếu chưa đăng nhập Codex, chạy `codex login`. Kiểm tra tài khoản có quyền dùng model được chọn trong [codex.js](apps/worker/codex.js).
2. Thay URL mẫu trong `groups.json`. Khi thử lần đầu, dùng một nhóm và đặt `postsPerGroup` thành 10 để giới hạn số bài thu thập.
3. Điền kỹ năng và mục tiêu trong `data/profile.json` theo [mẫu hồ sơ](profile.example.json). Worker không tự đọc CV PDF.
4. Chạy `pnpm run login`, đăng nhập Facebook trong cửa sổ Edge riêng và đóng cửa sổ khi thấy bảng tin.
5. Chạy `pnpm run scan`. Xem các gợi ý đầu tiên trong terminal và mở `data/analysis-codex.json` để xem đầy đủ.

## Lệnh thường dùng

| Lệnh | Kết quả |
|---|---|
| `pnpm run usage:codex` | Xem tổng token worker và lưu mốc quota tài khoản trong `data/codex-quota.jsonl` |
| `pnpm run analyze --pilot` | 20 nội dung đầu sau lọc trùng theo thứ tự tên file, ghi `data/pilot-codex.json` |
| `pnpm run analyze` | Toàn bộ kho, ghi `data/analysis-codex.json` |
| `pnpm run scan` | Quét Facebook một lượt rồi phân tích bằng Codex |
| `pnpm start` | Quét và phân tích theo chu kỳ cấu hình |
| `pnpm test` | Chạy kiểm thử với bảng tin mô phỏng bằng Edge, không cần đăng nhập Facebook |

`pnpm start` chạy trong terminal đến khi dừng bằng Ctrl+C. Máy cần bật và tiến trình cần hoạt động. Mỗi lượt phân tích **toàn bộ kho đã lưu**, dùng lại cache khi có thể. Nếu đã có nhiều bài, giảm `postsPerGroup` chỉ giới hạn phần thu thập.

## Đọc báo cáo

Codex CLI là bộ phân tích duy nhất. Dùng `pnpm run analyze` để cập nhật báo cáo mà không mở Facebook. Bản cài mới chỉ cần hồ sơ, cấu hình và dữ liệu từ lượt quét của bạn. Bộ 401 bài lịch sử được lưu riêng.

- `summary` thống kê số URL, nội dung riêng biệt, bài trùng và số đề xuất theo nhóm.
- `entries[].roles[0]` là vị trí ưu tiên nhất của bài tuyển dụng. Xem các phần tử còn lại để tìm vị trí khác trong cùng bài.
- `strong` là phù hợp cao, `review` cần xem thêm, `low` là ưu tiên thấp. Kiểm tra điều kiện bắt buộc và hạn tuyển qua `sources[].url` trước khi ứng tuyển.
