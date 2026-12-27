# Vận hành worker

Xem [hướng dẫn M6](cloud-agent.md) để tra cứu hành vi đã triển khai, giới hạn, API và kiểm thử. Chương này bao gồm cả kế hoạch dài hạn.

[Quay lại README](../README.md) · [Xếp hạng](matching.md)

Chạy từ root monorepo để dùng đúng `groups.json` và `data/`. Xem [Foundation](foundation.md) để cài pnpm và chạy website demo độc lập.

## Cấu hình một lượt quét

Chỉ chạy một tiến trình dùng hồ sơ Edge tại một thời điểm. Khi phiên hết hạn, chạy lại bước đăng nhập.

| Cấu hình | Ý nghĩa |
| --- | --- |
| `groups` | Danh sách URL nhóm Facebook |
| `scrolls` | Số lần cuộn tối đa mỗi nhóm, từ 0 đến 500 |
| `postsPerGroup` | Số ID riêng biệt cần đọc mỗi nhóm trong một lượt, kể cả bài đã lưu. Đặt 0 để chỉ giới hạn số lần cuộn |
| `intervalMinutes` | Giữ giá trị 1–1440 để tương thích tệp cũ. Không lập lịch. |

[Desktop Agent](desktop-agent.md) và `pnpm run agent` dùng SQLite. Giới hạn quét tăng dần vẫn áp dụng khi `postsPerGroup` bằng 0. `pnpm run scan` và `pnpm start` mở Edge, quét một lần rồi phân tích kho JSON. Các lệnh phân tích và quota bên dưới dành cho luồng JSON.

## Hồ sơ ứng viên

- `years` là số năm kinh nghiệm chuyên môn, được gửi cùng hồ sơ để Codex đánh giá.
- `summary` mô tả kinh nghiệm, cấp bậc và định hướng.
- `skills` liệt kê bằng chứng cụ thể từ công việc hoặc dự án cá nhân.
- `targets` mô tả các vị trí muốn tìm, địa điểm và yêu cầu phù hợp.
- `avoid` mô tả các vị trí cần hạ ưu tiên.

Phân biệt kỹ năng đã dùng trong công việc và kỹ năng từ dự án cá nhân. Thứ tự nhóm nghề và ưu tiên TP.HCM nằm trong [codex.ts](../apps/worker/codex.ts). Chỉ đổi hồ sơ sẽ không thay đổi thứ tự nhóm này.

## Dữ liệu và chi phí

Cài Codex CLI và chạy `codex login status`. Cần tài khoản dùng được `gpt-6-luna`. Chế độ này gửi nội dung bài và các trường năng lực, mục tiêu, tiêu chí loại trong `data/profile.json` lên dịch vụ Codex. Worker thay thế mẫu email, số điện thoại Việt Nam và URL phổ biến, nhưng văn bản vẫn có thể chứa thông tin cá nhân. Worker không đính kèm cookie hay thư mục Edge. CLI chạy trong thư mục tạm với `--ephemeral`, sandbox chỉ đọc và không nạp cấu hình người dùng.

Bộ lọc liên hệ chỉ áp dụng cho văn bản bài viết. Tránh đưa số điện thoại, email hoặc dữ liệu nhạy cảm vào hồ sơ. Nội dung gốc, URL, phiên Edge, báo cáo và cache đều nằm trong `data/`. Git bỏ qua thư mục này.

Codex CLI là bộ phân tích mặc định cho mọi lượt chạy. Không chạy đồng thời hai worker. Mỗi lượt Codex xử lý tối đa 3 lô song song, mỗi lô tối đa 20 bài. Cache trong `data/codex-cache/` phụ thuộc nội dung đã lọc, CV, prompt, schema và model. Khi bị gián đoạn, chạy lại để tiếp tục. Worker xếp các vị trí trong bài trước khi chọn vị trí đại diện. Đọc lại bài gốc trước khi ứng tuyển.

Chạy `pnpm run usage:codex` trước và sau phân tích. So sánh hai mốc có cùng `resetsAt`. Phần trăm đã dùng bao gồm các phiên Codex khác. Log `data/codex-usage.jsonl` ghi từng lần gọi CLI kể cả khi kết quả bị loại. Token cache nằm trong input và reasoning nằm trong output. Lượt thiếu usage không được tính vào tổng token.

## Dữ liệu cần giữ khi dọn máy

| Đường dẫn | Mục đích |
|---|---|
| `groups.json`, `data/profile.json` | Cấu hình nhóm và thông tin ứng viên |
| `data/edge/` | Phiên đăng nhập Facebook riêng của worker |
| `data/agent.sqlite`, `data/agent-report.json` | Kho vận hành M5 và báo cáo đã phân tích. Thoát agent trước khi sao lưu. |
| `data/posts/` | Nguồn để phân tích lại mà không cần quét Facebook |
| `data/codex-cache/` | Kết quả từng nội dung. Xóa cache có thể làm phát sinh lượt gọi Codex mới. |
| `data/analysis-codex.json` | Báo cáo đầy đủ gần nhất. Chạy thử với `--pilot` ghi riêng vào `data/pilot-codex.json`. |
| `data/codex-usage.jsonl`, `data/codex-quota.jsonl` | Lịch sử token và các mốc quota |

Nếu có thư mục `data/archive/`, worker bỏ qua thư mục này. Xem [benchmark lịch sử](benchmark.md) để hiểu các số liệu cũ. Chạy `pnpm test` để kiểm tra cài đặt mà không cần dữ liệu riêng tư.

## Xử lý sự cố

| Triệu chứng | Cách kiểm tra |
|---|---|
| Không có bài mới | Kiểm tra URL nhóm, quyền xem và phiên đăng nhập bằng `pnpm run login`. Bộ thu thập có thể bỏ sót ảnh, bài bị cắt hoặc liên kết chưa tải. |
| CLI không chạy | Kiểm tra `Get-Command codex`, `codex --version` và `codex login status` trong cùng terminal chạy worker. |
| CLI lỗi hoặc hết quota | Sau khi khắc phục, dùng `pnpm run analyze` để tiếp tục từ các kết quả đã lưu. Không cần quét lại Facebook. |
| Báo cáo chưa thay đổi sau khi lỗi | Báo cáo chính chỉ được thay thế sau khi cả lượt thành công. Mỗi tiến trình CLI có giới hạn 240 giây. Worker thử lại tối đa hai lần với bài có kết quả không hợp lệ. |
| Tùy chọn không hợp lệ | Dùng `pnpm run scan`, `pnpm start` hoặc `pnpm run analyze` trực tiếp. Chỉ lệnh phân tích hỗ trợ `--pilot`. |
