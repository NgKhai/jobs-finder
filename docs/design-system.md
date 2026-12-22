# Giao diện và trải nghiệm

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
## Nguyên tắc

Phong cách Vercel, nền đen trắng, đường viền mảnh, ưu tiên typography và khoảng trắng. Dùng Geist Sans cho nội dung, Geist Mono cho ID, thời gian và số liệu. Không dùng gradient trang trí hoặc hiệu ứng kính. Tôn trọng Light, Dark và System. Giao diện EN mặc định, cho đổi VI. Nhận xét AI mặc định tiếng Việt. Giữ ngôn ngữ gốc của JD.

| Token | Light | Dark |
|---|---|---|
| Nền | #FFFFFF | #000000 |
| Nền phụ | #FAFAFA | #0A0A0A |
| Viền | #EAEAEA | #262626 |
| Chữ chính và nút chính | #171717 | #EDEDED |
| Chữ phụ | #666666 | #A1A1A1 |

Màu trạng thái đi kèm nhãn hoặc icon. Kiểm tra tương phản, focus rõ, thao tác bàn phím, giảm chuyển động và nội dung tiếng Việt dài. Dùng chung token và component cho web và Tauri.

## Điều hướng

| Route | Trải nghiệm |
|---|---|
| / | Landing page sau khi dashboard hoạt động. Giới thiệu, luồng sản phẩm, matching mẫu, stack, GitHub, demo và installer khi có release. |
| /demo | Tương tác với dữ liệu giả. Tìm kiếm, lưu, ẩn, thử Apply, mô phỏng worker và reset. Chỉ ghi state vào trình duyệt. |
| /login | Google OAuth, thông báo chưa được mời, không tự đăng ký |
| /app/discover | Trang mặc định sau đăng nhập |
| /app/overview | Job theo thời gian, cơ hội phù hợp, kỹ năng, pipeline, worker và quota |
| /app/saved | Việc đã lưu, ghi chú và bộ lọc |
| /app/applications | Danh sách đơn ở V1, Kanban và lịch sử mở rộng sau |
| /app/companies | Thông tin công ty và lịch sử ứng tuyển ở V1.1 |
| /app/resumes | Hồ sơ, phiên bản, PDF và CV đã dùng |
| /app/preferences | Kéo sắp xếp nhóm, vị trí, remote, loại hợp đồng, lương, công nghệ, hard filters, soft preferences |
| /app/sources | Thêm, sửa, bật/tắt, giới hạn quét, quét nguồn cụ thể, tình trạng phiên |
| /app/devices | Ghép mã, online, primary, standby, lần cuối kết nối, thu hồi |
| /app/activity | Lượt chạy, hàng chờ, tiến trình từng nguồn, hủy và thử lại |
| /app/usage | Token, cache, cửa sổ quota và thời điểm reset |
| /app/settings | Giao diện, ngôn ngữ, thông báo và tài khoản |

## Discover Jobs

```text
Sidebar   Search jobs, companies, skills…                  + Add Job
          Recommended | All Jobs | Needs More Info | Saved | Hidden
          Filters                      Split | Table | Cards
          ┌──────────────────┬────────────────────────────────────┐
          │ Company · score  │ Title · company · location         │
          │ Title · location │ Save · Source · Apply              │
          │ Skills · new     │ Match · completeness · confidence  │
          │ …                │ Overview | AI Analysis | Original   │
          └──────────────────┴────────────────────────────────────┘
```

- Desktop mặc định chia hai cột. Table để so sánh nhiều dòng, Card cho duyệt nhanh. Trên mobile ưu tiên Card và mở chi tiết toàn màn hình, quay lại giữ bộ lọc và vị trí cuộn. Không yêu cầu PWA.
- Tìm theo chức danh, công ty, kỹ năng. Lọc theo địa điểm, hình thức làm, cấp bậc, kinh nghiệm, lương, kỹ năng, nguồn, trạng thái, điểm, thời gian và độ đầy đủ. Cung cấp lựa chọn chưa rõ khi dữ liệu thiếu.
- Hiển thị mức phù hợp, điểm trên 100, lý do, điểm mạnh, khoảng trống, rào cản, nguồn gốc, ngày phát hiện và hạn tuyển nếu có. Cho đổi phiên bản CV, phân tích sâu, bổ sung JD và xem tất cả nguồn đăng chéo.
- J/K chọn việc kế tiếp hoặc trước, S lưu, H ẩn, O mở nguồn, A mở màn hình Apply, / tìm kiếm, Esc đóng. Tắt phím tắt khi nhập liệu. Không dùng phím tắt để gửi đơn trực tiếp.
- Thiếu JD thì gợi ý bổ sung. Không có kết quả thì cho xóa bộ lọc. Agent offline vẫn cho lưu hoặc theo dõi đơn. Tác vụ AI hiển thị queued kèm nút hủy, không hiển thị đang chạy giả.
- Khi hoàn thành, notification mở đúng runId. Thông báo dashboard và Windows cho Strong Match, hết phiên hoặc lỗi cần can thiệp. Có thể tắt thông báo chi tiết trên màn hình khóa.

## Theo dõi ứng tuyển

Dùng trạng thái Draft → Applied → Screening → Technical Test → Interview → Offer → Accepted. Hỗ trợ bỏ qua bước, Rejected, Withdrawn và No Response. Mỗi lần đổi trạng thái tạo event. Không ghi Accepted tự động. V1.1 bổ sung Kanban, lịch phỏng vấn, follow-up, mức lương kỳ vọng và thống kê phản hồi.
