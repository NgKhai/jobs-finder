# Nhập báo cáo cá nhân một lần lên D1

M4 bổ sung lệnh độc lập với GitHub Actions và `db:import`. Không cần R2. Chỉ chạy từ máy cá nhân có quyền xử lý các bài đăng. Dừng worker trước khi đối soát và giữ nguyên đầu vào đến khi hoàn tất.

## 1. Kiểm tra tại máy

```powershell
pnpm db:import:d1
```

Mặc định tương đương `--dry-run`. Lệnh đọc [cùng bộ đầu vào với Discover](discover.md), kiểm tra báo cáo, chạy các migration trong SQLite tạm, mô phỏng nhập rồi chạy lại. Không cần token, không gọi mạng, không ghi vào D1 hay SQLite đang dùng. Ghi lại mã snapshot 64 ký tự để xác nhận đúng bản. Bộ gốc có 401 bài, 358 URL tuyển dụng, 298 nội dung tuyển dụng, 472 vị trí và 472 kết quả. Lần chạy lại phải báo `alreadyActive: true`.

## 2. Xác nhận phạm vi và đích

- Chỉ tiếp tục khi chủ dữ liệu duyệt rõ việc chuyển thông tin lên Cloudflare. Nội dung gồm thống kê, tên model, nhóm có bài tuyển dụng, URL, ID bài, thời điểm, JD gốc có thể chứa thông tin liên hệ, vị trí, kỹ năng, điểm và lý do matching. Công cụ không tải lên PDF, hồ sơ riêng, cache, token, cookies, lịch sử worker, ghi chú hay preferences local.
- Triển khai M4 và migration 0004 theo [runbook](cloud-setup.md). Xác minh đăng nhập, đăng xuất và quyền đọc. Đăng nhập bằng tài khoản đích đã nhận lời mời, mở `/api/v1/me` cùng domain để đối chiếu email và user.id. Xác nhận database production và ghi lại mốc khôi phục D1 trước khi ghi.
- Trong phiên terminal riêng, cấp biến môi trường `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`, `CLOUDFLARE_API_TOKEN`, `OWNER_EMAIL` và `D1_OWNER_ID` bằng trình quản lý bí mật. Dùng token giới hạn quyền D1 trên tài khoản tương ứng. Không chuyển token Actions ra máy, không gửi qua chat, không ghi vào repo hoặc lịch sử lệnh. Thu hồi token tạm khi xong.
- Lệnh kiểm tra tên database `jobs-finder-production`, UUID, email và ID cùng khớp tài khoản đã đăng nhập và chưa bị thu hồi. Không nhận staging, không ghi đè snapshot đang hoạt động khác, không chạy CI.

## 3. Chỉ sau khi duyệt

```powershell
pnpm db:import:d1 --apply <thay-bang-ma-snapshot-da-kiem-tra>
```

Thay cả phần trong dấu ngoặc nhọn bằng mã từ bước 1. Mã thay đổi thì kiểm tra lại từ đầu. Lệnh gọi [D1 Query API](https://developers.cloudflare.com/api/d1/methods/query/) với tham số SQL, mỗi lô tối đa 20 hàng. Kiểm tra số lượng từng bảng, kiểm tra lại chủ sở hữu rồi mới kích hoạt qua user_snapshots. Mở Overview và Discover đối soát bằng chính tài khoản đó.

## Lỗi và khôi phục

Nếu mất kết nối khi nạp các bảng dữ liệu, giữ nguyên đầu vào, kiểm tra chủ sở hữu rồi chạy lại cùng mã. Các khóa duy nhất ngăn chèn lặp. Nếu mất kết nối giữa lúc tạo snapshot và ghi import_batches, lệnh dừng với UNCLAIMED_OR_OTHER_OWNER. Kiểm tra trực tiếp hai bảng cùng user_snapshots trước khi khôi phục bằng mốc D1 đã ghi. Không tự gán dữ liệu chưa rõ chủ sở hữu.

Nếu cần ngừng hiển thị ngay, trong D1 Console của production kiểm tra đúng cặp ID rồi đặt active về 0 cho đúng bản ghi trong user_snapshots. Việc này chỉ ngừng hiển thị. Nếu cần phục hồi dữ liệu, dừng ghi và đánh giá toàn bộ thay đổi từ thời điểm backup theo runbook. Sau khi ghép agent, dùng [đồng bộ M6](cloud-agent.md). Vô hiệu hóa snapshot M4 không ẩn bản làm việc M6.
