# Jobs Finder

Worker Node.js dùng Playwright và Microsoft Edge để đọc bài tuyển dụng trong nhóm Facebook, gộp bài đăng chéo và đối chiếu với hồ sơ ứng viên. Kết quả lưu trên máy dưới dạng JSON.

## Cài đặt trên Windows

Cần Node.js 22 trở lên, npm và Microsoft Edge. Chạy trong PowerShell tại thư mục dự án.

```powershell
npm ci
Copy-Item groups.example.json groups.json
New-Item -ItemType Directory -Force data
Copy-Item profile.example.json data/profile.json
```

Thay URL mẫu trong `groups.json` bằng URL các nhóm bạn có quyền thu thập. Điền số năm kinh nghiệm, mô tả và kỹ năng vào `data/profile.json`. Mỗi kỹ năng có biểu thức chính quy khớp với văn bản viết thường đã bỏ dấu và bằng chứng từ CV. Nếu thiếu hồ sơ riêng, worker dùng mẫu.

## Chạy worker

1. Chạy `npm run login`, đăng nhập Facebook thủ công trong cửa sổ Edge riêng rồi đóng cửa sổ đó.
2. Chạy `npm run scan` để quét một lượt và phân tích.
3. Để chạy theo lịch, dùng `npm start`. Nhấn Ctrl+C để dừng. Máy cần bật trong thời gian chạy.

Chỉ chạy một tiến trình dùng hồ sơ Edge tại một thời điểm. Khi phiên hết hạn, chạy lại bước đăng nhập.

| Cấu hình | Ý nghĩa |
| --- | --- |
| `groups` | Danh sách URL nhóm Facebook |
| `scrolls` | Số lần cuộn tối đa mỗi nhóm, từ 0 đến 500 |
| `postsPerGroup` | Số ID riêng biệt cần đọc mỗi nhóm trong một lượt, kể cả bài đã lưu. Đặt 0 để chỉ giới hạn số lần cuộn |
| `intervalMinutes` | Số phút nghỉ sau mỗi lượt, từ 1 đến 1440 |

## Kết quả

Mỗi bài có nội dung và liên kết được lưu trong `data/posts/`. Chạy `npm run analyze` để phân tích lại toàn bộ kho mà không mở Facebook. Báo cáo `data/analysis.json` có tổng hợp, nội dung, danh sách link gốc và đánh giá từng vị trí. Các mức `strong`, `review`, `low` tương ứng với phù hợp, cần kiểm tra và ưu tiên thấp.

Bộ lọc gộp nội dung trùng sau chuẩn hóa. Bài viết lại có thể được giữ riêng. Giao diện Facebook thay đổi, ảnh, nội dung bị cắt và liên kết chưa tải có thể làm thiếu dữ liệu. Kiểm tra tin gốc trước khi ứng tuyển.

Thư mục `data/` chứa phiên Edge, bài đăng và hồ sơ cá nhân. Giữ thư mục này cùng `groups.json` trên máy riêng. Chạy `npm test` để kiểm tra với bảng tin mô phỏng.
