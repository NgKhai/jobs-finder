# Desktop Agent trên Windows

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
## Hành vi người dùng

1. Mở ứng dụng thủ công. Nếu đã chạy, đưa cửa sổ hiện có lên trước. Không quét khi mở. Không tạo tác vụ khởi động Windows.
2. Lần đầu ghép thiết bị, chọn primary, kiểm tra Edge, đăng nhập Facebook bằng tài khoản riêng và kiểm tra Codex. Hiển thị rõ phần nào chưa sẵn sàng.
3. Bấm **Find Jobs** một lần để chạy. Một lệnh hợp lệ từ dashboard cũng có thể bắt đầu một lượt. Khi bận, trả về lượt đang chạy thay vì tạo lượt trùng.
4. Cửa sổ hiển thị nguồn hiện tại, số bài gặp, đã biết, trùng nội dung, mới, đang phân tích và đã đồng bộ. Có **Run in background** và **Stop**.
5. Khi xong, thông báo Windows kèm số liệu và nút mở Discover theo runId. Thu xuống tray và về Idle. Không tự mở website hay tự quét lần nữa.

Đóng cửa sổ thu xuống tray. Menu có Open, Find Jobs, Pause/Resume, Open Dashboard, Settings và Quit. Quit dừng tiếp nhận lệnh, lưu checkpoint, đóng Edge của worker và kết thúc sidecar. Không tác động phiên Edge cá nhân khác.

## Phân công giữa Tauri và Node

Rust quản lý một instance, cửa sổ, tray, thông báo, kho credential và tiến trình con. Sidecar đóng gói với runtime Node tương thích, chạy collector, analyzer, SQLite và sync. Giao tiếp bằng thông điệp có schema, requestId và version. UI chỉ yêu cầu các hành động định nghĩa trước. Không nhận đường dẫn executable hoặc shell command từ cloud.

```text
Idle → Preparing → Collecting → Draining → Syncing → Idle
                     ↘ Paused / Needs login / Partial failure
```

Analyzer có thể bắt đầu khi đã đủ lô trong lúc collector vẫn đang chạy. Draining xử lý phần lẻ cuối cùng. Nếu mất cloud, kết thúc với số mục chờ đồng bộ. Stop ngừng nhận việc mới, hoàn tất ghi dữ liệu an toàn và đánh dấu cancelled. Khởi động lại chỉ khôi phục hàng chờ hợp lệ, không tự sinh lượt quét.

## Thu thập tăng dần

| Trường hợp | Mặc định thử nghiệm |
|---|---|
| Nguồn mới | Tối đa 100 bài riêng biệt |
| Lượt thường | Tối đa 50 bài mới mỗi nguồn |
| Đã biết liên tiếp | Cân nhắc dừng sau 20 ID khác nhau đã có đủ dữ liệu |
| Feed không tiến triển | Dừng sau 5 lượt cuộn không có ID mới trong lượt |
| Ngân sách thời gian | 5 phút mỗi nguồn cho lượt thường |
| Nghỉ lâu | Sau 24 giờ tăng giới hạn, sau 72 giờ dùng deep scan có giới hạn khi bấm tìm |

Ghi nhận ID ngay khi tìm thấy permalink. ID lặp do cuộn không làm tăng bộ đếm liên tiếp. Với bài hoàn chỉnh đã biết, bỏ qua xử lý nặng. Nếu có dấu hiệu sửa nội dung hoặc bản trước bị cắt, cho phép cập nhật và so hash. Không lấy thời điểm phát hiện làm thời điểm đăng. Không dùng thứ tự ID làm bằng chứng rằng mọi bài phía dưới đều cũ.

Feed có thể ghim hoặc đưa bài cũ lên trước. Dừng sớm có thể bỏ sót. Cho phép chọn deep scan thủ công. Hiển thị lý do dừng mỗi nguồn và kết quả riêng khi một nguồn lỗi. Không chạy bù theo số giờ bỏ lỡ.

## Kiểm thử chấp nhận

- Mở app hai lần không phát sinh quét. Hai lần bấm liên tiếp không tạo hai Edge context.
- Lượt hai với cùng feed không tạo job, match hay thông báo mới cho dữ liệu cũ. Nguồn đăng chéo vẫn thêm link.
- Phiên hết hạn đưa người dùng đến bước đăng nhập thủ công. Không tự xử lý checkpoint.
- Ngắt giữa hai batch rồi tiếp tục không mất kết quả đã commit. Kiểm tra Stop, Quit, mất mạng và ghép lại thiết bị trên Windows x64.
