# Xếp hạng và đối chiếu kết quả

[Quay lại README](../README.md) · [Vận hành](operations.md)

## Từ bài đăng đến đề xuất

[Collector](../collector.js) lưu bài theo ID. [Bộ phân tích](../analysis.js) chuẩn hóa Unicode, khoảng trắng và chữ hoa thường, rồi gộp văn bản trùng và giữ lại các liên kết nguồn. Bài viết lại có thể được tính riêng.

[Codex](../codex.js) phân loại từng nội dung thành `hiring`, `seeking`, `advertisement`, `discussion` hoặc `unknown`. Một bài tuyển dụng có thể có nhiều vị trí. Khi thiếu tên vị trí, worker có thể ghi “Chưa rõ vị trí” với điểm 0 để người đọc kiểm tra lại.

## Thứ tự ưu tiên

Codex đánh giá từng vị trí dựa trên kỹ năng và kinh nghiệm trong CV. Các vị trí dưới 55 điểm, ngoài định hướng hoặc có yêu cầu bắt buộc không đáp ứng được xếp mức thấp. Các vị trí còn lại được xếp theo nhóm dưới đây rồi theo điểm giảm dần trong nhóm.

1. Junior Backend tại TP.HCM hoặc làm từ xa toàn thời gian.
2. Software Engineer hoặc Backend chấp nhận khoảng một năm kinh nghiệm.
3. Fullstack hoặc Mobile cấp Junior.
4. Fresher hoặc chương trình đào tạo cho người mới tốt nghiệp.
5. Thực tập.
6. Phải làm việc tại địa phương khác, kể cả khi là vị trí thuộc nhóm trên.

Ba nhóm đầu có thể đạt mức cao từ 80 điểm. Ba nhóm sau tối đa ở mức xem thêm. Điểm cao trong nhóm thực tập không đẩy bài lên trên một vị trí Junior Backend đủ điều kiện. Công tác ngắn hạn khác với chuyển nơi ở. Địa điểm chưa rõ cần được xác minh.

Ví dụ, Junior Backend ở TP.HCM đạt 86 điểm đứng trước Android Fresher đạt 88 điểm. Điểm thể hiện nhận định của model, không phải xác suất trúng tuyển.

## Benchmark lịch sử

Cùng 401 URL gồm 338 nội dung riêng biệt và 63 bản trùng. Mỗi bài được tính một lần theo vị trí đại diện.

| Chỉ số | Quy tắc | E5 | Qwen đã kiểm tra | Codex cũ | Codex theo ưu tiên |
|---|---:|---:|---:|---:|---:|
| Tin tuyển dụng | 270 | 303 | 191 | 297 | 298 |
| Phân loại đúng trên 40 bài | 36 | 38 | 24 | 40 | 40 |
| Giữ lại trong 9 tin từng chọn | 9 | 8 | 7 | 9 | 9 |
| Đề xuất nhầm trong 12 tin yêu cầu từ 4 năm | 0 | 0 | 0 | 0 | 0 |
| Tin được đề xuất | 62 | 85 | 50 | 25 | 25 |
| Phù hợp cao | 1 | 5 | 3 | 4 | 2 |

Mẫu phân loại có 36 bài tuyển dụng và 4 bài khác. Kết quả 40/40 chỉ đo nhận diện bài tuyển dụng trên mẫu nhỏ này. Nhóm 9 tin từng chọn gồm cả thực tập và công việc ngoài TP.HCM. Các phép đo chưa đánh giá đầy đủ chất lượng thứ tự đề xuất.

## Chạy lại phép so sánh

`npm run compare:codex` đọc các file dưới đây trong `data/`. Chúng được giữ riêng và không đi kèm repository.

| File | Vai trò |
|---|---|
| `baseline-401.json`, `e5-401.json`, `analysis-llm.json` | Kết quả lưu từ ba phương pháp cũ |
| `codex-v1-401.json` | Kết quả Codex trước khi đổi thứ tự ưu tiên |
| `comparison-401.json` | Nhãn mẫu và các tin từng chọn |
| `analysis-codex.json` | Kết quả mới nhất, phải khớp bộ dữ liệu gốc |

[Script so sánh](../compare.js) kiểm tra URL và nội dung, rồi ghi `data/comparison-codex.json` và `data/comparison-codex.md`. Báo cáo Markdown chứa danh sách xếp hạng, link gốc và các bài bị loại so với lần trước. Lệnh này chỉ đọc kết quả đã lưu, không gọi Codex. Nếu kho bài đã thay đổi, dùng bản lưu cùng thời điểm để so sánh.
