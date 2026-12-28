# Hợp đồng HTTP dự kiến

Xem [API M7 đã triển khai](resumes-applications.md#api-dưới-apiv1) cho hồ sơ, PDF, ứng tuyển và lịch sử. Riêng upload dùng application/pdf cùng header CSRF.

Xem [hướng dẫn M6](cloud-agent.md) để tra cứu hành vi đã triển khai, giới hạn, API và kiểm thử. Chương này bao gồm cả kế hoạch dài hạn.

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
Đã có [health và danh sách demo](foundation.md) cùng [danh sách và chi tiết Discover local](discover.md). Các endpoint và tham số mở rộng bên dưới là hợp đồng dự kiến.

REST cùng origin, tiền tố `/api/v1`. JSON UTF-8, thời gian UTC, ID dạng chuỗi. Tạo Zod schema và type tại `packages/contracts`. Trong các bảng, đường dẫn bỏ tiền tố. Browser dùng session, agent dùng credential gắn với thiết bị. Server tự suy ra chủ sở hữu từ danh tính đã xác thực.

## Các route M3

Trên cloud, `GET /api/v1/auth/google` bắt đầu đăng nhập. Callback Google trả trình duyệt về Discover hoặc `/login?error=denied`. `GET /api/v1/me` trả `mode` và trên cloud có `user.id`, `user.email`. Chưa đăng nhập nhận 401. `POST /api/v1/auth/logout` yêu cầu đúng Origin, cookie và header `X-Jobs-CSRF: logout`. Thành công trả 204. Không nhận user ID từ query. Xem [runbook](cloud-setup.md).

## Các route M4 đã triển khai

Xem [contracts](../packages/contracts/src/discover.ts) và [workspace](workspace.md). API dùng cùng origin với web. Các lệnh ghi bên dưới yêu cầu JSON, Origin hợp lệ và header `X-Jobs-CSRF: workspace`. Server suy ra actor từ session, chỉ cho sửa job thuộc snapshot hiện hành. Mã 400 cho đầu vào sai, 401 cho thiếu phiên, 403 khi CSRF sai, 404 cho vị trí ngoài phạm vi, 409 khi revision cũ.

- GET /jobs nhận view recommended, all, needs-info, saved hoặc hidden. Các bộ lọc gồm q, fit, priority, mode, level, salary, minSalary, skill, experience, location, source, completeness, minScore, since, saved, read. Sort nhận priority, score hoặc newest. Phân trang bằng limit và cursor.
- GET /jobs/:id trả thêm notes, revision, jdRevision và supplement. PATCH /jobs/:id/state yêu cầu revision và ít nhất một trường read, saved, hidden, notes. POST /jobs/:id/feedback nhận reason và comment. POST /jobs/:id/revisions nhận body và revision tương ứng với jdRevision.
- POST /jobs/import nhận body, url HTTPS hoặc null và notes. Trùng nội dung trong cùng tài khoản trả 200 với duplicate, tạo mới trả 201. GET /imports trả các JD dán thủ công.
- GET /overview nhận days bằng all, 7, 30 hoặc 90. GET và PUT /preferences đọc và tạo phiên bản. GET và PATCH /settings đọc và thay thế thiết lập. Gửi lại cấu trúc đã đọc cùng revision khi ghi.

## API cho dashboard và các mốc tiếp theo

| Method và đường dẫn | Kết quả hoặc tác dụng |
|---|---|
| GET /auth/google, GET /auth/google/callback | Bắt đầu và hoàn tất đăng nhập theo allowlist |
| GET /me, POST /auth/logout | Đọc tài khoản hoặc hủy phiên |
| GET /overview | Thống kê theo thời gian, phân biệt bài, vị trí, đơn và thời điểm dữ liệu |
| GET /jobs, GET /jobs/:id | Trang kết quả hoặc JD, match hiện hành và các nguồn hợp lệ |
| POST /jobs/import | Nhận text V1, trả ID yêu cầu chờ khử trùng và phân tích |
| PATCH /jobs/:id/state, POST /jobs/:id/feedback | Sửa read/saved/hidden/notes hoặc thêm phản hồi |
| POST /jobs/:id/analysis | Yêu cầu matching lại hay phân tích sâu. Trả 202 và commandId. |
| GET, POST /applications | Lọc hoặc tạo đơn thủ công, cảnh báo khi cùng job đã có đơn |
| PATCH /applications/:id, GET /applications/:id/events | Cập nhật có version và xem lịch sử |
| GET, PUT /preferences | Lấy hoặc tạo phiên bản mới |
| GET, POST /profiles, POST /profiles/:id/versions | Quản lý hồ sơ và tạo bản bất biến |
| POST /cv-versions/:id/file, GET /cv-versions/:id/file | Ghi PDF một lần hoặc tải qua API có kiểm tra quyền |
| GET, POST /sources, PATCH, DELETE /sources/:id | Quản lý nguồn, dừng lấy tin khi bỏ nguồn, giữ bằng chứng của đơn cũ |
| GET /devices, POST /devices/pair, POST /devices/:id/revoke | Danh sách, xác nhận ghép, thu hồi |
| POST /devices/:id/promote | Đổi primary và tăng generation theo điều kiện an toàn |
| GET, POST /commands, POST /commands/:id/cancel | Theo dõi, yêu cầu, hủy công việc |
| GET /runs, GET /runs/:id, GET /usage | Tiến trình, lỗi rút gọn, token và quota |
| GET /notifications, PATCH /notifications/:id | Đọc và đánh dấu thông báo |

### Ví dụ truy vấn

`GET /api/v1/jobs?view=recommended&region=hcm&skill=nodejs&limit=20`

```json
{
  "items": [{
    "id": "job_demo_01",
    "title": "Junior Backend Developer",
    "company": "Example Studio",
    "locations": ["HCM"],
    "salaryMin": null,
    "match": {"score": 86, "fit": "strong", "priority": "junior_backend"},
    "state": {"read": false, "saved": false, "hidden": false},
    "sourceCount": 2
  }],
  "nextCursor": null
}
```

Hỗ trợ q, view, family, skill, region, mode, seniority, experience, salary, source, minScore, completeness, runId, sort và khoảng thời gian. Phân biệt thời điểm đăng với thời điểm phát hiện. Cursor chứa khóa sắp xếp ổn định và ID cuối. Mặc định 20, tối đa 100. Không đưa raw post và CV vào danh sách.

## API cho agent

| Method và đường dẫn | Hợp đồng |
|---|---|
| POST /agent/pairings | Tạo mã hiển thị ngắn hạn và bí mật tra cứu dành cho thiết bị |
| POST /agent/pairings/exchange | Kiểm tra phê duyệt bằng bí mật, nhận credential một lần |
| POST /agent/poll | Gửi trạng thái, generation, cursor. Nhận phiên bản cấu hình, quyền làm việc và lệnh được cấp. |
| GET /agent/config | Lấy phạm vi nguồn, hồ sơ và preferences được phép khi version thay đổi |
| POST /agent/events | Gửi lô sự kiện có ID riêng, nhận trạng thái từng mục |
| POST /agent/commands/:id/result | Báo running, succeeded, failed hoặc cancelled bằng lease hợp lệ |

### Ví dụ yêu cầu từ website

```http
POST /api/v1/commands HTTP/1.1
Content-Type: application/json
Idempotency-Key: find-demo-001

{"type":"SCAN_SOURCE","sourceId":"source_demo_01"}
```

Server xác minh quyền sở hữu, nguồn đang bật, primary và hạn lệnh. Trả `202 Accepted` kèm ID và hạn. Request lặp cùng key và payload nhận lại kết quả đã tạo. Cùng key khác payload trả 409.

## Lỗi và tương thích

- Dạng lỗi `{"error":{"code":"STALE_REVISION","message":"Reload preferences","requestId":"req_demo"}}`. Giao diện dịch theo code.
- 400/422 dữ liệu không hợp lệ, 401 chưa xác thực, 403 thiếu quyền, 404 tài nguyên không hiển thị, 409 xung đột, 413 quá lớn, 429 giới hạn, 503 tạm gián đoạn.
- Dùng revision khi sửa preferences, trạng thái và hồ sơ. Giao diện tải lại khi có xung đột. Retry có backoff cho lỗi tạm thời và thao tác an toàn, tôn trọng Retry-After.
- Tách phiên bản giao thức với phiên bản app. Agent cũ không hiểu lệnh mới phải báo unsupported. Không trả credential, cookie, prompt riêng hoặc stack trace trong lỗi.
