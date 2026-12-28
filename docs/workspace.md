# Milestone 4 · Quản lý việc làm cá nhân

Chạy `pnpm dev` tại thư mục gốc sau khi cài dependency theo [README](../README.md). Dùng Edge mở [Discover](http://localhost:5173/app/discover). Chỉ chạy dev trên localhost. Trên cloud, đăng nhập bằng tài khoản Google đã được mời.

## Các thao tác

| Trang | Cách dùng |
|---|---|
| /app/discover | Chọn Đề xuất, Tất cả, Thiếu thông tin hoặc Đã ẩn. Tìm trong tiêu đề, kỹ năng, địa điểm và nội dung gốc. Chọn Split, Table hoặc Cards. |
| /app/saved | Xem riêng các việc đã lưu. Ẩn việc sẽ bỏ việc khỏi danh sách khám phá nhưng giữ bookmark và ghi chú. Mở Đã ẩn để hiện lại. |
| /app/overview | Xem số bài, vị trí, đề xuất, việc thiếu thông tin, đã lưu và đã ẩn. Chọn toàn thời gian hoặc 7, 30, 90 ngày theo thời điểm thu thập đầu tiên. Bấm vị trí để xem chi tiết. |
| /app/imports | Dán JD, thêm URL HTTPS tùy chọn và ghi chú. Mở một mục để đọc toàn văn. Nội dung trùng sau chuẩn hóa khoảng trắng và chữ hoa thường giữ bản đầu trong tài khoản. |
| /app/preferences | Nhập tiêu chí bắt buộc, ưu tiên, công nghệ và công việc mong muốn. Kéo nhóm hoặc dùng nút lên xuống rồi lưu. Thứ tự tác động đến cách sắp xếp Priority. Agent M6 nhận tiêu chí khi đồng bộ cấu hình. |
| /app/settings | Lưu EN/VI, System/Light/Dark và kiểu xem. Tài khoản mới dùng Cards trên màn hình nhỏ và Split trên desktop. |

Trong chi tiết, chọn đã đọc, lưu, ẩn, ghi chú, phản hồi hoặc bổ sung JD. Lưu ghi chú trống để xóa. Dùng Feedback trước khi ẩn hoặc mở lại từ Đã ẩn để gửi lý do. Các phiên bản JD bổ sung giữ riêng bản gốc. Yêu cầu [agent M6](cloud-agent.md) phân tích JD mới hoặc phần bổ sung. Điểm và nhãn thiếu thông tin vẫn là kết quả của báo cáo đã nhập. Feedback không tự sửa tiêu chí. Xem [hồ sơ và đơn M7](resumes-applications.md) cho Apply, Resumes và Applications.

Phím J/K chọn vị trí trong trang hiện tại, S lưu hoặc bỏ lưu, H ẩn hoặc hiện lại, O mở nguồn đầu tiên, / tìm kiếm và Esc đóng chi tiết. Phím tắt tạm dừng khi nhập liệu. Mobile có nút quay lại danh sách để giữ bộ lọc.

## Ý nghĩa dữ liệu

- Số bài toàn thời gian dùng tổng từ báo cáo, kể cả tin bị loại. Theo kỳ chỉ đếm URL tuyển dụng có trong D1. Biểu đồ theo ngày hiển thị tối đa 10 ngày gần nhất có vị trí trong kỳ. Thống kê kỹ năng tách chuỗi theo dấu phẩy, chấm phẩy và dấu gạch đứng.
- Đề xuất gồm Strong hoặc Review đủ thông tin và chưa ẩn. Tổng việc thiếu thông tin tính cả việc đã ẩn. Mỗi vị trí có trạng thái riêng theo tài khoản và ID ổn định từ nội dung, tên vị trí và thứ tự. Nếu bài hoặc tên thay đổi tạo ID mới thì không tự chuyển ghi chú.
- Bộ lọc cấp bậc dựa vào tiêu đề. Hình thức làm việc và ký hiệu tiền tệ là dấu hiệu trong bài, có thể áp dụng cho nhiều vị trí. Mức trả từ N triệu kiểm tra số lớn nhất ghi rõ bằng triệu, tr, million hoặc số tròn triệu VND/đ. Không quy đổi USD. Đối chiếu JD trước khi quyết định. Chọn Unspecified khi thiếu dữ kiện. Ngày lọc là ngày phát hiện, không suy đoán ngày đăng.
- Dashboard riêng đọc D1. Demo công khai dùng dữ liệu giả và localStorage. Chế độ fixture E2E dùng danh tính thử riêng mỗi lượt. Trạng thái local, staging và production tách biệt.
- Xung đột revision trả 409. Tải lại bản hiện hành rồi nhập lại thay đổi. Bản ghi phản hồi được thêm vào lịch sử. Không đưa nội dung JD hoặc ghi chú vào log.

## Kiểm tra

Chạy `pnpm db:migrate`, `pnpm db:seed`, `pnpm test` và `pnpm test:e2e`. Bài thử dùng Edge với fixture gồm bài nhiều vị trí, nguồn trùng và JD thiếu. Khi có bộ cá nhân gốc chưa ẩn việc, chạy riêng [kiểm tra 401 bài](discover.md) để đối chiếu 472 vị trí, 25 đề xuất và 11 vị trí thiếu thông tin. Không chạy bộ cá nhân trên CI.

Trước khi phát hành, làm theo [hướng dẫn deploy](cloud-setup.md). Trên staging thử đăng nhập, lưu một vị trí, tải lại, kiểm tra Saved, thay đổi ngôn ngữ, bỏ lưu rồi đăng xuất. Kiểm tra API riêng trả 401 khi mất phiên. Nếu có lỗi, quay về Worker cũ và giữ các bảng M4. Xem [công cụ nhập một lần](import-d1.md) trước khi đưa dữ liệu lên production.
