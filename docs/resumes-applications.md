# Milestone 7 · Hồ sơ và ứng tuyển thủ công

[Dashboard](workspace.md) · [Agent và matching](cloud-agent.md) · [Quy trình phát hành](cloud-setup.md)

## Từ hồ sơ đến đơn đầu tiên

1. Vào **Resumes** tại `/app/resumes`, chọn **New resume**. Đặt tên riêng như Backend Java. Nếu đã ghép máy, biểu mẫu điền trước nội dung matching của agent. Kiểm tra lại kinh nghiệm, học vấn và thông tin cá nhân. Mỗi kỹ năng, mục tiêu và tiêu chí loại trừ nằm trên một dòng.
2. **Save version** tạo v1. **Attach PDF** gắn một PDF tối đa 1.500.000 byte. Mở **Preview PDF** để xem bằng trình duyệt hoặc **Download** để tải. File PDF và hồ sơ cấu trúc độc lập. Ứng dụng không đọc PDF để điền thông tin.
3. **New version** sao chép nội dung của bản đang xem sang bản mới. File cũ vẫn thuộc bản cũ. Bản CV đầu tiên là mặc định cho Apply. Dùng **Set as default** để đổi. Dùng liên kết **Applications** trên phiên bản để xem các đơn dùng bản đó, kể cả nháp.
4. Muốn thay dữ liệu so khớp, chọn **Use for matching** và xác nhận. Chỉ có khi agent đã khởi tạo hồ sơ. Hệ thống chuyển số năm, kỹ năng, mục tiêu, tiêu chí loại trừ và phần mô tả gồm giới thiệu, kinh nghiệm, dự án, học vấn, ngôn ngữ. Phần mô tả gộp tối đa 4.000 ký tự. Tên, ô liên hệ và PDF không đi theo. Kiểm tra dữ liệu cá nhân trong phần văn bản tự nhập. Lệnh này cập nhật hồ sơ M6 và tăng phiên bản cấu hình. Lần xử lý tiếp theo có thể cần thêm quota Codex. Chọn CV mặc định cho đơn không gây thay đổi này.
5. Trong Discover hoặc Saved, chọn **Apply** hoặc nhấn **A** trên vị trí đang xem. Với JD nhập tay, mở chi tiết ở **Added jobs** rồi chọn **Apply**. Nếu đã có đơn, xem lại trước khi xác nhận tạo thêm.
6. Chọn phiên bản, công ty, kênh gửi và người nhận. Lưu **Draft** nếu chưa gửi. Nút mở nguồn chỉ mở liên kết. Tự gửi trên trang tuyển dụng hoặc qua email. Chọn trạng thái, nhập ngày và tích xác nhận đã gửi. Có thể nhập đơn cũ thiếu CV. Khi đã gửi, phiên bản đã chọn được khóa, kể cả lựa chọn không có CV. Không gắn bổ sung PDF sau khi đã dùng phiên bản đó để gửi đơn.
7. Mở **Applications** tại `/app/applications` để lọc theo trạng thái hoặc phiên bản, xem và cập nhật ghi chú, xem lịch sử. Mỗi trang tối đa 30 đơn. Chuyển trực tiếp tới bước phù hợp, không cần đi qua mọi bước. Sau khi gửi không quay về nháp.

Trạng thái hỗ trợ gồm Draft, Applied, Screening, Technical Test, Interview, Offer, Accepted, Rejected, Withdrawn và No Response. Không tự ghi nhận Accepted. M7 không gửi email, không nộp đơn thay người dùng, không tự sửa CV.

## Dữ liệu và quyền truy cập

