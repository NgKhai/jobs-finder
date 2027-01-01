# M9 và M10 · Quét TopCV, VietnamWorks và Saramin

## Bắt đầu trên Windows

Dùng mã nguồn của nhánh này hoặc bản Desktop được build lại từ nhánh. Bản v1.0.0 đã phát hành chưa đóng gói bộ đọc website. Đặt cấu hình ở thư mục workspace mà Desktop đang mở. Khi chạy CLI, thư mục đó là thư mục gốc của repo.

1. Cài Node 24, pnpm và dependency theo [README](../README.md). Dùng hồ sơ thật ở `data/profile.json` theo [mẫu](../profile.example.json). Desktop đã ghép máy dùng hồ sơ và ưu tiên ở dashboard.
2. Sao chép [boards.example.json](../boards.example.json) thành `boards.json`. Không ghi đè cấu hình riêng. Bật từng quyền khi bạn có quyền truy cập và sử dụng nội dung tương ứng. Xem [khảo sát](job-board-survey.md) và kiểm tra lại quy định hiện hành của nguồn.
3. Chạy `codex login` nếu dùng matching. Đóng agent khác đang giữ SQLite. Bấm quét trên Desktop hoặc chạy một trong các lệnh dưới. Không có lịch nền. Khởi động lại Desktop sau khi thay đổi danh sách nguồn.
4. Xem `data/agent-report.json` qua nút mở báo cáo hoặc trực tiếp trên máy. `entries` chứa các tin đã phân tích và đường dẫn gốc. `pendingLinks` là khay link chưa có JD hoàn chỉnh, gồm cả link chờ tới lượt. Các link này không được chấm như JD.

```powershell
pnpm agent --boards-only --limit=2
pnpm agent --boards-only
pnpm agent
```

Lệnh đầu giới hạn tối đa hai chi tiết mỗi nguồn. Lệnh cuối bao gồm Facebook nếu có cấu hình nhóm. Có thể bỏ `groups.json` khi chỉ dùng website. `--group=N` chỉ quét một nhóm Facebook. `--deep` cho phép đọc lại trong giới hạn mỗi lượt. Các cờ chọn nguồn áp dụng cho thu thập. Hàng đợi phân tích còn tồn tại của cùng hồ sơ vẫn được xử lý. CLI không gửi sự kiện lên D1.

## Cấu hình

Mẫu tối thiểu để chỉ tìm link công khai trên một nguồn khi được phép

```json
[{ "provider": "vietnamworks", "enabled": true, "limit": 2 }]
```

| Khóa | Ý nghĩa |
| --- | --- |
| provider | Một trong topcv, vietnamworks, saramin. Mỗi tên tối đa một lần |
| enabled | Tìm URL và lưu ID, đường dẫn chuẩn, tín hiệu cập nhật trong SQLite |
| details | Cho phép tải trang chi tiết, giữ metadata đã đọc. Nếu tắt, các link mới nằm trong khay chờ |
| store | Cho phép lưu nội dung JD đã chuẩn hóa để xử lý, cần details |
| match | Cho phép gửi nội dung qua Codex CLI với hồ sơ matching, cần store |
| sync | Cho phép gửi JD tuyển dụng đã phân tích, URL, metadata và vai trò lên D1, cần match và Desktop đã ghép máy |
| limit | 1–10 JD mỗi nguồn mỗi lượt, mặc định 10. Không tính truy vấn tìm kiếm và sitemap |
| searches | Riêng TopCV, tối đa 10 đường dẫn tương đối dạng tim-viec-lam-..., có thể chỉ rõ ?page=2. Mặc định backend ở TP.HCM |
| keywords | Riêng sitemap, so khớp chuỗi trong URL. Dùng chữ thường không dấu nối bằng dấu gạch ngang. Mảng cấu hình thay thế danh sách mặc định |
| locations | Chuỗi địa điểm khớp một phần, không phân biệt hoa thường. Mảng rỗng nhận mọi nơi. Giữ tin thiếu địa điểm và có nhắc remote để Codex đánh giá tiếp |

Các quyền ngoài enabled mặc định tắt. Tắt sync ngăn gửi JD mới và loại sự kiện JD chưa gửi khi flush. Lịch sử lượt chạy, tổng lượt dùng AI và các bản đã gửi vẫn tồn tại. Không đưa token, cookie, email, CV hoặc tham số theo dõi vào cấu hình. `boards.json` và `data/` đã được Git bỏ qua. Bản sao lưu workspace có dữ liệu riêng tư.

## Luồng dữ liệu

