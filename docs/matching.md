# Cách xếp hạng công việc

[Quay lại README](../README.md) · [Vận hành](operations.md)

## Từ bài đăng đến đề xuất

[Collector](../apps/worker/collector.js) lưu bài theo ID. [Bộ phân tích](../apps/worker/analysis.js) chuẩn hóa Unicode, khoảng trắng và chữ hoa thường, rồi gộp văn bản trùng và giữ lại các liên kết nguồn. Bài viết lại có thể được tính riêng.

[Codex](../apps/worker/codex.js) phân loại từng nội dung thành `hiring`, `seeking`, `advertisement`, `discussion` hoặc `unknown`. Một bài tuyển dụng có thể có nhiều vị trí. Khi thiếu tên vị trí, worker có thể ghi “Chưa rõ vị trí” với điểm 0 để người đọc kiểm tra lại.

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

Xem [kết quả benchmark trên 401 bài](benchmark.md).