Migration [0006_applications.sql](../packages/database/migrations/0006_applications.sql) chỉ bổ sung bảng, index và trigger. PDF riêng tư ở D1 BLOB. Không cần R2, API key mới hoặc thay đổi quyền agent. [Cloudflare giới hạn](https://developers.cloudflare.com/d1/platform/limits/) mỗi BLOB hoặc hàng ở 2.000.000 byte. Giới hạn ứng dụng thấp hơn để chừa chỗ cho metadata. Theo dõi tổng dung lượng D1 khi lưu nhiều phiên bản.

- cv_profiles lưu tên theo tài khoản. cv_versions lưu snapshot và số phiên bản. cv_selected đánh dấu lựa chọn mặc định. cv_files lưu PDF và SHA-256 một lần cho mỗi phiên bản. Danh sách CV chỉ trả thông tin file.
- applications lưu ID job, tên vị trí tại lúc tạo, công ty, phiên bản CV, ngày, phương thức, người nhận, trạng thái và ghi chú. Nguồn là job trong snapshot hiện hành hoặc JD thuộc tài khoản. application_events ghi nối tiếp ngay trong thao tác ghi đơn.
- Dùng phiên web và kiểm tra chủ sở hữu. Không công khai URL file. PDF có no-store và nosniff. Kiểm tra kích thước, kiểu, phần đầu, vị trí xref và cuối PDF. Đây là kiểm tra cấu trúc cơ bản, không quét mã độc. Chỉ tải tài liệu đáng tin cậy. Không ghi CV thật vào repo, demo, log hoặc CI.
- Bản ghi xung đột trả 409. Tải lại trước khi tiếp tục nếu có thay đổi từ tab khác. Không ghi đè bản cũ để sửa PDF sai. Tạo phiên bản mới.

## API dưới /api/v1

Các thao tác ghi dùng Origin cùng ứng dụng và X-Jobs-CSRF với giá trị workspace. Dùng JSON trừ upload PDF dạng nhị phân trực tiếp.

| Route | Tác dụng |
|---|---|
| GET, POST /profiles | Danh sách phiên bản và thông tin agent, tạo hồ sơ cùng v1 |
| POST /profiles/:id/versions | Thêm snapshot với previous bằng số phiên bản mới nhất |
| POST /cv-versions/:id/select | Đặt mặc định cho Apply |
| POST /cv-versions/:id/matching | Cập nhật hồ sơ matching theo version cấu hình agent |
| POST, GET /cv-versions/:id/file | Ghi application/pdf, xem hoặc thêm ?download=1 để tải |
| GET /applications/job/:id | Tiêu đề và nguồn để ứng tuyển |
| GET, POST /applications | Lọc theo jobId, cvVersion, status, page hoặc tạo đơn. Chỉ cho phép trùng khi allowDuplicate được xác nhận |
| PATCH /applications/:id | Lưu thông tin kèm revision hiện hành |
| GET /applications/:id/events | Xem lịch sử từ mới đến cũ |

## Kiểm thử và phát hành

Chạy `pnpm db:migrate`, `pnpm db:seed`, `pnpm test` và `pnpm test:e2e`. Fixture dùng PDF trắng tạo trong bộ nhớ. Kiểm tra quyền chéo, upload sai định dạng, giới hạn dung lượng, phiên bản cũ, xung đột và luồng Apply trên Edge.

Lệnh tùy chọn sau dành cho máy có bộ dữ liệu 670 bài của M6. Đặt đường dẫn PDF trong biến môi trường cục bộ. Test chỉ đọc kho gốc, tạo bản sao trong bộ nhớ và dùng D1 tạm với remote bindings tắt. Kiểm tra checksum, nội dung tải về, tạo đơn thử trên một job thật, chuyển trạng thái và đối chiếu lịch sử. Không gọi nhà tuyển dụng, không phát lệnh AI và không ghi production.

```powershell
try {
  $env:JOBS_VERIFY_ARCHIVE = '670'
  $env:JOBS_VERIFY_PDF = 'D:\CV\your-resume.pdf'
  pnpm --filter @jobs/api exec vitest run scripts/cloud.test.ts --reporter=verbose
} finally {
  Remove-Item Env:JOBS_VERIFY_ARCHIVE, Env:JOBS_VERIFY_PDF -ErrorAction SilentlyContinue
}
```

Phát hành theo runbook sau khi duyệt SHA. Kiểm tra staging với PDF mẫu và hai tài khoản riêng nếu có. Trên production kiểm tra chủ sở hữu, tải PDF và mở lại nháp. Rollback bằng phiên bản Worker trước, giữ nguyên các bảng mới để bảo toàn hồ sơ, đơn và file.
