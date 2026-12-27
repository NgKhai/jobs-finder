# Milestone 6 · Kết nối Windows với dashboard

[Roadmap](roadmap.md) · [Desktop](desktop-agent.md) · [Phát hành](cloud-setup.md) · [Thiết kế đồng bộ](synchronization.md)

## Dùng trên máy cá nhân

1. Hoàn thành [cài đặt M5](desktop-agent.md). Mỗi thư mục làm việc dành cho **một tài khoản**. Không dùng chung data, bản sao SQLite hoặc profile Edge với người khác.
2. Sau khi deploy API và web M6, build lại bằng `pnpm build:desktop`. Mở **Settings → Get pairing code**. Mã 8 ký tự có hiệu lực 5 phút. Mở **Devices** trên dashboard đã đăng nhập, nhập mã của chính laptop này.
3. Trên laptop, kiểm tra đúng tài khoản rồi chọn **Confirm and sync**. Lần đầu máy chính khởi tạo nhóm và hồ sơ từ `groups.json`, `data/profile.json`. Khi đã có cấu hình cloud, agent dùng cấu hình đó. **Sync now** đối chiếu lại SQLite, không mở feed Facebook.
4. Kiểm tra **Sources**, **Devices** và **Preferences** trước khi quét. Thêm nhóm bằng URL dạng `https://www.facebook.com/groups/example/`. Có thể đổi tên, tắt hoặc bỏ nguồn mà vẫn giữ job đã có. Thay đổi nội dung CV hoặc tiêu chí có thể làm mất hiệu lực cache và phát sinh nhiều lượt gọi Codex khi xử lý tiếp. Chỉ đổi thứ tự ưu tiên không đổi khóa cache.
5. Bấm **Find Jobs** trên máy hoặc gửi lệnh từ dashboard. Mở ứng dụng, heartbeat và reconnect đều không tự tạo lượt quét. Giữ agent mở hoặc thu xuống tray. Xem **Activity** để hủy yêu cầu đang chờ, kiểm tra tiến độ và mở Discover theo lượt. Lượt cũ trước M6 có thể thiếu liên kết tới job và số liệu từng nhóm.
6. Mở chi tiết job hoặc JD nhập tay để yêu cầu phân tích. Kết quả gồm điểm, bằng chứng, khoảng thiếu, câu hỏi và đề xuất. Khi CV hoặc JD thay đổi, yêu cầu lại để có phân tích mới. Phân tích sâu lưu riêng với điểm xếp hạng ban đầu. Xem **AI Usage** và **Notifications** để kiểm tra chi phí theo token, hạn mức tài khoản và cảnh báo.

## Quyền và xử lý lỗi

- Agent dùng HTTPS tới địa chỉ production cố định, không mở cổng nhận lệnh. API thiết bị từ chối cookie và Origin của trình duyệt. Staging không nhận dữ liệu thật từ agent. Máy giữ token trong `data/device.dpapi` được bảo vệ bởi Windows DPAPI CurrentUser. D1 giữ hash. Không chia sẻ thư mục data, mã ghép hay bản sao lưu.
- Máy đầu tiên là primary. Standby không nhận lệnh hoặc cấu hình. Poll khoảng 30 giây, lùi dần khi lỗi mạng. Hạn quyền 120 giây. Khi hết hạn, agent dừng lượt và phải kết nối lại. Muốn đổi máy, Quit máy cũ, chờ hết hạn rồi promote. Khi mất máy, **Revoke** ngay trong Devices. Disconnect trên laptop chỉ gỡ thông tin đăng nhập tại máy. Thu hồi không xóa dữ liệu đã sao chép.
- Scan, kiểm tra phiên, pause và resume chờ tối đa 5 phút. Yêu cầu AI thủ công chờ 24 giờ. Máy nhận lệnh bằng lease, gia hạn qua poll. Lệnh bị gián đoạn đã ghi trong SQLite được báo lỗi khi nhận lại để tránh tự chạy quét lần hai. Nếu phiên Facebook hết hạn, đăng nhập lại trong ứng dụng rồi gửi yêu cầu mới.
- Ngưỡng mặc định là 95% của một trong hai cửa sổ quota. Khi agent báo đạt ngưỡng, yêu cầu AI tiếp tục chờ đến khi có thể xử lý hoặc hết hạn. Kiểm tra quota khi rảnh, khoảng 5 phút một lần. Đây là số liệu toàn tài khoản, có độ trễ và không bảo đảm giới hạn chi phí cứng. Nếu chưa đọc được quota, thao tác thủ công vẫn có thể dùng Codex.
- Chỉ tự xếp phân tích sâu cho nội dung mới có lượt quét, vừa thấy trong giờ qua, có vị trí strong đủ thông tin và quota dưới ngưỡng được ghi nhận trong 10 phút. Tối đa 3 yêu cầu mỗi lượt, hết hạn sau 1 giờ. Không tự ứng tuyển.
- Khi Sync pending, kiểm tra kết nối, quyền primary, nguồn và phiên bản hồ sơ rồi thử Sync now. Giữ SQLite để gửi lại. Nội dung hết hiệu lực theo hồ sơ phải được phân tích lại. Không xóa hàng chờ để xử lý lỗi.

