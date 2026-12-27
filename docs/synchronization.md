# Đồng bộ, ghép thiết bị và xử lý gián đoạn

Xem [hướng dẫn M6](cloud-agent.md) để tra cứu hành vi đã triển khai, giới hạn, API và kiểm thử. Chương này bao gồm cả kế hoạch dài hạn.

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
## Nguồn dữ liệu chính

| Dữ liệu | Nơi quyết định | Bản sao |
|---|---|---|
| Phiên Edge, xác thực Codex, bài thô, cache AI, checkpoint, log chi tiết | Laptop | Không đồng bộ bí mật. Chỉ gửi kết quả đủ điều kiện và số liệu tổng hợp. |
| Job đã đồng bộ và nguồn liên quan | Cloud | Local giữ ID mapping và việc đang chờ gửi |
| CV, file, preferences, cấu hình nguồn | Cloud | Agent cache phiên bản gần nhất được cấp quyền |
| Saved, hidden, read, đơn ứng tuyển, review feedback | Cloud | Browser tải theo tài khoản |
| Commands, primary device và quyền truy cập | Cloud | Agent giữ lệnh đã nhận, hạn và kết quả |

## Kết nối

```mermaid
sequenceDiagram
  participant U as Dashboard
  participant C as Hono và D1
  participant A as Agent
  A->>C: Yêu cầu ghép thiết bị
  C-->>A: Mã ngắn hạn và bí mật tra cứu
  U->>C: Xác nhận mã và tên thiết bị
  A->>C: Đổi bí mật một lần
  C-->>A: Credential gắn với thiết bị
  U->>C: Yêu cầu quét một nguồn
  A->>C: Poll qua HTTPS
  C-->>A: Lệnh, generation và lease
  A->>A: Thực hiện và ghi SQLite
  A->>C: Gửi lô sự kiện có ID
  C-->>A: Xác nhận từng sự kiện
  A->>C: Kết thúc lệnh và báo số liệu
```

Agent chủ động poll khoảng 30 giây khi đang mở và có mạng. Khoảng 2.880 lần/ngày nếu mở liên tục, chưa gồm các request khác. Gộp heartbeat, nhận lệnh và kiểm tra version cấu hình trong một lần. Khi lỗi mạng, tăng thời gian chờ có jitter. Không mở port inbound. Không kích hoạt collector theo nhịp poll.

## Quyền chạy và lệnh

- Một primary, các thiết bị còn lại standby. Server cấp generation tăng dần khi chuyển primary. Khi online kiểm tra quyền trước mỗi lượt. Standby không tự nhận việc.
- Lệnh cho phép gồm `SCAN_ALL`, `SCAN_SOURCE`, `ANALYZE_PENDING`, `REANALYZE_JOB`, `MATCH_CV`, `PAUSE_WORKER`, `RESUME_WORKER` và `CHECK_SESSION`. Không cho phép thực thi mã tùy ý, mở URL bất kỳ hoặc gửi đơn qua lệnh chung.
- Trạng thái queued → leased → running → succeeded, failed hoặc cancelled. Lệnh hết hạn trước khi nhận là expired. Trả kết quả cũ khi nhận lại commandId đã xong. Gộp yêu cầu quét cùng phạm vi đang chạy. Resume không tạo yêu cầu quét mới.
- Dashboard cho xem và hủy lệnh đang đợi. Scan từ xa có TTL ngắn, yêu cầu AI có thể chờ lâu hơn nhưng kiểm tra lại CV và JD revision trước khi chạy. Khi stale, yêu cầu xác nhận lại. Hạn cụ thể cần thử nghiệm.
- Khi mất cloud nhưng vẫn có Internet, primary đã xác nhận tiếp tục xử lý local với cấu hình cache. Thiết bị chưa ghép không nhận dữ liệu cá nhân. Khi offline hoàn toàn, chỉ giữ hàng chờ. Không thể bảo đảm độc quyền tuyệt đối khi thiết bị cũ bị cô lập. Chặn promote thông thường đến khi primary cũ xác nhận dừng hoặc quyền offline đã hết hạn. Khi thu hồi khẩn cấp, từ chối mọi ghi với generation cũ và yêu cầu đối soát.

## Giao nhận ít nhất một lần

1. Trong cùng transaction SQLite ghi kết quả và outbox gồm eventId, deviceId, generation, loại, revision và payload tối thiểu.
2. Agent gửi lô có giới hạn kích thước. API kiểm tra schema, quyền và khóa sự kiện. Ghi dữ liệu và receipt một cách nguyên tử. Trả cùng kết quả nếu cùng ID và hash, trả xung đột nếu cùng ID khác payload.
3. Chỉ đánh dấu synced với mục đã được xác nhận. Lỗi mạng sau commit thì gửi lại cùng eventId. Không tạo job hay thông báo thứ hai.
4. Agent tải thay đổi cloud theo cursor. Chỉ tiến cursor sau commit. Nếu cursor hết hạn, tải snapshot được cấp quyền và giữ nguyên outbox chưa gửi.
5. Cấu hình cloud thắng khi khác version. Dữ liệu AI theo phiên bản cũ không thay thế kết quả mới. Xung đột thay đổi do người dùng cần hiển thị để xử lý, không ghi đè theo đồng hồ thiết bị.

Kiểm thử mất kết nối giữa ghi và ACK, gửi lại lô, hủy trong lúc xử lý, revoke thiết bị, đổi primary và xóa dữ liệu khi agent offline.
