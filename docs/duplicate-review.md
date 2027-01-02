# M12 · Duyệt tin trùng và kiểm tra matching

## Cách dùng

Mở **Khám phá → Duyệt tin trùng**. Ở thẻ **Cần duyệt**, so sánh hai JD, ngày thu thập, địa điểm, kinh nghiệm, kỹ năng, điểm và đường dẫn gốc. Chọn **Gộp tin** khi hai bên cùng một vị trí hoặc **Giữ riêng** nếu khác nhau. Có thể tách cặp trong thẻ **Tự động**. Vào **Đã gộp** hoặc **Đã tách** để hoàn tác quyết định.

- Danh sách chọn một đại diện trong số các tin thỏa bộ lọc. Ưu tiên tin còn hạn, đủ thông tin và có công ty. Mở chi tiết để xem các link hoặc chuyển sang từng bản gốc. Ghi chú, đã đọc, đã lưu, ẩn, CV và lịch sử ứng tuyển gắn với từng bản gốc. Ẩn một bản vẫn cho phép bản khác xuất hiện.
- Lọc theo công ty (metadata nếu có), nguồn (một phần URL, ví dụ `topcv.vn`), kỹ năng, cấp bậc, hạn nộp và nhóm trùng. **Nhiều nguồn** tính theo URL bài gốc khác nhau, gồm cả nhiều bài Facebook. **Có thể trùng** chỉ tính các cặp đang chờ duyệt.
- Hạn trong 7 ngày tính từ thời điểm truy vấn. Tin hết hạn hoặc vai trò bị rút khỏi JD được loại khỏi đề xuất mặc định. Dùng bộ lọc hết hạn để xem lại. Thiếu hạn không đồng nghĩa đã hết hạn. **Thiếu thông tin** khác với điểm phù hợp thấp. Link Gmail thiếu JD nằm trong `pendingLinks` ở máy cá nhân.
- Desktop → **Recent scans**, mở một trong năm lượt gần nhất. Từng dòng ghi kết quả hoặc lý do lỗi, số mới, đã biết, trùng nội dung, cập nhật, JD đang chờ, lượt gọi Codex và cache. Một batch có thể chứa nhiều nguồn nên không cộng các dòng để tính quota. Cache đếm nội dung được ghi với kết quả sẵn có, tách khỏi tin đã biết không cần ghi lại. Dấu gạch ngang là dữ liệu lịch sử chưa được đo.

## Quy tắc và lưu trữ

1. Nguồn trực tiếp và Gmail dùng cùng khóa nhà cung cấp và ID tin. Với JD một vai trò, sửa nội dung giữ nguyên ID job. Tin nhiều vai trò phân biệt theo tiêu đề chuẩn hóa và thứ tự. Facebook tiếp tục dùng hash nội dung và vai trò, các bài cùng nội dung giữ nhiều liên kết.
2. Chỉ tự gộp khi có mã tuyển dụng cùng doanh nghiệp (owner của identifier khớp hiringOrganization) hoặc cùng URL việc làm Greenhouse đã ánh xạ qua feed xác minh. Cần vai trò tương thích, một vai trò mỗi tin và không có mâu thuẫn về công ty, mã, cấp bậc hoặc địa điểm. Không suy ra mã doanh nghiệp từ ID của sàn. Dữ liệu cũ không tự có thêm định danh nếu chưa đọc lại JD.
3. Nội dung giống nhau hoặc tiêu đề chuẩn hóa, công ty, địa điểm và thời gian gần nhau (45 ngày) tạo đề xuất. Khi chỉ tìm thấy tên công ty trong phần đầu bài Facebook, cần thêm kỹ năng chung. Trường hợp TSB có hai dải kinh nghiệm cần đọc từng JD. Sau khi chọn một vai trò, vai trò còn lại cùng tin không được gộp theo dây chuyền.
4. Migration D1 `0009_duplicate_review.sql` thêm view liên kết và nhật ký `merge_history` theo người dùng, snapshot và cặp ID. GET/POST `/api/v1/duplicates` dùng phiên dashboard. Ghi yêu cầu CSRF, snapshot, left, right, revision và action (merge, separate, undo). Revision cũ trả 409. Không xóa job khi gộp. Quyết định không chuyển sang snapshot mới. Báo cáo Desktop là kết quả trước khi áp dụng quyết định trên dashboard.
5. So sánh trùng chạy cục bộ hoặc trong Worker API, không gọi LLM. Hàng đợi Codex dùng quyền matching từng nguồn, JD đã kiểm tra và còn hạn. Khóa cache chứa model, schema, prompt theo hồ sơ và nội dung đã ẩn URL, email, điện thoại. JD là dữ liệu không tin cậy. Không làm theo chỉ dẫn trong JD. Không đổi phiên bản prompt chỉ để gộp tin.

## Kiểm thử trước khi phát hành

Chạy `pnpm db:migrate`, `pnpm db:seed` trên môi trường fixture, `pnpm test` và `pnpm test:e2e`. Kiểm thử D1 tạm trong cloud.test.ts gồm cập nhật, gộp tự động, xung đột phiên bản, tách, hoàn tác, gộp thủ công và hạn nộp. Worker có fixture nhiều vai trò, URL theo dõi, cache và thay đổi một JD.

Đối với dữ liệu cá nhân, dùng SQLite backup khi Desktop đang chạy, thao tác trên bản sao, không đưa thư, CV, JD riêng hoặc token vào Git. Chạy lại hai lần và so sánh số bản ghi cùng hàng đợi. Trước production, kiểm tra hai lượt trên staging với dữ liệu được phép, so số việc mới ngoài Facebook và quota thực. Đối chiếu 10 tin mỗi nguồn trực tiếp khi đủ mẫu, mục tiêu ít nhất 9 đúng tiêu đề, công ty, địa điểm và hạn nếu có. Nếu chưa đủ mẫu, ghi nhận phần còn thiếu.
