# Desktop Agent trên Windows

[Thiết kế Jobs Finder](README.md) · [Cấu hình và phiên Edge](operations.md)

## Chạy M5 từ repo

1. Dùng Windows x64, Node 24.13+ trong nhánh 24, pnpm theo `packageManager`, Rust stable MSVC, C++ Build Tools, WebView2 và Edge. Chạy `pnpm install --frozen-lockfile` ở root.
2. Chuẩn bị `groups.json` và `data/profile.json` theo [README](../README.md#worker-facebook-hiện-tại). Kiểm tra `codex login status`. Đăng nhập Facebook bằng `pnpm run login` hoặc **Settings → Facebook login**, tự hoàn thành xác minh rồi đóng cửa sổ Edge riêng.
3. Chạy `pnpm build:desktop`. Mở `apps/desktop/src-tauri/target/debug/jobs-finder-desktop.exe`. Giữ `jobs-node.exe` và `runtime/` cạnh file này. Build lại nếu di chuyển repo hoặc cập nhật worker. Khi phát triển có thể dùng `pnpm dev:desktop`.
4. Kiểm tra số nguồn và bấm **Find Jobs**. Đèn Facebook profile chỉ xác nhận có thư mục profile. Worker kiểm tra phiên thật khi bắt đầu quét. **Check again** đọc lại cấu hình. Không dùng CLI quét trong lúc ứng dụng đang quét.

CLI cùng luồng SQLite hỗ trợ `pnpm run agent`, `pnpm run agent --deep` và `pnpm run agent --group=1 --limit=20`. Số nhóm tính từ 1 sau khi chuẩn hóa và loại URL lặp. Giới hạn áp dụng cho số ID gặp, kể cả ID cũ. Hàng đợi phân tích còn dở có thể chứa dữ liệu các nhóm khác. Lệnh trả mã khác 0 nếu lượt chưa thành công.

## Dữ liệu local và khôi phục

Lượt đầu tạo `data/agent.sqlite` bằng [migration local](../packages/local-database/migrations/0003_agent.sql). Agent dùng các bảng riêng cho dữ liệu thay đổi, giữ nguyên snapshot M2. Khi kho trống, đọc các tệp `data/posts/post-*.json` theo tên và nạp kết quả trong `data/codex-cache` nếu đúng khóa và schema. Luồng CLI JSON cũ ghi độc lập. Không dùng hai kho thay phiên để quét hằng ngày.

- Ghi từng bài, liên kết nguồn, hàng chờ và checkpoint trong một transaction. Lưu kết quả từng batch đã kiểm tra. Tối đa 3 batch đồng thời, 20 nội dung mỗi batch. Thử lại tối đa 2 lần cho từng kết quả sai. Lỗi CLI giữ lại phần chưa xong cho lần bấm tiếp theo.
- **Show local report** mở vị trí `data/agent-report.json`. Xem `entries[].roles`, `sources` và `possibleDuplicates`. Những gợi ý trùng theo chức danh, kỹ năng, kinh nghiệm và địa điểm cần kiểm tra thủ công. Worker giữ riêng các nội dung khác nhau. Báo cáo chỉ gồm kết quả đã phân tích và có thể thay đổi khi đổi CV. `strong / review` là số vị trí của các batch vừa hoàn tất, trước bộ lọc Needs more info trên web.
- Khi phiên hết hạn, đăng nhập lại thủ công. Nếu hiện `No feed`, `No permalink`, `Timeout` hoặc `Read error`, kiểm tra quyền nhóm và thử riêng nhóm đó. Worker thử lại một lần nếu chưa đọc được ID nào và không bị chặn quyền. Không tự xử lý checkpoint bảo mật. Khi feed không tiến triển sau khi đã đọc được bài, xem `Feed stalled` và cân nhắc Deep scan.
- **Pause** ngừng cấp việc mới, batch đang chạy vẫn có thể hoàn tất. **Stop** hủy lượt, **Quit** đóng sidecar. Khi khởi động lại, bấm Find Jobs để khôi phục việc chưa hoàn tất và đọc lại feed từ đầu dựa vào ID đã lưu. Không tiếp tục từ tọa độ cuộn cũ.
- Sao lưu khi đã Quit. Giữ bản sao riêng của SQLite cùng tệp WAL nếu có, cấu hình, hồ sơ và cache. Khi cần quay lui, đóng app, giữ nguyên kho M5, chuyển về bản trước và dùng lại kho JSON. Không tự đưa dữ liệu mới từ SQLite vào JSON cũ hay D1.

Máy chưa ghép chạy local. Xem [M6](cloud-agent.md) để kết nối dashboard, cấp quyền primary, gửi lệnh và đồng bộ kết quả. Xem [M8](release.md) để cài Windows x64 hoặc dùng lại kho từ repo. Các phần dưới mô tả cả đích tích hợp.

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
