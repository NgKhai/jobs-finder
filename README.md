# Jobs Finder

Tìm việc từ nhóm Facebook, TopCV, VietnamWorks và Saramin, gộp bài đăng trùng và đối chiếu từng vị trí với CV bằng Codex CLI. Monorepo dùng pnpm Workspaces và Turborepo.

[Hướng dẫn Foundation](docs/foundation.md) · [Vận hành worker](docs/operations.md) · [Tài liệu thiết kế](docs/README.md) · [Roadmap](docs/roadmap.md)

## Duyệt tin trùng

Trên dashboard, mở **Duyệt tin trùng** để so sánh JD, gộp hoặc tách và hoàn tác. Bộ lọc bổ sung công ty, hạn nộp và trạng thái trùng. Desktop có thống kê từng nguồn trong **Recent scans**. Khi nâng cấp, áp dụng migration D1 `0009` trước API mới. Xem [hướng dẫn M12](docs/duplicate-review.md).

## TopCV khi gặp HTTP 403

Worker tạm dừng truy cập TopCV trong 6 giờ khi gặp 403 hoặc trang xác minh. Các nguồn khác tiếp tục chạy. Để dùng [TopCV Job Alert dự phòng](docs/email-alerts.md#topcv), cập nhật Desktop trước rồi thêm `"topcv"` vào `providers` trong `email.json`. Quét tất cả sẽ dùng Gmail khi website bị chặn. Hai kênh dùng chung mã tin TopCV.

## Milestone 11 · Job Alert qua Gmail

- [Kết nối Gmail và thử thư mẫu](docs/email-alerts.md) · [Cấu hình mẫu](email.example.json)
- Trên Windows, nhập OAuth client Desktop bằng `pnpm gmail import <file>` rồi chạy `pnpm gmail connect`. Quyền đọc Gmail độc lập với đăng nhập dashboard.
- Tạo `email.json` từ mẫu, chọn nguồn và bật `enabled`. Chạy `pnpm agent --email-only` hoặc quét cùng các nguồn khác từ Desktop. Chỉ chạy khi có lệnh.
- Tin thiếu JD nằm ở `pendingLinks` trong báo cáo local. Matching và đồng bộ dữ liệu từ email mặc định tắt. Worker không gửi thư hay nộp CV.

## Milestone 9 và 10 · Nguồn tuyển dụng trực tiếp

[Hướng dẫn cấu hình và đồng bộ](docs/job-boards.md) · [Khảo sát 7 website](docs/job-board-survey.md)

- Tạo `boards.json` từ [mẫu](boards.example.json). Ba nguồn mặc định tắt. Bật từng quyền theo phạm vi được phép. Cấu hình và dữ liệu cá nhân nằm ngoài Git.
- Chạy `pnpm agent --boards-only` để quét website hoặc `pnpm agent` để quét cả nhóm Facebook đã cấu hình. Desktop dùng cùng agent. Không cần Edge cho website.
- Dùng `data/profile.json` cho CLI. Mở `data/agent-report.json` xem kết quả và link đang chờ. Chỉ Desktop đã ghép máy và API hỗ trợ giao thức 2 mới đồng bộ tin website khi cho phép.
- Cần cập nhật API và Desktop để dùng chức năng mới. Bộ cài v1.0.0 trước đây chỉ hỗ trợ Facebook.

## Milestone 8 · Phát hành Windows x64 và demo

[Hướng dẫn cài đặt, backup và rollback](docs/release.md) · [Ghi chú 1.0.0](docs/release-notes.md) · [GitHub Releases](https://github.com/NgKhai/jobs-finder/releases)

- Trang chủ ở `/`, đăng nhập ở `/login`, dashboard ở `/app/discover`. Vào `/demo` để thử lọc việc, xem CV mẫu, lưu tin, đổi trạng thái đơn và Reset demo. Không dùng tài khoản thật trong demo.
- Trên Windows x64, chạy `pnpm installer` sau khi chuẩn bị [toolchain](docs/desktop-agent.md). Bộ cài NSIS nằm trong `apps/desktop/src-tauri/target/release/bundle/nsis/`. Có Node đi kèm. Cần Edge, WebView2 và Codex CLI đã đăng nhập.
- Bản cài dùng thư mục riêng trong LocalAppData. Nếu đã có dữ liệu từ repo, xem hướng dẫn workspace.txt trước khi quét để dùng lại SQLite và phiên Edge. Quit ứng dụng trước khi sao lưu hoặc cập nhật.
- Workflow [Windows x64](.github/workflows/windows.yml) kiểm tra bản cài và tạo artifact. Chỉ đẩy tag v1.0.0 khi đã duyệt release. Deploy web vẫn qua workflow riêng.

## Milestone 7 · CV và đơn ứng tuyển

[Quản lý CV, tệp PDF và đơn ứng tuyển](docs/resumes-applications.md)

- **Resumes** tạo hồ sơ từ dữ liệu agent hoặc nhập tay, lưu từng phiên bản và đính kèm một PDF riêng tư tối đa 1,5 MB trên D1. Có thể chọn mặc định cho Apply hoặc chủ động cập nhật hồ sơ matching.
- Chọn **Apply** hoặc nhấn **A** khi xem một vị trí. Lưu nháp, tự gửi qua nguồn gốc rồi xác nhận ngày gửi và CV đã dùng. Ứng dụng cảnh báo khi trùng đơn.
- **Applications** lọc theo trạng thái và phiên bản CV, lưu ghi chú và lịch sử. Không gửi hồ sơ tự động.

Chạy `pnpm db:migrate` trước khi dùng bản mới trên máy. M7 dùng D1 BLOB, không cần R2 hay thiết lập thanh toán mới.

## Milestone 6 · Đồng bộ agent và dashboard

[Ghép máy, kiểm tra đồng bộ và xử lý lỗi](docs/cloud-agent.md)

Sau khi phát hành API M6, vào **Settings → Get pairing code** trên Windows, nhập mã ở **Devices** trên web rồi kiểm tra tài khoản và chọn **Confirm and sync** trên laptop. Máy chưa ghép vẫn dùng được ở chế độ local. Dùng một thư mục làm việc riêng cho mỗi tài khoản.

- Quản lý nhóm ở **Sources**, kiểm tra máy chính, hồ sơ và ngưỡng quota ở **Devices**.
- Yêu cầu quét một lần, xử lý bài chờ hoặc phân tích sâu JD. Xem tiến độ, hủy lệnh chờ và mở kết quả theo lượt ở **Activity**. Mở ứng dụng không tự quét Facebook.
- **AI Usage** hiển thị token và quota Codex. **Notifications** hiển thị cảnh báo và kết quả. Phiên Facebook và đăng nhập Codex ở lại máy.

Đối soát bằng D1 tạm trên máy với 670 bài cho 600 URL tuyển dụng, 491 nội dung duy nhất và 750 vị trí. Lần gửi lại sau mất phản hồi không tạo bản sao. Xem [cách chạy lại kiểm thử](docs/cloud-agent.md#kiểm-thử-và-phát-hành).

## Milestone 5 · Jobs Finder trên Windows

[Hướng dẫn Desktop Agent](docs/desktop-agent.md) · [Cấu hình Facebook và hồ sơ](#worker-facebook-hiện-tại)

Sau khi cài dependency, chuẩn bị hồ sơ, đăng nhập Facebook và Codex theo hướng dẫn bên dưới, chạy trên Windows x64 có Rust MSVC, C++ Build Tools và WebView2.

```powershell
pnpm build:desktop
.\apps\desktop\src-tauri\target\debug\jobs-finder-desktop.exe
```

Giữ nguyên thư mục build cạnh ứng dụng. Mở app rồi bấm **Find Jobs** để quét một lượt. **Deep scan** mở rộng phạm vi khi feed có nhiều bài cũ. Đóng cửa sổ để thu xuống tray. **Settings → Quit** thoát hẳn. Không chạy lịch nền.

Agent lưu SQLite riêng và xuất `data/agent-report.json`. Lần đầu tự nhập kho JSON và cache hợp lệ. Chỉ agent đã ghép và có quyền primary mới đồng bộ lên D1. Có thể chạy từ repo hoặc dùng [bộ cài M8](docs/release.md).

## Milestone 4 · Dashboard cá nhân

[Hướng dẫn sử dụng](docs/workspace.md) · [Nhập một lần lên D1](docs/import-d1.md)

Discover có Split, Table, Cards, bộ lọc và phím tắt. Lưu, ẩn, đánh dấu đã đọc, ghi chú và phản hồi theo từng vị trí. Overview tổng hợp dữ liệu, Preferences quản lý ưu tiên, Settings lưu ngôn ngữ và giao diện. Dán JD tại `/app/imports` hoặc bổ sung JD trong chi tiết. Sau khi ghép máy, có thể yêu cầu agent phân tích lại.

Chạy `pnpm db:import:d1` để mô phỏng trên SQLite tạm và kiểm tra chạy lặp. Muốn ghi production phải triển khai migration 0004, xác nhận chủ sở hữu, quyền chuyển dữ liệu và đúng mã snapshot theo hướng dẫn. CI không nhập dữ liệu cá nhân.

## Milestone 3 · Đăng nhập và triển khai

Xem [hướng dẫn Cloudflare, Google và GitHub Environments](docs/cloud-setup.md) để tạo staging, cấu hình Google OAuth và xét duyệt production. Cloud yêu cầu tài khoản Google trong danh sách mời. Mỗi tài khoản chỉ đọc snapshot được gán. Staging có dữ liệu giả riêng. Production ban đầu trống. PDF chỉ được lưu trên cloud khi người dùng chủ động tải lên từ M7. Demo chạy trong trình duyệt.

`pnpm build` và `pnpm cloud:check` kiểm tra cả hai cấu hình Worker mà không deploy. Kiểm tra job `deploy` và đăng nhập trên domain thật để xác nhận phát hành.

## Chạy Discover local

Dùng Node.js 24.13+ trong nhánh 24, pnpm 12.4.2 và Windows x64. Mở PowerShell tại root repo.

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

Mở [Discover](http://localhost:5173/app/discover) để tìm kiếm, sắp xếp, xem điểm, lý do, JD gốc, các vị trí cùng bài và link nguồn. Web hỗ trợ EN/VI, Light/Dark/System và mobile. Lệnh dev chuẩn bị SQLite và D1 local, chạy Vite và Hono. Kiểm tra [health](http://127.0.0.1:8787/api/v1/health) và [API việc làm](http://127.0.0.1:8787/api/v1/jobs). Nhấn Ctrl+C để dừng.

Máy mới dùng 27 vị trí mẫu. [Demo riêng](http://localhost:5173/demo) luôn dùng 5 vị trí giả và lưu bookmark trong trình duyệt. Không cần đăng nhập để dùng dữ liệu mẫu.

### Nhập dữ liệu worker đã phân tích

Dừng worker và dev server, xem [hướng dẫn Discover](docs/discover.md) và [đầu vào](docs/migration.md). Sau khi chuẩn bị database, chạy các lệnh sau tại root.

```powershell
pnpm db:import --dry-run
pnpm db:import --apply
pnpm dev
```

Kiểm tra số liệu dry-run trước khi apply. Lệnh nhập dùng báo cáo sẵn có, không quét Facebook hoặc gọi Codex. Web local tự chọn bản nhập cá nhân nếu có. **Chỉ chạy dev trên localhost** vì chế độ này bỏ qua Google. Không chia sẻ thư mục `data/`, `.wrangler/` hoặc cổng dev.

## Kiểm tra project

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm cloud:check
pnpm db:migrate
pnpm db:seed
pnpm test:e2e
```

Bộ test trình duyệt dùng Microsoft Edge với dữ liệu mẫu. Dừng dev server trước khi chạy E2E. Build web, desktop UI và API dry-run không deploy cloud. Xem [CI](.github/workflows/ci.yml) và [các bước kiểm tra Rust](docs/foundation.md).

## Worker Facebook hiện tại

Chạy từ thư mục gốc. Cần Edge và Codex CLI đã đăng nhập. `pnpm worker:scan` quét một lượt, `pnpm worker:analyze` chỉ phân tích dữ liệu đã lưu. Các lệnh bên dưới tiếp tục dùng phiên Edge và cache trong `data/`.

**Quyền riêng tư.** Khi phân tích, worker gửi nội dung bài đã lọc một số mẫu liên hệ và thông tin trong hồ sơ kỹ năng đến Codex. Chỉ dùng dữ liệu bạn có quyền thu thập và xử lý. Giữ `data/` và `groups.json` trên máy riêng.

Chạy trong PowerShell tại thư mục dự án. Các lệnh dưới đây giữ nguyên cấu hình đã có.

```powershell
pnpm install --frozen-lockfile
codex login status
New-Item -ItemType Directory -Force data
if (!(Test-Path groups.json)) { Copy-Item groups.example.json groups.json }
if (!(Test-Path data/profile.json)) { Copy-Item profile.example.json data/profile.json }
```

1. Nếu chưa đăng nhập Codex, chạy `codex login`. Kiểm tra tài khoản có quyền dùng model được chọn trong [codex.ts](apps/worker/codex.ts).
2. Thay URL mẫu trong `groups.json`. Khi thử lần đầu, dùng một nhóm và đặt `postsPerGroup` thành 10 để giới hạn số bài thu thập.
3. Điền kỹ năng và mục tiêu trong `data/profile.json` theo [mẫu hồ sơ](profile.example.json). Worker không tự đọc CV PDF.
4. Chạy `pnpm run login`, đăng nhập Facebook trong cửa sổ Edge riêng và đóng cửa sổ khi thấy bảng tin.
5. Dùng **Find Jobs** hoặc `pnpm run agent` cho SQLite. Nếu cần duy trì luồng JSON cũ, chạy `pnpm run scan`. Xem các gợi ý đầu tiên trong terminal và mở `data/analysis-codex.json` để xem đầy đủ.

## Lệnh thường dùng

| Lệnh | Kết quả |
|---|---|
| `pnpm run usage:codex` | Xem tổng token worker và lưu mốc quota tài khoản trong `data/codex-quota.jsonl` |
| `pnpm run analyze --pilot` | 20 nội dung đầu sau lọc trùng theo thứ tự tên file, ghi `data/pilot-codex.json` |
| `pnpm run analyze` | Toàn bộ kho, ghi `data/analysis-codex.json` |
| `pnpm run scan` | Quét Facebook một lượt rồi phân tích bằng Codex |
| `pnpm start` | Quét một lượt bằng CLI JSON cũ |
| `pnpm run agent` | Chạy một lượt giống nút Find Jobs |
| `pnpm run agent --group=1 --limit=20` | Kiểm tra riêng nhóm đầu, tối đa 20 bài |
| `pnpm test` | Chạy kiểm thử với bảng tin mô phỏng bằng Edge, không cần đăng nhập Facebook |

Không chạy song song hai luồng trên cùng profile Edge. Báo cáo và số liệu token của CLI JSON tách riêng với SQLite của agent.

## Đọc báo cáo

Codex CLI là bộ phân tích duy nhất. Dùng `pnpm run analyze` để cập nhật báo cáo mà không mở Facebook. Bản cài mới chỉ cần hồ sơ, cấu hình và dữ liệu từ lượt quét của bạn. Bộ 401 bài lịch sử được lưu riêng.

- `summary` thống kê số URL, nội dung riêng biệt, bài trùng và số đề xuất theo nhóm.
- `entries[].roles[0]` là vị trí ưu tiên nhất của bài tuyển dụng. Xem các phần tử còn lại để tìm vị trí khác trong cùng bài.
- `strong` là phù hợp cao, `review` cần xem thêm, `low` là ưu tiên thấp. Kiểm tra điều kiện bắt buộc và hạn tuyển qua `sources[].url` trước khi ứng tuyển.