- TopCV đọc liên kết trong khối kết quả của từng trang tìm kiếm đã khai báo. VietnamWorks đọc jobs.xml. Saramin đọc danh mục sitemap và các tệp jobs-vi. Ba nguồn dùng HTTPS cố định, kiểm tra đường dẫn, từ chối chuyển hướng, không dùng phiên Edge.
- Dùng ID theo nguồn để gộp link khác tham số hoặc đổi slug. Ghi hàng đợi trước khi tải chi tiết. Mỗi nguồn có một yêu cầu tại một thời điểm, tối thiểu hai giây giữa hai lần bắt đầu, timeout 25 giây và giới hạn 12 MB mỗi phản hồi. 5xx thử lại một lần. 403 và trang thử thách dừng nguồn. 429 lưu thời hạn chờ theo Retry-After. Nguồn khác tiếp tục.
- Chỉ xét lại tin còn trong kết quả. Ưu tiên hàng chờ, đọc lại khi đổi URL, lastmod hoặc sau 24 giờ. Thời gian sitemap không thay cho ngày đăng. Tin có hạn đã qua không được xếp hàng phân tích mới. 404 và 410 ngừng đề xuất cục bộ. JD mơ hồ hoặc thiếu nội dung báo lỗi thay vì bịa dữ liệu.
- Đọc JSON-LD JobPosting dạng đơn, mảng hoặc @graph. Dự phòng microdata khi có một vùng JobPosting. Không cố đoán nội dung từ HTML tùy ý. Tách tiêu đề, công ty, địa điểm, lương, hình thức làm việc, yêu cầu kinh nghiệm, ngày đăng và hạn nếu có. Ngày không có giờ được tính theo múi giờ Việt Nam.
- SQLite giữ bản ghi nguồn trong board_queue, cấu hình và thời gian chờ trong board_state. agent_posts, agent_contents và agent_cache dùng chung với Facebook. Hash nội dung và khóa cache theo hồ sơ giúp bỏ qua suy luận lặp. Một JD có thể sinh nhiều vai trò. Chưa gộp ngữ nghĩa tin giữa các website.
- API quảng bá listingProtocol 2. Khi hỗ trợ, Desktop tạo sự kiện listing riêng cho website và giữ nguyên loại content của Facebook. Client và server cùng kiểm tra tên miền, đường dẫn và ID. D1 lưu board_listings và board_roles theo snapshot của chủ tài khoản. Một tin đơn giữ ID công việc khi sửa JD. Với nhiều vai trò, ID phụ thuộc tiêu đề chuẩn hóa và thứ tự trong các vai trò trùng tiêu đề. Vai trò bị rút và tin quá hạn được loại khỏi kết quả thông thường, lịch sử lưu và ẩn vẫn truy cập được.

## TopCV

- `HTTP 403 Cloudflare (search)` cho biết trang tìm kiếm bị chặn. `(JD)` là lỗi tại trang chi tiết. Worker báo 403 thông thường nếu thiếu dấu hiệu Cloudflare. Thời điểm có thể thử lại được lưu ở UTC và hiển thị theo giờ máy trên Desktop.
- Khi gặp 403 hoặc trang xác minh, worker dừng truy cập TopCV trong 6 giờ, kể cả khi khởi động lại hoặc quét sâu. Với 429, worker tiếp tục dùng Retry-After và chờ tối thiểu một phút. Mỗi lần bấm quét trong thời gian chờ đều bỏ qua yêu cầu web TopCV. Sau thời điểm đó, lần quét kế tiếp mới thử website. Không có lịch chạy ngầm.
- Có thể bật [Gmail dự phòng](email-alerts.md#topcv). Kết quả website vẫn báo lỗi một phần khi website bị chặn, kể cả khi Gmail đọc thành công. Theo dõi riêng từng dòng trong Desktop. Nếu không có thư, không suy ra website hết tin.
- Migration SQLite `0007_topcv_fallback.sql` lưu lý do chờ và kênh cung cấp JD. Các JD Gmail từ bốn nguồn trước được đánh dấu lại, tin TopCV cũ giữ kênh web. D1 tiếp tục sử dụng định danh `topcv:<id>` và giao thức hiện tại. Sao lưu workspace trước khi cập nhật Desktop.

## Kiểm thử, triển khai và phục hồi

Chạy `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm build`, `pnpm cloud:check`, `pnpm test:e2e` và `pnpm build:desktop`. Các test tự động dùng dữ liệu giả, không cần tài khoản tuyển dụng. Lượt thử riêng với dữ liệu thật đọc 10 JD TopCV, 10 VietnamWorks và 7 Saramin. Khi phát lại cùng danh sách 27 tin đã có trong SQLite, không yêu cầu tải thêm chi tiết hoặc gọi AI. Đây là mẫu nhỏ, không bảo đảm tỷ lệ bao phủ mọi truy vấn.

Sao lưu workspace theo [hướng dẫn Desktop](release.md) trước khi đổi phiên bản. Áp dụng migration D1 0007 và 0008 trước API, sau đó nâng cấp Desktop. SQLite tự áp dụng migration 0005 khi mở. Kiểm tra môi trường staging với nhóm Facebook cũ và nguồn website được cho phép, quét lại rồi đối chiếu số tin và đơn đã lưu. Chỉ phát hành sau khi xác minh staging. Khi cần dừng, tắt nguồn trong boards.json và khởi động lại. Không xóa bảng hoặc thay ID Facebook. Khôi phục bản sao vào thư mục mới nếu cần quay lại dữ liệu cũ.

## Giới hạn

Sitemap có thể chậm cập nhật và lọc theo slug có thể bỏ sót tin. Không tự đăng nhập, vượt CAPTCHA, gửi CV hoặc nộp hồ sơ. Xem [Job Alert qua Gmail](email-alerts.md). Quản lý nguồn website từ dashboard và xử lý trùng ngữ nghĩa nâng cao thuộc các mốc sau. Website thay đổi HTML có thể khiến bộ đọc dừng. Xem từng lý do trong Desktop hoặc run_sources của SQLite để chẩn đoán.
