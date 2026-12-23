# Triển khai và phát hành

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
## Phát hành Milestone 3

Dùng [runbook M3](cloud-setup.md) cho các bước hiện hành. Deploy cần SHA được duyệt trong repository variables và environment tương ứng. Agent ghép nối thuộc M6. Việc nhập báo cáo hiện chỉ chạy local.

## Ba môi trường

| Môi trường | API và giao diện | Dữ liệu và danh tính |
|---|---|---|
| Local | Vite và Hono qua Wrangler trên máy | D1 local, SQLite test, R2 mô phỏng, tài khoản phát triển |
| Staging | Worker và Static Assets riêng | D1, R2, OAuth callback và secrets riêng. Chỉ dùng fixture hoặc dữ liệu tổng hợp. |
| Production | Worker và Static Assets cùng origin, ban đầu dùng workers.dev | D1 production, R2 private, OAuth và allowlist thực, agent đã ghép |

Không dùng preview tạm thay cho staging. Demo là route public chạy fixture trên trình duyệt, không phải môi trường có quyền production. API xử lý `/api/v1/*` trước SPA fallback. Không trả HTML khi API báo 404.

## Thứ tự thiết lập dự kiến

1. Tạo workspace, pin toolchain và lockfile. Chạy build/test hoàn toàn bằng fixture. Không cần tài khoản Facebook thật cho CI.
2. Tạo Worker, D1, bucket R2 và binding riêng từng môi trường cloud. Không đưa file CV vào static assets. Giữ bí mật Google và session key trong secret store. Đặt callback theo domain thực tế.
3. Cấu hình Google OAuth, email chủ tài khoản đầu tiên và danh sách cho phép. Thử cả tài khoản không được mời. Tạo quyền deploy tối thiểu trong GitHub Environments.
4. Kiểm thử migration trên local và staging. Deploy asset Vite cùng Hono. Smoke test deep link, callback, phân quyền và dữ liệu demo trước khi cho phép production.
5. Sao lưu, triển khai migration tương thích ngược rồi phát hành app. Nhập dữ liệu thật theo [quy trình migration](migration.md). Kết nối agent riêng với production và kiểm tra sync. Không tự động đưa bộ lịch sử lên cloud khi deploy.

## CI/CD

`feat/*` → PR → lint, typecheck, unit test, migration validation, API integration, build web/API và E2E smoke → deploy bản được xét duyệt lên staging → kiểm tra → merge main → deploy production qua GitHub Actions.

- PR từ nguồn không tin cậy dùng fixture và không có secrets. Chỉ workflow được phép mới triển khai staging. Ghi commit SHA cho từng artifact và deploy.
- Migrations theo hướng thêm cột hoặc bảng trước, chuyển dữ liệu và kiểm tra rồi mới bỏ cấu trúc cũ ở bản sau. Snapshot trước thay đổi. Khi lỗi, ngừng ghi, rollback ứng dụng về bản tương thích rồi kiểm tra dữ liệu. Khôi phục backup trong môi trường riêng trước khi thay dữ liệu thật.
- Release Windows x64 theo tag riêng, đóng gói Tauri và sidecar, xuất installer .exe hoặc .msi cùng SHA256SUMS. Kiểm thử máy sạch có Edge và Codex CLI. Không nhúng session hay credential. Nêu tình trạng ký số trong release notes. Auto-update và ký số chính thức cần đánh giá riêng sau V1.

## Vận hành trong ngân sách

Mục tiêu phát sinh **0 đồng/tháng** ngoài ChatGPT hiện có. Cho phép khai báo thẻ, không giả định mọi dịch vụ có hard cap. Trước khi bật billing, kiểm tra lại giá và thiết lập cảnh báo, giới hạn ghi, kích thước upload và số thiết bị. Không tự chuyển gói trả phí.

- Theo dõi [Workers](https://developers.cloudflare.com/workers/platform/pricing/) theo request và CPU, [D1](https://developers.cloudflare.com/d1/platform/pricing/) theo dòng đọc, ghi và [dung lượng từng DB](https://developers.cloudflare.com/d1/platform/limits/), [R2](https://developers.cloudflare.com/r2/pricing/) theo dung lượng và thao tác. Cộng cả staging, CI và lưu trữ artifact.
- Kịch bản dự toán một agent chạy 24 giờ với polling 30 giây có 2.880 poll/ngày. Hạn chế query theo index, trả delta và gửi batch. Theo dõi p95 API, lỗi, độ dài outbox, tuổi job chờ, thời gian sync cuối và phần trăm quota.
- Khi gần hạn mức, giãn poll, giảm log, hoãn tác vụ không thiết yếu, giữ dữ liệu chưa gửi local và báo người dùng. Website cần truy cập được khi laptop tắt, vẫn phụ thuộc dịch vụ cloud.
- Kiểm tra [đóng gói sidecar Tauri](https://v2.tauri.app/develop/sidecar/) và tương thích OAuth trên origin thực trước release. Email notification hoãn đến khi có domain.