## Dữ liệu và API

D1 migration `0005_cloud.sql` tạo bảng quản lý thiết bị, cấu hình, lệnh, receipt, lịch sử, phân tích và thông báo. Lần ghép đầu tạo bản làm việc riêng từ snapshot M4, giữ ID job để dùng lại trạng thái cá nhân. Bản nhập M4 gốc vẫn còn. Sau ghép, dashboard đọc bản làm việc, không dùng công cụ import M4 để đồng bộ định kỳ.

SQLite migration `0004_sync.sql` bổ sung sync_outbox, sync_cursors, processed_commands, run_posts và run_sources. Lúc kết thúc lượt, summary và outbox ghi trong cùng transaction. Có thể dựng lại hàng chờ từ kết quả local sau lỗi. Cursor lưu phiên bản cấu hình cùng bản đầy đủ. Chỉ gửi nội dung tuyển dụng hợp lệ theo hồ sơ và nguồn đang bật, URL gốc, kết quả, số liệu lượt và AI. Nội dung JD có thể chứa thông tin liên hệ. Cookie Facebook, đăng nhập Codex, toàn bộ kho bài thô và log chi tiết ở lại máy.

Các route dưới `/api/v1` dùng phiên web và kiểm tra CSRF cho thao tác ghi. Các route dưới `/api/v1/agent` dùng bearer riêng sau ghép.

| Nhóm | Route |
|---|---|
| Ghép | POST agent/pairings, devices/pair, agent/pairings/exchange |
| Máy và cấu hình | GET devices, POST devices/:id/promote hoặc revoke, GET/PUT agent-settings, GET/POST sources, PATCH/DELETE sources/:id |
| Điều khiển | GET/POST commands, POST commands/:id/cancel, POST agent/poll, agent/commands/:id/result |
| Đồng bộ | POST agent/bootstrap, GET agent/config, POST agent/events |
| Tra cứu | GET runs, runs/:id, analysis/:id, usage, notifications, POST notifications/read |

Lô tối đa 4 sự kiện, giới hạn request 512.000 byte. Mỗi sự kiện và receipt được ghi nguyên tử. Khi mất ACK, agent gửi lại cùng ID. Chỉ accepted và duplicate được xác nhận. D1 từ chối generation hoặc version cũ. Không nhập dữ liệu riêng vào fixture dùng chung.

## Kiểm thử và phát hành

Cài dependency bằng `pnpm install --frozen-lockfile`. Chạy lần lượt `pnpm db:migrate`, `pnpm db:seed`, `pnpm test`, `pnpm test:e2e`. CI chạy fixture. Lệnh riêng bên dưới cần bộ dữ liệu M4 và SQLite M5 đúng mốc 670 bài trên máy cá nhân.

```powershell
try {
  $env:JOBS_VERIFY_ARCHIVE = '670'
  pnpm --filter @jobs/api exec vitest run scripts/cloud.test.ts
} finally {
  Remove-Item Env:JOBS_VERIFY_ARCHIVE
}
```

Test mở SQLite gốc chỉ đọc, sao chép vào bộ nhớ và chạy qua Hono với Wrangler D1 tạm, tắt remote bindings. Không gọi Facebook, model hoặc D1 production. Test cố ý làm mất ACK, gửi lại, xác nhận lần đối chiếu tiếp gửi 0 sự kiện và kiểm tra saved, hidden, read, notes. Mốc kiểm thử cố định sẽ cần cập nhật khi kho thay đổi.

| Dữ liệu | Tổng bài | URL tuyển dụng | Nội dung tuyển dụng duy nhất | Vị trí |
|---|---:|---:|---:|---:|
| M4 | 401 | 358 | 298 | 472 |
| Sau đồng bộ M5 | 670 | 600 | 491 | 750 |

Phát hành theo [runbook](cloud-setup.md) với SHA đã duyệt. Kiểm tra backup trước migration. Sau deploy, ghép máy, kiểm tra số liệu, gửi lại và so sánh trạng thái cá nhân trước khi quét mới. Nếu cần rollback, Quit agent, giữ SQLite và D1, quay lại Worker trước theo runbook. Bản cũ có thể chỉ thấy snapshot M4. Không xóa migration hoặc ghi đè dữ liệu mới.
