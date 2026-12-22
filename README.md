# Jobs Finder

Worker chạy trên Windows, dùng Playwright và Edge để đọc bài trong nhóm Facebook. Codex CLI phân loại bài, tách từng vị trí tuyển dụng và xếp hạng theo hồ sơ ứng viên. Kết quả là báo cáo JSON kèm liên kết gốc. Worker chưa tự gửi hồ sơ ứng tuyển.

[Hướng dẫn vận hành](docs/operations.md) · [Cách xếp hạng](docs/matching.md) · [Benchmark lịch sử](docs/benchmark.md)

## Kế hoạch phát triển

[Bộ tài liệu thiết kế Jobs Finder](docs/README.md) tổng hợp yêu cầu, kiến trúc, database, API, giao diện, bảo mật và triển khai. Bắt đầu với [lộ trình](docs/roadmap.md) và [kế hoạch nhập 401 bài](docs/migration.md).

Các lệnh bên dưới dành cho worker JavaScript hiện tại. Bản desktop dự kiến dùng Tauri, chỉ quét khi người dùng bấm **Find Jobs** hoặc gửi lệnh từ dashboard. Website, agent và hạ tầng Cloudflare vẫn đang ở giai đoạn thiết kế.

## Chạy lần đầu

Cần Microsoft Edge, Node.js và npm, cùng Codex CLI trong PATH. Dự án khai báo Node.js 22 trở lên. Môi trường đã kiểm thử dùng Node.js 24.21.0 và Codex CLI 0.169.0 với model `gpt-6-luna`.

**Quyền riêng tư.** Khi phân tích, worker gửi nội dung bài đã lọc một số mẫu liên hệ và thông tin trong hồ sơ kỹ năng đến Codex. Chỉ dùng dữ liệu bạn có quyền thu thập và xử lý. Giữ `data/` và `groups.json` trên máy riêng.

Chạy trong PowerShell tại thư mục dự án. Các lệnh dưới đây giữ nguyên cấu hình đã có.

```powershell
npm ci
codex login status
New-Item -ItemType Directory -Force data
if (!(Test-Path groups.json)) { Copy-Item groups.example.json groups.json }
if (!(Test-Path data/profile.json)) { Copy-Item profile.example.json data/profile.json }
```

1. Nếu chưa đăng nhập Codex, chạy `codex login`. Kiểm tra tài khoản có quyền dùng model được chọn trong [codex.js](codex.js).
2. Thay URL mẫu trong `groups.json`. Khi thử lần đầu, dùng một nhóm và đặt `postsPerGroup` thành 10 để giới hạn số bài thu thập.
3. Điền kỹ năng và mục tiêu trong `data/profile.json` theo [mẫu hồ sơ](profile.example.json). Worker không tự đọc CV PDF.
4. Chạy `npm run login`, đăng nhập Facebook trong cửa sổ Edge riêng và đóng cửa sổ khi thấy bảng tin.
5. Chạy `npm run scan`. Xem các gợi ý đầu tiên trong terminal và mở `data/analysis-codex.json` để xem đầy đủ.

## Lệnh thường dùng

| Lệnh | Kết quả |
|---|---|
| `npm run usage:codex` | Xem tổng token worker và lưu mốc quota tài khoản trong `data/codex-quota.jsonl` |
| `npm run analyze -- --pilot` | 20 nội dung đầu sau lọc trùng theo thứ tự tên file, ghi `data/pilot-codex.json` |
| `npm run analyze` | Toàn bộ kho, ghi `data/analysis-codex.json` |
| `npm run scan` | Quét Facebook một lượt rồi phân tích bằng Codex |
| `npm start` | Quét và phân tích theo chu kỳ cấu hình |
| `npm test` | Chạy kiểm thử với bảng tin mô phỏng bằng Edge, không cần đăng nhập Facebook |

`npm start` chạy trong terminal đến khi dừng bằng Ctrl+C. Máy cần bật và tiến trình cần hoạt động. Mỗi lượt phân tích **toàn bộ kho đã lưu**, dùng lại cache khi có thể. Nếu đã có nhiều bài, giảm `postsPerGroup` chỉ giới hạn phần thu thập.

## Đọc báo cáo

Codex CLI là bộ phân tích duy nhất. Dùng `npm run analyze` để cập nhật báo cáo mà không mở Facebook. Bản cài mới chỉ cần hồ sơ, cấu hình và dữ liệu từ lượt quét của bạn. Bộ 401 bài lịch sử được lưu riêng.

- `summary` thống kê số URL, nội dung riêng biệt, bài trùng và số đề xuất theo nhóm.
- `entries[].roles[0]` là vị trí ưu tiên nhất của bài tuyển dụng. Xem các phần tử còn lại để tìm vị trí khác trong cùng bài.
- `strong` là phù hợp cao, `review` cần xem thêm, `low` là ưu tiên thấp. Kiểm tra điều kiện bắt buộc và hạn tuyển qua `sources[].url` trước khi ứng tuyển.
