# Benchmark lịch sử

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

Bảng trên là bản tổng hợp tại thời điểm thử nghiệm. Các bộ phân tích cũ đã được gỡ khỏi worker. Dữ liệu, liên kết bài gốc và công cụ so sánh được lưu riêng ngoài Git. Bản clone mới có thể chạy worker và kiểm thử độc lập.

[Cách xếp hạng](matching.md) · [Quay lại README](../README.md)
