# Jobs Finder · Tài liệu sản phẩm và kỹ thuật

**TopCV** · [Xử lý 403 và chuyển sang Gmail](email-alerts.md#topcv) · [Thời gian chờ và khôi phục](job-boards.md#topcv)

**M12** · [Duyệt tin trùng, bộ lọc và thống kê nguồn](duplicate-review.md)

**M11** · [Kết nối Gmail, đọc Job Alert và kiểm tra JD](email-alerts.md)

**M9 và M10** · [Quét website và đồng bộ](job-boards.md) · [Khảo sát các nguồn](job-board-survey.md)

**M8** · [Bộ cài Windows, demo và khôi phục](release.md) · [Ghi chú 1.0.0](release-notes.md). Dùng hướng dẫn này cho bản cài, kể cả khi chuyển từ kho chạy bằng mã nguồn.

**Milestone 1** — [Cài đặt và kiểm thử Foundation](foundation.md). Monorepo đã có demo React, Hono, D1 local, SQLite và thử nghiệm Tauri. Các chương thiết kế sau đây vẫn mô tả đích đến.

**Mốc trước Foundation tại [eb76417](https://github.com/NgKhai/jobs-finder/commit/eb76417)** — Repository có worker JavaScript trên Windows, Edge, Codex CLI, cache và báo cáo JSON. Dùng [README gốc](../README.md), [vận hành](operations.md), [matching](matching.md) và [benchmark](benchmark.md) để chạy bản này.

**Đích phát triển** — Dashboard riêng tư trên cloud, agent Windows khởi động thủ công, tìm việc theo yêu cầu. Các chương dưới đây mô tả đích đến. Tên bảng, endpoint, trạng thái nội bộ và ngưỡng vận hành là đề xuất kỹ thuật để triển khai và kiểm thử. Chúng chưa phải giao diện đang hoạt động.

**Milestone 2** · [Discover trên máy cá nhân](discover.md) gồm nhập báo cáo, đối soát 401 bài, truy vấn và xem chi tiết từng vị trí. [Migration](migration.md) liệt kê đầu vào và chỉ số gốc.

**Milestone 3** · [Thiết lập đăng nhập và phát hành](cloud-setup.md) hướng dẫn cấu hình môi trường, đăng ký callback Google, duyệt SHA, kiểm tra phân quyền và rollback. Cần kiểm chứng trên tài khoản thật trước khi xác nhận phát hành.

**Milestone 4** · [Dashboard cá nhân](workspace.md) và [nhập dữ liệu một lần lên D1](import-d1.md). Các chức năng chờ agent và CV được ghi rõ trong roadmap.

**Milestone 5** · [Agent Windows](desktop-agent.md) chạy Tauri, Edge và Codex CLI theo yêu cầu, giữ tiến độ trong SQLite local.

**Milestone 6** · [Kết nối cloud](cloud-agent.md) hướng dẫn ghép máy, nguồn, lệnh, đồng bộ D1, quota, phân tích sâu và kiểm thử 670 bài.

**Milestone 7** · [Quản lý CV và đơn ứng tuyển](resumes-applications.md) gồm PDF riêng tư, phiên bản, ứng tuyển thủ công và lịch sử.

## Đọc theo công việc

| Cần quyết định hoặc triển khai | Tài liệu |
|---|---|
| Ai dùng, dùng làm gì, phạm vi V1.0 | [Yêu cầu sản phẩm](product-requirements.md) |
| Phân chia trách nhiệm giữa máy và cloud | [Kiến trúc](architecture.md) |
| Công nghệ, package, cấu trúc repo | [Tech stack](tech-stack.md) |
| Quan hệ dữ liệu, khóa, index, thời hạn lưu | [Database](database-design.md) |
| Hợp đồng HTTP và ví dụ dữ liệu | [API](api-design.md) |
| Tauri, khởi động, quét tăng dần | [Desktop Agent](desktop-agent.md) |
| Lọc trùng, phân tích, chấm điểm, cache | [AI pipeline](ai-pipeline.md) |
| Ghép thiết bị, lệnh, mất kết nối, retry | [Đồng bộ](synchronization.md) |
| Ranh giới quyền, dữ liệu cá nhân, gửi hồ sơ | [Bảo mật](security.md) |
| Local, staging, production, CI/CD | [Deployment](deployment.md) |
| Màn hình, tương tác, đa ngôn ngữ | [Design system](design-system.md) |
| Nhập 401 bài và đối soát | [Migration](migration.md) |
| Thứ tự xây dựng và tiêu chí phát hành | [Roadmap](roadmap.md) |

## Các quyết định thay thế phương án ban đầu

- Giữ tên **Jobs Finder**. Mục tiêu chi phí phát sinh 0 đồng/tháng ngoài gói ChatGPT hiện có. Chấp nhận khai báo thẻ và độ trễ khi dịch vụ nghỉ. Không giả định free tier có SLA hay tự chặn phí.
- Hono, D1 và Cloudflare Workers Static Assets dùng chung origin. SQLite nằm trên laptop. Không cần VPS, PostgreSQL, Redis hay API AI tính phí riêng cho MVP.
- Tauri v2 với Node.js sidecar. Người dùng mở ứng dụng rồi bấm **Find Jobs**. Không quét theo giờ. Polling chỉ để đồng bộ, nhận lệnh đã yêu cầu và báo trạng thái.
- pnpm Workspaces **kèm Turborepo**. Ba môi trường local, staging, production. Nhánh tính năng, PR, kiểm tra CI và triển khai sau merge.
- Website và Windows là hai kênh thông báo V1. Email hoãn đến khi có domain. Gửi hồ sơ là nghiệp vụ riêng với quyền riêng.
- Bắt đầu bằng [một luồng hoàn chỉnh](roadmap.md) từ dữ liệu mẫu đến Discover Jobs. Chưa triển khai ứng dụng hay tạo tài nguyên cloud trong lần bổ sung tài liệu này.

## Biên bản sáu vòng quyết định

Các mã Q giúp đối chiếu với buổi thiết kế. Khi có thay đổi, cập nhật nội dung chuyên đề và dòng tương ứng trong bảng này.

| Vòng | Quyết định đã thống nhất |
|---|---|
| 1 · Q1–Q7 | Website truy cập 24/7, worker chạy khi laptop bật và agent hoạt động. Cá nhân trước rồi mở rộng người dùng. Không phát sinh phí, tài khoản Facebook riêng, Codex CLI với ChatGPT hiện có. Cân bằng sử dụng thật và portfolio. Tự quản lý worker, dùng dịch vụ cloud cho web và dữ liệu. |
| 2 · Q8–Q16 | Chấp nhận chờ khi dịch vụ nghỉ. Hono. Chỉ đồng bộ bài tuyển và dữ liệu nghiệp vụ. Lệnh từ xa theo danh sách cố định. Có nguồn chung và riêng, invite-only. Mở agent thủ công, có tray. Web responsive và demo public. |
| 3 · Q17–Q25 | D1, Workers + Static Assets, Google OAuth với email allowlist, Tauri + sidecar, SQLite hoạt động khi mất cloud, polling 30 giây. Hồ sơ cấu trúc và PDF trên cloud riêng tư. M7 chốt D1 BLOB thay R2. Chọn dashboard, Windows và email, sau đó hoãn email ở Q34. Chấp nhận nhập thẻ trong giới hạn ngân sách. |
| 4 · Q26–Q35 | Chia quyền sở hữu dữ liệu theo nhóm. Nhiều thiết bị, một primary, ghép bằng mã. Collector và analyzer độc lập, chỉ tìm khi được yêu cầu. Lượt đầu sau thời gian nghỉ dài có thể quét sâu. Lưu theo thời hạn, AI nhiều tầng và theo yêu cầu. Duyệt gợi ý từ feedback. Chờ domain cho email, xếp hàng AI khi agent offline. |
| 5 · Q36–Q45 | Mở app rồi bấm Find Jobs. Thông báo và thu về tray. Discover mặc định, ba bố cục, phong cách Vercel, EN và VI. Ba chế độ ứng tuyển theo nguồn. CV Builder và LaTeX. Tách Needs More Info. Hỗ trợ nhập thủ công từ text trước, mở rộng URL, PDF và ảnh sau. |
| 6 · Q46–Q55 | V1.0 có quản lý CV và đơn cơ bản. Triển khai từng luồng hoàn chỉnh, pnpm + Turborepo, TypeScript strict, local/staging/production, nhánh tính năng và PR qua CI. Installer Windows, demo tương tác lưu cục bộ, landing page sau dashboard. Giữ tên Jobs Finder. |
