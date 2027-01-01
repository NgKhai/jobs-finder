# M11 · Nhận thông báo việc làm qua Gmail

Worker chạy khi bấm quét hoặc gọi CLI. Chủ tài khoản tự bật thông báo theo vị trí và địa điểm trên từng website. Nguồn hỗ trợ nhận dạng link gồm [LinkedIn](https://www.linkedin.com/help/linkedin/answer/a511279/job-alerts-on-linkedin), [ITviec](https://itviec.com/), [CareerViet](https://careerviet.vn/) và [JobsGO](https://jobsgo.vn/). Khả năng nhận email và mẫu thư của từng dịch vụ cần kiểm tra trên tài khoản thực tế, đặc biệt là JobsGO.

## Thiết lập Windows

1. Trong Google Cloud bật Gmail API. Cấu hình Google Auth Platform, thêm tài khoản thử nghiệm nếu ứng dụng đang Testing và tạo [OAuth client loại Desktop](https://developers.google.com/identity/protocols/oauth2/native-app). Lưu JSON tải về bên ngoài repo. Không dùng client đăng nhập web.
2. Từ thư mục gốc đã cài dependencies, chạy các lệnh dưới đây. Chỉ sao chép mẫu khi chưa có cấu hình riêng.

```powershell
pnpm gmail import "C:\private\client_secret_desktop.json"
pnpm gmail connect
pnpm gmail status
Copy-Item email.example.json email.json
```

3. Chọn đúng tài khoản trên trình duyệt và xác nhận [gmail.readonly](https://developers.google.com/workspace/gmail/api/auth/scopes). Quyền bao phủ cả hộp thư. Bộ lọc chỉ giới hạn truy vấn của ứng dụng. Có thể dùng hộp thư riêng. Không có quyền gửi, sửa hoặc xóa thư. Desktop cũng có nút Connect Gmail sau khi nhập client vào cùng workspace.
4. Đặt `enabled` thành `true` trong `email.json`, chọn một hoặc nhiều mã nguồn trong [mẫu](../email.example.json). Giữ `match` và `sync` tắt để kiểm tra lần đầu. CLI dùng cấu hình agent và `data/profile.json` như [hướng dẫn worker](operations.md).
5. Chạy `pnpm agent --email-only` rồi xem từng dòng Gmail và `data/agent-report.json`. Lệnh giới hạn nguồn thu thập, hàng đợi phân tích có sẵn vẫn dùng chung. `pnpm agent` và quét tất cả từ Desktop bao gồm các nguồn đã bật. Quét riêng website hoặc nhóm Facebook bỏ qua Gmail.

## TopCV

1. Cập nhật Desktop hoặc chạy CLI từ bản có migration 0007. Phiên bản M11 cũ chỉ nhận bốn mã nguồn và có thể bỏ qua toàn bộ cấu hình nếu thêm mã mới sớm.
2. Bật nhận thông báo theo vị trí và địa điểm trên tài khoản TopCV, gửi về đúng Gmail đã kết nối. Worker không tự đăng ký nhận thư.
3. Trong `email.json`, giữ cấu hình cá nhân và thêm `"topcv"` vào danh sách `providers` như [file mẫu](../email.example.json). Các quyền `enabled`, `match` và `sync` ở đây áp dụng chung cho các nguồn Gmail. Website có quyền riêng trong `boards.json`. Bỏ mã `topcv` khỏi danh sách Gmail để tắt dự phòng.

| Lệnh hoặc tình trạng | Cách xử lý TopCV |
| --- | --- |
| Quét tất cả, website chạy bình thường | Chỉ quét website TopCV, các nguồn Gmail khác vẫn chạy |
| Quét tất cả, website báo 403, trang xác minh, 429 hoặc đang chờ | Đọc Gmail TopCV nếu đã bật và kết nối |
| Quét tất cả, website TopCV tắt | Đọc Gmail TopCV nếu đã bật |
| `pnpm agent --email-only` | Kiểm tra các nguồn Gmail đã bật ngay cả khi website hoạt động |
| `pnpm agent --boards-only` | Chỉ chạy website, giữ nguyên [thời gian chờ](job-boards.md#topcv) |

### Lọc trùng và kiểm tra

- Chỉ nhận thư từ miền `topcv.vn` hoặc miền con đã qua kiểm tra DMARC. Đọc URL chi tiết dạng `https://www.topcv.vn/viec-lam/<slug>/<id>.html` hoặc miền không có www. Không mở link chuyển hướng. Thư có định dạng khác có thể không cho kết quả.
- Website và Gmail dùng chung mã số tin, kể cả khi khác slug hoặc tham số theo dõi. Thư thiếu JD chỉ tạo link chờ. Nếu website trả về cùng tin khi quét lại, JD trực tiếp thay thế bản email và loại link khỏi hàng chờ. Thư đến sau không ghi đè JD website đã xác minh. JD đã biết giữ kết quả Codex khi nội dung và hồ sơ không đổi. Hai mã khác nhau vẫn là hai tin.
- Dùng `node --test apps/worker/topcv.test.js` để kiểm tra lỗi, quay lại website, lọc trùng và phân quyền. Khi thử trực tiếp, trang tìm kiếm trả về 403 Cloudflare và Gmail không có thư TopCV trong 30 ngày. Việc tách JD đã kiểm tra bằng thư tổng hợp, chưa kiểm chứng mẫu thư thực nhận.

## Đọc kết quả

- `days` từ 1 đến 365, mặc định 30, áp dụng lần đầu của từng tài khoản và nguồn. Các lần sau dùng mốc SQLite, chồng lấn một giờ. Thay đổi days không đặt lại mốc đã lưu.
- `limit` từ 1 đến 50, mặc định 10 thư mỗi nguồn mỗi lượt. Worker tìm bằng [messages.list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list), bỏ spam, thùng rác và một số tiêu đề xác thực. Khi có `more available`, bấm quét tiếp để đọc trang kế tiếp. ID thư đã xử lý được băm và ghi cùng kết quả trong một giao dịch.
- Worker kiểm tra miền người gửi và kết quả DMARC của Gmail. Chỉ nhận URL HTTPS chi tiết thuộc nguồn tương ứng. Bỏ query và fragment, không mở link theo dõi, ảnh hay tệp đính kèm. Một thư có thể chứa nhiều tin. Cùng nguồn và mã việc chỉ có một bản ghi. Thư cũ không thay thế JD từ thư mới hơn.
- `pendingLinks` có link và tiêu đề nếu đọc được. Tin thiếu JD không được chấm điểm hay đồng bộ. JD đầy đủ cần JobPosting JSON-LD hoặc khối văn bản theo thứ tự vị trí, công ty, địa điểm, mô tả, yêu cầu và link. Xem [mẫu test](../apps/worker/alerts.test.js). Thư chỉ chứa nút chuyển hướng có thể cho kết quả rỗng.
- `match: true` cho phép xử lý JD còn hạn bằng Codex CLI với hồ sơ hiện hành. Kiểm tra nội dung trước khi bật. Worker lọc URL và email trong JD nhưng văn bản tự do vẫn có thể chứa dữ liệu cá nhân. `sync: true` yêu cầu matching, Desktop đã ghép máy và API giao thức 2 trả về `emailListings: true`. Triển khai API trước Desktop. Dashboard gắn nhãn Job Alert cho nguồn tương ứng. M11 dùng bảng tin website hiện có trên D1.
- SQLite lưu dữ liệu tin và mốc quét cục bộ. Client và refresh token dùng Windows DPAPI trong `data/`. Không đưa thư gốc, token hoặc file cấu hình cá nhân lên Git hay D1. Dùng workspace riêng nếu đổi người dùng vì danh sách việc được chia sẻ trong cùng workspace.

## Bổ sung JD từ nhà tuyển dụng

Mặc định `feeds` rỗng. Chỉ thêm ánh xạ đã xác minh cùng vị trí và được phép sử dụng. Mỗi phần tử khai báo mã tin nguồn, tên công ty và URL chi tiết [Greenhouse](https://developers.greenhouse.io/job-board.html). Ví dụ giả định dưới đây cần thay toàn bộ giá trị.

```json
{ "provider": "linkedin", "id": "123456789", "employer": "Example", "url": "https://boards-api.greenhouse.io/v1/boards/example/jobs/1234" }
```

Chỉ truy vấn với tin đang chờ có tiêu đề. Kiểm tra mã Greenhouse, tên công ty đã cấu hình và tiêu đề từ thư. Từ chối chuyển hướng. Không suy ra hai vị trí giống nhau chỉ từ tên công ty. Gộp liên nguồn thuộc M12.

## Kiểm tra và ngắt kết nối

- Chạy `node --test apps/worker/alerts.test.js` với thư tổng hợp. Dùng `pnpm email:inspect "data/alert.eml"` để kiểm tra thư gốc xuất từ Gmail trên máy, không ghi SQLite. Thư chuyển tiếp có thể mất dấu xác thực. Không chia sẻ file hoặc log chứa dữ liệu riêng.
- Nếu báo lỗi đọc, kiểm tra mạng, Gmail API, tài khoản thử nghiệm và kết nối lại. `status` chỉ kiểm tra file cục bộ. [Token ở chế độ Testing có thể hết hạn sau bảy ngày](https://developers.google.com/identity/protocols/oauth2#expiration).
- `pnpm gmail disconnect` hoặc Forget Gmail locally xóa refresh token cục bộ. Muốn thu hồi quyền tại Google, mở [kết nối tài khoản](https://myaccount.google.com/connections). Lịch sử công việc vẫn còn.
- Kiểm thử M11 đã xác minh OAuth và truy vấn Gmail thật. Hộp thư thử không có thông báo phù hợp. Với thư tổng hợp gồm hai link, Codex xử lý một JD, một link chờ và lần quét thứ hai không gọi lại Codex. Chưa đo được độ chính xác trên email thực nhận hay kiểm thử feed đối tác thực tế.
