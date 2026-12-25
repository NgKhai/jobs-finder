# Milestone 2 · Discover trên máy cá nhân

[Trang chủ](../README.md) · [Dữ liệu đầu vào](migration.md) · [Lộ trình](roadmap.md)

Từ M3, [đăng nhập cloud](cloud-setup.md) tách riêng với dev. Demo hiển thị 5 tin mẫu đóng gói sẵn ở frontend. Các lệnh nhập bên dưới chỉ dành cho localhost.

## Dùng thử

Chạy `pnpm dev` từ thư mục gốc. Mở [Discover](http://localhost:5173/app/discover). Nhãn **Sample data** chỉ bộ dữ liệu giả có 27 vị trí, hai nguồn cho cùng một bài và một bài tuyển hai vị trí. Khi đã nhập báo cáo riêng, **Local data** xác nhận API đang đọc bản nhập gần nhất được kích hoạt. Đường dẫn [Demo](http://localhost:5173/demo) chỉ dùng 5 tin mẫu trong trình duyệt. Không chia sẻ cổng dev qua mạng hay tunnel. Trên cloud, [đăng nhập và phân quyền](cloud-setup.md) có từ M3. Xem [quản lý từng vị trí](workspace.md) cho các thao tác ghi M4.

Trên desktop, chọn một dòng để xem chi tiết bên phải. Trên điện thoại, chạm vào dòng rồi dùng nút quay lại. Điểm và giải thích thuộc về từng vị trí. Các vị trí cùng một bài dùng chung nội dung JD và danh sách nguồn. Mở từng link Facebook bằng trình duyệt của bạn để kiểm tra thời hạn và điều kiện. Ngày hiển thị là lúc worker thấy bài lần đầu. Facebook có thể yêu cầu đăng nhập hoặc quyền vào nhóm.

## Nhập báo cáo hiện có

Dừng worker và dev server. Chạy tại root với Node 24.13+ trong nhánh 24. Dùng đúng hồ sơ và cấu hình nhóm của lần phân tích. Cần bộ báo cáo đầy đủ, kể cả bài không tuyển dụng. Nếu thiếu file hoặc số liệu sai, sửa bộ đầu vào trước khi nhập. Không tự chạy lại AI để bù dữ liệu.

```powershell
pnpm db:migrate
pnpm db:seed
pnpm db:import --dry-run
pnpm db:import --apply
pnpm db:import --apply
pnpm dev
```

- `db:import` mặc định chỉ đọc. [Bước đối soát](../apps/api/scripts/snapshot.ts) kiểm tra tên file, ID Facebook, nguồn, thời điểm, nội dung đã chuẩn hóa, vai trò, tổng số và phân loại. Khi có mâu thuẫn, cả đợt dừng trước khi ghi. Không bỏ âm thầm bài lỗi. Log usage và quota là tùy chọn. Cache chỉ được nhập khi khóa hiện tại và kết quả khớp.
- `--apply` sao lưu tệp đầu vào đã đọc và manifest SHA-256 dưới `data/backups/<snapshot>/`. Không sao chép phiên Edge hay PDF. Giữ thư mục này riêng tư. ID snapshot phụ thuộc phiên bản định dạng, phạm vi và hash từng tệp, kể cả log. Thay đổi đầu vào tạo bản mới đầy đủ và tốn thêm dung lượng. Giữ lịch sử để có thể quay lui.
- SQLite `data/foundation.sqlite` lưu toàn bộ bài, nội dung, hồ sơ, cấu hình, cache và lịch sử trong một transaction. D1 **local** lưu danh mục nhóm, nội dung tuyển dụng, các URL tương ứng, vị trí và điểm. Mỗi vị trí có ID từ nội dung, tên chuẩn hóa và số thứ tự khi trùng tên. Một batch D1 ghi dữ liệu và đổi con trỏ `discover_heads`. Không đồng bộ cloud, đăng nhập Facebook, gọi Codex hay gửi thông báo.
- [Chương trình nhập](../apps/api/scripts/import-data.ts) kiểm tra số vị trí, nguồn, liên kết và điểm. Nếu D1 lỗi sau khi SQLite đã commit, checkpoint còn ở `local`. Sửa lỗi rồi chạy lại với cùng đầu vào để hoàn tất `published`. Lần chạy lặp bình thường trả `staged: false` và `published: false`. Worker vẫn dùng JSON. Sau lần scan mới cần nhập lại để cập nhật web.
- Quay lui bằng cách bảo toàn các tệp hiện tại, khôi phục đúng bộ đầu vào từ bản sao trước theo đường dẫn trong manifest, kể cả danh sách post, log và cache tương ứng. Chạy dry-run và kiểm tra ID khớp trước khi apply. Với bản đã tồn tại, chỉ con trỏ D1 chuyển về bản đó. Có thể chạy riêng `pnpm --filter @jobs/api fixture` và `pnpm dev:web` ở hai terminal để tạm dùng dữ liệu mẫu mà vẫn giữ kho cá nhân.

## API đọc tại localhost

| Endpoint | Kết quả |
|---|---|
| `GET /api/v1/jobs` | `dataset`, `snapshot`, `total`, `items` và `nextCursor` |
| `GET /api/v1/jobs/:id` | Thông tin vị trí, `reason`, `body`, mọi `sources` và các vị trí `related` |

[Contract Zod](../packages/contracts/src/discover.ts) áp dụng cho cả client và API. Ví dụ [truy vấn nhóm Strong](http://127.0.0.1:8787/api/v1/jobs?view=all&fit=strong).

- `view=recommended` mặc định gồm Strong và Review đủ thông tin. `all` giữ toàn bộ. `needs-info` lấy các vị trí thiếu thông tin. Quy ước tạm ở M2 đánh dấu tên “Chưa rõ vị trí” hoặc đồng thời thiếu kinh nghiệm, địa điểm và một trong hai điều kiện là thiếu kỹ năng hoặc bài dưới 180 ký tự. Điểm, nhãn và lý do của worker vẫn nguyên vẹn.
- `q` tối đa 120 ký tự, tìm chuỗi con không phân biệt hoa thường và dấu trong tiêu đề, kỹ năng, địa điểm, nội dung. API cho lọc `fit` và `priority` theo contract. `sort=priority` ưu tiên nhóm nghề theo [thứ tự đã chốt](../packages/shared/src/index.ts), đưa Low xuống cuối rồi dùng điểm giảm dần trong mỗi nhóm. `score` và `newest` sắp theo điểm hoặc lần đầu thấy bài. ID dùng để phân thứ tự khi bằng nhau.
- `limit` từ 1 đến 100, mặc định 20. Truyền nguyên `nextCursor` vào `cursor` cho trang sau và giữ bộ lọc. Đổi bộ lọc thì bỏ cursor. Lỗi 400 khi query sai, 404 khi vị trí không tồn tại hoặc route bị khóa, 409 khi snapshot đã đổi, 503 khi chưa seed. Route chỉ bật khi chạy local với biến `DISCOVER` do script dev hoặc fixture truyền vào.

## Đối soát

Bộ gốc có 401 URL và 338 nội dung, gồm 298 nội dung tuyển dụng với 358 URL. Có 472 vị trí, 472 liên kết nội dung và 472 kết quả match. 338 mục cache khớp. Trong 27 vị trí Strong hoặc Review, 2 nằm trong số 11 vị trí thiếu thông tin. Danh sách đề xuất còn **25 vị trí**. Đây là số vị trí sau lọc, khác chỉ số 25 bài đạt ngưỡng theo báo cáo gốc.

CI chạy `pnpm test:e2e` với fixture dù máy có dữ liệu riêng. Sau khi nhập đúng bộ 401 bài, dừng dev server rồi chạy riêng bài kiểm tra bên dưới. Test duyệt tất cả trang, kiểm tra ID không lặp, số lượng theo nhãn và chi tiết vị trí đầu tiên trên Edge. Không chia sẻ báo cáo lỗi từ lần chạy riêng.

```powershell
$env:CHECK_LOCAL_SNAPSHOT = '1'
try { pnpm test:e2e } finally { Remove-Item Env:CHECK_LOCAL_SNAPSHOT }
```
