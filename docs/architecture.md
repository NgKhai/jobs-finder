# Kiến trúc hệ thống

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
```mermaid
flowchart TB
  subgraph Cloudflare
    Web[React Static Assets] -->|API cùng origin| API[Hono Worker]
    API --> D1[(D1)]
    API --> R2[(R2 private)]
    Demo[Demo] --> Fake[Dữ liệu giả trong trình duyệt]
  end
  Browser[Trình duyệt] --> Web
  Browser --> Demo
  API <--> Google[Google OAuth]
  subgraph Windows
    Tray[Tauri và system tray] --> Agent[Node.js sidecar]
    Agent <--> Local[(SQLite)]
    Agent --> Edge[Playwright và Edge]
    Agent --> CLI[Codex CLI]
  end
  CLI --> AI[Dịch vụ Codex]
  Agent <-->|HTTPS do agent khởi tạo| API
```

## Ranh giới

| Thành phần | Trách nhiệm | Khi laptop tắt |
|---|---|---|
| Web | Giao diện, truy vấn, lưu lựa chọn, hiển thị thời điểm cập nhật | Dùng dữ liệu cloud |
| API | Xác thực, kiểm tra quyền, nghiệp vụ, truy vấn và nhận đồng bộ | Nhận và lưu lệnh có hạn |
| D1 và R2 | Dữ liệu nghiệp vụ và file CV riêng tư | Vẫn phục vụ qua API |
| Tauri | Một instance, cửa sổ, tray, thông báo, điều phối sidecar | Dừng |
| Sidecar | Collector, Codex, hàng chờ SQLite và gửi lại dữ liệu | Dừng |
| Demo | Dữ liệu giả, trạng thái cục bộ riêng | Độc lập với agent |

API là một ứng dụng chia module theo nghiệp vụ. Browser và agent gọi API với quyền khác nhau. Không cài trình duyệt, gọi CLI hay biên dịch LaTeX trên Cloudflare Worker. CLI chạy trên máy nhưng vẫn cần Internet để xử lý qua Codex.

## Đường đi của một vị trí

Ví dụ một bài tuyển sáu vị trí xuất hiện ở hai group. SQLite lưu hai ID nguồn và một nội dung chuẩn hóa. Codex trả sáu vị trí. API nhận một gói có khóa chống lặp, ghi bài tuyển, nguồn và từng vị trí cùng kết quả cá nhân. Người dùng có thể lưu riêng Backend và ẩn Tech Lead. Khi có nguồn thứ ba trùng nội dung, chỉ thêm liên kết, giữ các trạng thái cũ.

Nội dung chưa phân loại, spam, thảo luận, tin tìm việc và log chi tiết nằm trên máy. JD dán từ dashboard là dữ liệu người dùng chủ động nhập, được lưu riêng làm yêu cầu chờ. Xóa payload tạm khi xử lý xong theo chính sách lưu trữ.

## Chế độ lỗi

- API gián đoạn nhưng Facebook và Codex vẫn truy cập được thì dùng cấu hình gần nhất, lưu kết quả và hàng chờ trong SQLite. Giới hạn quyền khi mất kết nối được mô tả trong [đồng bộ](synchronization.md).
- Mất mạng hoàn toàn thì giữ tiến độ và hiển thị lần đồng bộ cuối. Không báo lượt quét thành công khi chưa truy cập được nguồn.
- Edge hết phiên chỉ chặn nguồn bị ảnh hưởng. Codex hết quota chỉ chặn phân tích. Người dùng vẫn xem được dữ liệu đã có.
- Hỏng dữ liệu trình duyệt không làm mất trạng thái đơn trên D1. Mất máy có thể mất các bản ghi chưa đồng bộ. Khôi phục quyền bằng thu hồi thiết bị và ghép lại.
