# M8 · Phát hành Jobs Finder

[Roadmap](roadmap.md) · [Web](cloud-setup.md) · [Desktop](desktop-agent.md) · [Ghép thiết bị](cloud-agent.md) · [Ghi chú phát hành](release-notes.md)

## Dùng thử và đăng nhập

Trang `/` công khai. Bản xem trước dùng cùng năm bản ghi mẫu với `/demo`. Thử tìm Flutter, lưu tin, chọn trạng thái ứng tuyển rồi mở `/demo/applications`. CV Linh, các điểm số và công ty đều giả lập. Mở CV để so kỹ năng. Reset demo xóa đúng bốn khóa trình duyệt demo.saved, demo.applications, demo.theme và demo.language. Demo không gọi API, không điều khiển thiết bị. Đăng nhập từ `/login` để vào `/app/discover`. Dữ liệu thật và tệp CV vẫn cần quyền.

## Windows x64

1. Dùng [GitHub Releases](https://github.com/NgKhai/jobs-finder/releases) khi đã phát hành. Kiểm tra SHA-256 theo release notes. Tệp cài chưa ký. Chạy bằng tài khoản Windows thường. Chọn shortcut desktop ở bước cuối. Mặc định ứng dụng cài vào `%LOCALAPPDATA%\Jobs Finder`. WebView2 có thể cần mạng để cài. Node đã đóng gói. Người dùng cuối không cần pnpm hoặc Rust.
2. Mở Jobs Finder → Settings → Open workspace. Dữ liệu mặc định ở `%LOCALAPPDATA%\JobsFinder\workspace` tách khỏi chương trình. Lưu bản sao groups.example.json thành groups.json và thay nhóm mẫu bằng URL thật. Lưu data/profile.example.json thành data/profile.json và thay các trường ví dụ bằng tiêu chí của bạn. Dùng UTF-8 không BOM.
3. Cài Codex CLI có codex.exe trên PATH, chạy `codex login`, đăng nhập Facebook bằng nút Facebook login rồi đóng cửa sổ Edge riêng. Chọn Check again. Chỉ báo Facebook profile kiểm tra thư mục, phiên có thể hết hạn. Xem [ghép máy](cloud-agent.md) nếu cần dashboard. Mở app chỉ kết nối và nhận lệnh đang chờ. Find Jobs chạy một lượt. Dấu X ẩn xuống tray, Quit thoát hẳn.
4. Với kho cũ, Quit cả hai bản trước. Tạo `%LOCALAPPDATA%\JobsFinder\workspace.txt` UTF-8 không BOM, một dòng đường dẫn tuyệt đối tới thư mục chứa groups.json và data/agent.sqlite. Chỉ trỏ vào thư mục riêng tin cậy. Không chạy hai agent trên cùng kho. Nếu đổi vị trí, cập nhật đường dẫn trước khi mở lại. Đổi tên file trỏ để quay về mặc định. Không chép device.dpapi sang máy khác.

## Sao lưu và khôi phục

Quit trước. Ví dụ PowerShell cho đường dẫn mặc định, sửa $source nếu dùng kho cũ. Dùng thư mục mới mỗi lần, trên ổ được bảo vệ. Không đưa bản sao lên GitHub.

```powershell
$app = Join-Path $env:LOCALAPPDATA 'Jobs Finder'
$source = Join-Path $env:LOCALAPPDATA 'JobsFinder\workspace'
$backup = Join-Path $env:USERPROFILE ('jobs-backup-' + (Get-Date -Format yyyyMMdd-HHmmss))
& "$app\jobs-node.exe" "$app\runtime\recovery.mjs" backup $source $backup
& "$app\jobs-node.exe" "$app\runtime\recovery.mjs" restore $backup "$backup-restored"
```

Công cụ dùng SQLite backup để lấy cả dữ liệu WAL đã commit, kiểm tra integrity, khóa ngoại, số lượt và SHA-256. Gói gồm agent.sqlite, groups.json và data/profile.json. Có thể chứa thông tin cá nhân, hàng đợi và cấu hình. Không có cookies, khóa ghép máy, báo cáo JSON hay cache ngoài DB. Nếu cần lưu các tệp này, sao lưu riêng theo [hướng dẫn agent](desktop-agent.md). Nếu lỗi, không dùng thư mục chưa kiểm tra. Kiểm tra lịch sử và tài khoản trước khi trỏ workspace.txt tới thư mục đã phục hồi. Đăng nhập và ghép lại đúng tài khoản, kiểm tra primary và outbox trước khi quét.

PDF nằm trên D1. Bản sao local của agent không khôi phục được D1. Trước deploy, lưu bookmark Time Travel từ workflow và phiên bản Worker trước. Tải riêng CV cần lưu qua Resumes và so SHA-256. Nếu cần thử phục hồi, dùng D1 thử nghiệm tách biệt, dữ liệu giả, so số bản ghi, PDF và quyền truy cập. Khi web lỗi, ưu tiên rollback Worker, giữ schema tương thích. Chỉ khôi phục DB production sau khi dừng ghi, có bản sao hiện tại, xác nhận mốc thời gian và được chủ tài khoản duyệt vì sẽ mất ghi mới. Kiểm tra lại phiên đăng nhập, máy ghép và đồng bộ sau phục hồi.

## Kiểm tra bản phát hành

- Dùng Windows x64 với Node 24, pnpm theo package.json và Rust MSVC theo [Foundation](foundation.md). Chạy `pnpm installer`. Tệp nằm trong `apps/desktop/src-tauri/target/release/bundle/nsis/`. Dùng `node apps/desktop/scripts/check-installed.mjs "C:\đường dẫn cài"` để thử sidecar offline với thư mục trắng.
- Workflow Windows x64 cài im lặng trên runner mới, kiểm tra sidecar độc lập và lưu EXE cùng SHA256SUMS. Kiểm tra thêm UI trên Windows sạch, thiết lập lần đầu, tray, Quit, mở lại, shortcut, gỡ và nâng cấp. Bản cũ cần được thoát hẳn. Nếu lỗi, Quit, gỡ chương trình, cài lại bản tốt trước đó hoặc quay về chạy từ repo và dùng kho tương thích. Không hạ schema trên kho gốc.
- Kiểm tra [ngân sách](deployment.md), Usage của Workers, D1, Actions và quota Codex. Mục tiêu không phát sinh phí ngoài gói hiện có. Kiểm tra số request, CPU, đọc/ghi và dung lượng cả staging lẫn production, gồm PDF tối đa 1,5 MB mỗi phiên bản. Demo không dùng Codex. Dừng phát hành nếu dự toán vượt ngân sách. Không tự nâng gói.
- Khi cả hai CI xanh và được duyệt, merge, phát hành web theo [runbook](cloud-setup.md), thử lại landing, demo và đăng nhập. Sau khi duyệt bản phát hành Windows, đẩy tag v1.0.0 trên đúng commit main. Workflow tạo GitHub Release **nháp**. Kiểm tra artifact, checksum, giới hạn và release notes trước khi công bố. Chạy workflow thủ công chỉ tạo artifact. Không cần cấp secret Cloudflare cho Windows.
