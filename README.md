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

Thay URL mẫu trong `groups.json` bằng URL các nhóm bạn có quyền thu thập. Điền hồ sơ từ CV vào `data/profile.json` theo mẫu. Nếu nâng cấp từ phiên bản dùng biểu thức chính quy, chuyển từng trường `fact` thành một chuỗi trong `skills` rồi bổ sung hai danh sách mục tiêu.

- `summary` mô tả kinh nghiệm, cấp bậc và định hướng.
- `skills` liệt kê bằng chứng cụ thể từ công việc hoặc dự án cá nhân.
- `targets` mô tả các vị trí muốn tìm, địa điểm và yêu cầu phù hợp.
- `avoid` mô tả các vị trí cần hạ ưu tiên.

## Phân tích bằng AI trên máy

Lần phân tích đầu tiên cần Internet để tải [multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small) bản q8 vào `models/` (khoảng 136 MB). Transformers.js chạy mô hình trên CPU. Hồ sơ, bài đăng và vector đều lưu cục bộ. Khi mô hình đã tải xong, có thể chạy lại trên dữ liệu đã lưu mà không cần mạng hay API key.

Worker so sánh phần mở đầu và tối đa 1.100 ký tự đầu của mỗi tin với ví dụ của năm nhóm nội dung. Có thể bổ sung `data/examples.json`, một đối tượng có khóa `hiring`, `seeking`, `discussion`, `advertisement` hoặc `unknown`. Mỗi giá trị là mảng câu mẫu. Worker loại chính nội dung đang xét khỏi các ví dụ so sánh.

Worker dùng mẫu tiêu đề để tách vị trí, sau đó dùng E5 so sánh từng vị trí với CV, mục tiêu và nhóm cần tránh. Điểm `margin` bằng 80% độ tương đồng mục tiêu cộng 20% độ tương đồng CV rồi trừ độ tương đồng với nhóm cần tránh. Từ 0,015 trở lên là `strong`, từ −0,005 đến dưới 0,015 là `review`, còn lại là `low`. Đây là điểm xếp hạng tương đối. Trường `evidence` hiển thị hai mục CV gần nhất về nghĩa. Hãy đối chiếu các yêu cầu bắt buộc như số năm, ngành và địa điểm với JD gốc.

Các vector được lưu trong `data/vectors.json` để tái sử dụng. Khi đổi mô hình hoặc muốn tính lại từ đầu, có thể xóa riêng file cache này sau khi dừng worker.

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
