# Yêu cầu sản phẩm

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
## Mục tiêu

Giúp một người tìm việc mở laptop một hoặc hai lần mỗi ngày, phát hiện cơ hội mới và quyết định nơi ứng tuyển. Khi laptop tắt vẫn xem được dữ liệu đã đồng bộ, lưu việc và theo dõi hồ sơ trên điện thoại. Sản phẩm đồng thời là portfolio có demo công khai.

MVP phục vụ chủ tài khoản. Google OAuth kết hợp danh sách email được mời. Mô hình dữ liệu phải tách người dùng từ đầu để sau này có thể mời thêm người. Nguồn riêng là mặc định. Nguồn chung chỉ dành cho nội dung được phép chia sẻ, triển khai sau MVP.

## Hành trình chính

1. Người dùng được mời đăng nhập, tạo hồ sơ, chọn công nghệ, kinh nghiệm, địa điểm rồi ghép agent Windows. Tài khoản Facebook riêng được đăng nhập thủ công trong Edge. Mỗi người dùng tài khoản Codex của mình.
2. Mở Jobs Finder, kiểm tra trạng thái và bấm **Find Jobs**. Agent chạy một lượt, bỏ qua dữ liệu đã biết, phân tích bài mới, gửi kết quả và trở về trạng thái chờ. Không cần phải lướt hay capture từng bài.
3. Mở thông báo để xem kết quả lượt vừa xong. Discover Jobs hiển thị từng vị trí, ưu tiên job mới phù hợp, dẫn về mọi nguồn liên quan. Đọc JD gốc trước khi quyết định.
4. Lưu, ẩn, đánh dấu đã đọc, thêm ghi chú hoặc phản hồi. Có thể bổ sung JD cho tin thiếu thông tin hay dán JD ngoài hệ thống. Yêu cầu cần AI chờ agent khi offline.
5. Chọn phiên bản CV, mở nguồn để tự ứng tuyển, xác nhận đã gửi rồi theo dõi trạng thái. Một lượt mở link không tính là đã ứng tuyển.

## Phạm vi V1.0

| Nghiệp vụ | Điều kiện đạt |
|---|---|
| Khám phá | Tìm kiếm, lọc, sắp xếp, ba kiểu hiển thị, chi tiết nguồn và nhóm Needs More Info. Có thể dán JD. |
| Tổng quan | Đếm riêng số bài và vị trí, đề xuất mới, trạng thái đơn, thời điểm đồng bộ và tình trạng thiết bị. |
| Cá nhân hóa | Thiết lập điều kiện bắt buộc, thứ tự ưu tiên, phản hồi khi ẩn. Thay đổi gợi ý chỉ áp dụng sau khi duyệt. |
| CV cơ bản | Tạo hồ sơ cấu trúc, tải PDF riêng tư, xem, tải về và chọn phiên bản đã dùng. |
| Ứng tuyển cơ bản | Draft, Applied, trạng thái sau gửi, ghi chú, ngày gửi và phiên bản CV. Cảnh báo trùng. |
| Desktop | Pairing, primary agent, quét một lượt, dừng, chạy nền, đồng bộ lại, cảnh báo hết phiên. |
| Quản trị cá nhân | Quản lý nguồn, thiết bị, lịch sử lượt chạy, token, quota và yêu cầu đang chờ. |
| Trải nghiệm | Dashboard và Windows notification, EN/VI, responsive, giao diện công khai dùng dữ liệu giả. |

## Luồng ứng tuyển mục tiêu

- **Manual** mở bài gốc và ghi nhận thủ công. Đây là chế độ hoạt động của V1.
- **Assisted** là mặc định khi có tính năng soạn hồ sơ. Chọn CV, đối chiếu JD, xem khác biệt, tạo PDF và thư, duyệt người nhận rồi gửi.
- **Automatic** chỉ bật theo nguồn có tích hợp và được người dùng cho phép. Bấm Apply cho một vị trí cụ thể. Không gửi hàng loạt khi vừa phát hiện tin. Xử lý gửi thất bại theo [quy tắc an toàn](security.md).
- Hồ sơ gốc có cấu trúc, các biến thể Backend, Mobile hoặc Fullstack và bản tùy chỉnh theo job. V2 kết hợp CV Builder với template LaTeX để giữ bố cục. Lưu bản bất biến đã gửi và cho phép khôi phục.

Đo độ hữu ích qua số job mới được lưu hoặc ứng tuyển, số đề xuất sai, số lô bỏ qua nhờ cache và thời gian từ lúc bấm tìm đến khi có kết quả. Không lấy số bài thu thập làm thước đo duy nhất.
