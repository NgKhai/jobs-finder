# Lộ trình phát triển Jobs Finder

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
Xây theo từng luồng sử dụng hoàn chỉnh. Mỗi mốc có PR, dữ liệu kiểm thử và cách quay lui. Tên nhánh dưới đây là gợi ý. Phần đã có tại mốc ban đầu là worker Windows đọc Facebook và phân tích qua Codex CLI.

Đã có [Foundation](foundation.md), [Discover local](discover.md), [Google OAuth và quy trình phát hành](cloud-setup.md). M4 bổ sung [dashboard cá nhân](workspace.md) và [nhập D1 một lần](import-d1.md). M5 bổ sung [agent Windows và quét tăng dần](desktop-agent.md). M6 bổ sung [kết nối cloud và đồng bộ D1](cloud-agent.md). M6 đã đồng bộ 670 bài trên production. M7 bổ sung [hồ sơ và đơn ứng tuyển](resumes-applications.md). M8 bổ sung [trang giới thiệu, demo, bộ cài và quy trình phát hành](release.md). Chỉ công bố V1.0 sau khi kiểm tra bản cài và duyệt release.

## V1.0 · Tìm việc và theo dõi cơ bản

| Mốc | Thay đổi | Điều kiện hoàn tất |
|---|---|---|
| 1. Foundation | pnpm + Turborepo, TypeScript strict, contracts, web, Hono, D1 local, fixture, CI | Clone sạch chạy được build, lint, typecheck và test. Worker cũ vẫn dùng được. |
| 2. Discover end-to-end | Migration dry-run, query jobs, chi tiết, nguồn gốc, giao diện split view | Fixture hoạt động toàn luồng. Đối chiếu 401 bài riêng trên máy, chạy lại không tạo dữ liệu trùng hoặc gọi AI. |
| 3. Truy cập và triển khai đầu tiên | Google allowlist, phân quyền, staging, production, demo tách biệt | Đọc được Discover sau đăng nhập. Tài khoản ngoài danh sách bị chặn. Demo không đọc, ghi hay điều khiển tài nguyên thật. Chỉ nhập dữ liệu thật sau khi kiểm tra quyền. |
| 4. Nghiệp vụ tìm việc | Table, Cards, bộ lọc, lưu, ẩn, ghi chú, dán JD, Needs More Info, Overview, preferences, feedback, EN/VI và themes | Thao tác trên từng job không ảnh hưởng job cùng bài. Tải lại vẫn giữ trạng thái. Mobile dùng được. |
| 5. Agent và thu thập | Port JS sang TS, Tauri và sidecar, SQLite, Edge, Codex, incremental scan | Mở app không quét. Một click chạy đúng một lượt. Feed lặp không gọi AI dư. Stop, Quit, khôi phục và thông báo Windows hoạt động. |
| 6. Kết nối cloud | Pairing, primary, outbox, sync, lệnh từ web, sources, devices, activity, quota, phân tích sâu | Thử offline, reconnect, gửi lại, revoke, đổi CV, hết phiên và quota. Pending có thể hủy. |
| 7. Hồ sơ và đơn | CV Manager cơ bản, PDF riêng tư trên D1 BLOB, manual Apply, ghi chú và trạng thái đơn | Tải đúng PDF theo quyền. Ghi nhận job, ngày và phiên bản đã dùng. Không gửi hồ sơ tự động. |
| 8. Phát hành | Landing page dùng hình ảnh demo, interactive demo có Reset, installer Windows x64 và release notes | Cài thử trên Windows sạch, kiểm tra backup/restore, ngân sách, CI và đường rollback. |

Làm thử đóng gói sidecar và đăng nhập OAuth sớm ở mốc 1 để phát hiện trở ngại. Không để các thử nghiệm trì hoãn việc xây dựng Discover với fixture. Mốc 2 dùng dữ liệu thật chỉ ở local, không public các route private trước mốc 3.

## V1.1 · Quản lý ứng tuyển

- Kanban, công ty, lịch phỏng vấn, follow-up, lịch sử trao đổi và thống kê phản hồi. Bổ sung nhập JD từ URL, PDF và screenshot theo khả năng xử lý an toàn.
- Mở rộng quản lý CV, xử lý thiếu JD, gợi ý trùng và so sánh phiên bản. Tối ưu chi phí theo số liệu từ V1.0.

## Sau 1.0 · Thu thập đa nguồn

- M9 và M10 đã có [agent đa nguồn, SQLite và giao thức đồng bộ website](job-boards.md). Kiểm tra staging và phát hành bộ cài mới trước khi dùng với production.
- M11 đã có [Job Alert qua Gmail](email-alerts.md) trên Windows. Cần kiểm chứng mẫu thư thực nhận từng nguồn trước khi bật matching và đồng bộ rộng rãi.
- M12 đã triển khai [duyệt tin trùng và bộ lọc](duplicate-review.md). Cần đối chiếu staging và mẫu từng nguồn trước production theo [tiêu chí nghiệm thu](job-board-survey.md).

## V2.0 · Trợ lý ứng tuyển

- CV Builder, LaTeX, biên dịch PDF, diff, thư ứng tuyển và xác minh dữ kiện. Assisted mặc định khi gửi thật được triển khai. Automatic theo từng nguồn, có quyền rõ ràng và lịch sử.
- Tích hợp thêm LinkedIn, JobsGO và Threads sau khi kiểm tra phương thức truy cập được phép. Không hứa hỗ trợ mọi nguồn ngay từ V1.
- Xem xét nguồn chung cho nhiều tài khoản, cập nhật installer tự động và thông báo email sau khi có domain. Không gộp quyền Google login với quyền gửi email.

## Các điểm phải xác minh bằng thử nghiệm

Ngưỡng quét sâu, TTL lệnh, thời hạn quyền offline, kích thước lô, giới hạn upload, ngưỡng completeness và quota cần số liệu thực. Trước mỗi release, kiểm tra lại mức sử dụng dịch vụ và bảo đảm tài liệu phản ánh phiên bản đã triển khai thay vì chỉ ghi kế hoạch.
