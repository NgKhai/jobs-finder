# Kế hoạch nhập dữ liệu worker hiện tại

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
[Milestone 2 đã triển khai nhập local](discover.md). Xem [script nhập](../apps/api/scripts/import-data.ts) và [đối soát](../apps/api/scripts/snapshot.ts). Bộ gốc nằm ngoài Git, chỉ dùng với tài khoản chủ sở hữu. Không đưa dữ liệu gốc lên staging, demo hoặc CI.

Bảng bên dưới mô tả cả đích dài hạn. Ở M2, hồ sơ và preferences được lưu theo phiên bản trong SQLite, chưa tách thành bảng cloud. Lỗi đối soát dừng toàn bộ lượt nhập. D1 local giữ 358 URL tuyển dụng, 298 nội dung và 472 vị trí. Quy tắc thiếu thông tin đánh dấu 11 vị trí, trong đó 2 vị trí từng đạt Strong hoặc Review. Còn 25 vị trí đề xuất.

## Đầu vào và đích

| Đầu vào local | Đích | Quy tắc |
|---|---|---|
| `groups.json` | sources và cấu hình cache | Chuẩn hóa URL, giữ trạng thái nguồn, không chuyển intervalMinutes thành lịch |
| `data/posts/post-*.json` | SQLite collected_posts và contents | Bảo toàn ID, URL, group, text, firstSeenAt. publishedAt thiếu thì để null. |
| `data/profile.json` | cv_profiles, cv_versions và preferences | Tạo phiên bản ban đầu theo snapshot. Không tự tìm PDF bên ngoài project. |
| `data/analysis-codex.json` | Kết quả local, posts tuyển dụng, jobs, job_sources, job_matches trên D1 | Duyệt mọi role, không chỉ roles[0]. Bảo toàn score, priority, fit, reason, kỹ năng và location thô. |
| `data/codex-cache/` | Cache SQLite có namespace phiên bản cũ | Chỉ dùng lại khi xác minh đúng input, model, prompt và schema. Không đánh dấu cache cũ là phân tích sâu mới. |
| `data/codex-usage.jsonl` và `data/codex-quota.jsonl` | Log local và tổng hợp cloud | Không cộng hai lần token cache, reasoning hay snapshot cộng dồn. Không suy đoán usage còn thiếu. |

Không nhập `data/edge/`, credential, `data/archive/`, mẫu demo, báo cáo pilot hay thư mục thử nghiệm thiếu link. Giữ nguyên các tệp này trên máy. Chỉ đồng bộ dữ liệu tuyển dụng hợp lệ, phiên bản hồ sơ và tổng hợp đã duyệt. Không đưa 401 raw posts lên cloud theo mặc định.

## Quy trình đề xuất cho scripts/import-data.ts

1. Dừng ghi dữ liệu, sao lưu riêng và lập manifest gồm tên, hash, số lượng và version. Chạy dry-run chỉ đọc, chặn mọi gọi mạng và tạo tiến trình AI. Kiểm tra schema, link, ID, ngày giờ, phạm vi tài khoản, số nguồn và báo cáo thiếu.
2. Đọc file theo thứ tự ổn định. Dùng chuẩn hóa tương thích [analysis.js](../apps/worker/analysis.js). Tra khóa nguồn rồi nối từng `entries[].sources[]` với URL bài gốc. Ghi lỗi không khớp vào bảng cách ly, không bỏ qua âm thầm.
3. Ghi SQLite trong transaction theo lô, tạo mapping ID ổn định từ namespace, external_id, content_hash và ID vị trí tại lần import. Với title trùng trong cùng nội dung, giữ khóa riêng theo snapshot. Đừng dùng thứ tự điểm làm khóa dài hạn.
4. Ghi role thiếu tên dưới dạng thiếu dữ liệu. Không hợp nhất theo độ tương tự trong lượt nhập đầu. Khi phát hiện mâu thuẫn, giữ nguồn và đưa vào danh sách cần xem.
5. Đối soát local. Dùng fixture tương đương để kiểm thử D1 local và staging. Sau khi có quyền production, chọn rõ user đích, đồng bộ qua API bằng khóa chống lặp. Chỉ upload PDF do người dùng chọn.
6. Kiểm tra nguồn, thứ tự, CV, thông báo và số lượng. Không phát notification hàng loạt cho dữ liệu lịch sử. Chạy lại cùng manifest phải thêm 0 bản ghi nghiệp vụ và 0 lượt AI.
7. Giữ JSON gốc cho tới khi kiểm chứng khôi phục. Mọi lô có import_id, checkpoint, danh sách bản ghi đã tạo và phiên bản trước khi cập nhật. Nếu lỗi, dừng sync và đảo thay đổi của lô theo thứ tự FK, không xóa bản đã được người dùng chỉnh sửa. Có thể quay lại worker JSON trong giai đoạn chuyển tiếp.

## Bất biến của bộ 401 bài

| Phép đo tại lúc nhập | Giá trị |
|---|---:|
| URL gốc local | 401 |
| Nội dung riêng biệt | 338 |
| URL trùng nội dung bổ sung | 63 |
| Nội dung thuộc nhiều nguồn | 40 |
| Tuyển dụng | 298 |
| Quảng cáo / tìm việc / thảo luận / chưa rõ | 21 / 6 / 9 / 4 |
| Bài có nhiều vị trí | 59 |
| Vị trí trích xuất trước gộp gần giống | 472 |
| Strong / Review / Low theo vị trí | 2 / 25 / 445 |
| Strong / Review / Low theo bài tuyển | 2 / 23 / 273 |
| Vị trí thiếu địa điểm / kinh nghiệm | 35 / 99 |

**25 bài và 27 vị trí** cùng đạt Strong hoặc Review vì hai bài có hơn một vị trí đủ điều kiện. Dùng số liệu trước khi chuyển nhóm Needs More Info để xác minh tính toàn vẹn. Không suy ra số URL cloud bằng số nội dung tuyển dụng. Sau khi áp dụng quy tắc mới, báo riêng chênh lệch và lý do.
