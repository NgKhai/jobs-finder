# Phân tích JD và đối chiếu CV

Xem [hướng dẫn M6](cloud-agent.md) để tra cứu hành vi đã triển khai, giới hạn, API và kiểm thử. Chương này bao gồm cả kế hoạch dài hạn.

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
## Từ worker hiện tại đến pipeline nhiều tầng

[Worker hiện tại](../apps/worker/codex.ts) gọi Codex CLI theo lô, phân loại và matching cùng lúc. [Hướng dẫn vận hành](operations.md) mô tả lệnh đang có. Duy trì Codex CLI đăng nhập tài khoản cá nhân làm bộ phân tích duy nhất. Không tự chuyển sang API trả phí khi gặp giới hạn.

| Tầng | Khi nào chạy | Kết quả |
|---|---|---|
| 1. Phân loại và trích xuất | Chỉ nội dung mới hoặc thay đổi đáng kể | Loại bài, từng JD, thông tin cơ bản và match ban đầu |
| 2. Phân tích thêm | Job đủ dữ liệu, qua điều kiện bắt buộc, tiềm năng cao và còn quota | Bằng chứng, thiếu sót, điều kiện cần xác nhận |
| 3. Theo yêu cầu | Người dùng bấm phân tích sâu, bổ sung JD hoặc chuẩn bị Apply | Đối chiếu cụ thể với phiên bản CV và gợi ý hành động |

Tầng là ranh giới logic. Có thể thực hiện trích xuất và match cơ bản trong cùng lệnh để giảm chi phí. Lưu riêng kết quả để đổi CV không phải đọc lại bài. Benchmark số token mỗi nội dung và tỷ lệ bỏ sót trước khi tăng số lượt CLI.

## Bốn tầng tránh trùng

1. **ID** theo platform trong phạm vi người dùng. Cập nhật liên kết nhóm và thời điểm thấy gần nhất. Chỉ xử lý lại bản bị cắt, có chỉnh sửa hoặc lỗi.
2. **Nội dung** chuẩn hóa Unicode, khoảng trắng, chữ hoa thường và phần đuôi giao diện. Giữ bản gốc để đối chiếu, lưu version thuật toán hash. Bài đăng chéo cùng nội dung thêm nguồn.
3. **Vị trí** đối chiếu công ty, chức danh, cấp bậc, địa điểm, công nghệ, loại hợp đồng, người liên hệ, URL ứng tuyển và thời gian. ID tuyển dụng đáng tin cậy là bằng chứng mạnh. Nếu chưa chắc, đánh dấu Possible duplicate và giữ hai bản. Không gộp chỉ vì cùng title.
4. **Phân tích** cache trích xuất theo nội dung, model, prompt và schema. Cache matching thêm JD revision, CV version và preferences ảnh hưởng đến suy luận. Đổi bộ lọc hoặc thứ tự đơn giản chỉ xếp lại. Cache tách theo người dùng.

## Chất lượng và thứ hạng

Dữ liệu đầu vào là văn bản không tin cậy. Chỉ yêu cầu JSON có schema. Kiểm tra ID mỗi bài xuất hiện đúng một lần, category, title, priority, reason và score nguyên 0–100. Lỗi từng bài được thử lại có giới hạn. Không ghi kết quả lỗi đè bản hợp lệ. Một bài nhiều vị trí cần đối chiếu từng vị trí thay vì lấy vị trí đầu tiên.

- `score` phản ánh kỹ năng và kinh nghiệm. Nêu rõ kinh nghiệm production, thực tập và dự án cá nhân. Không dùng kỹ năng có thể học để khẳng định đã có kinh nghiệm.
- `completeness` phản ánh mức đầy đủ của JD. `confidence` thể hiện độ chắc chắn của phân tích. Cả hai tách khỏi điểm phù hợp. Chưa có ngưỡng số được kiểm chứng, giữ null nếu chưa đo.
- Tin chỉ có hashtag hoặc không đủ thông tin về công việc để đánh giá vào **Needs More Info**. Người dùng thêm JD tạo revision mới. Không gửi cảnh báo Strong cho tin này.
- Lọc hard blockers trước, sau đó áp dụng [sáu nhóm ưu tiên](matching.md) và điểm trong nhóm. Ba nhóm đầu từ 80 có thể là Strong. Fresher, intern và relocation tối đa Review. Dưới 55 hoặc ngoài định hướng là Low. Địa điểm thiếu cần xác minh, không mặc định là HCM.
- Đối chiếu điều kiện bắt buộc với ưu tiên, số tháng hợp đồng với số năm kinh nghiệm. Cho xem trích đoạn JD và dữ kiện CV hỗ trợ nhận định. Không bịa công ty, mức lương, yêu cầu hay kỹ năng.
- Ghi nhận phản hồi tùy chọn khi ẩn. Gợi ý thay đổi preferences cho người dùng duyệt. Không tự đổi tiêu chí hay huấn luyện model.

## Quota và thông báo

Giữ mốc thử nghiệm từ worker hiện tại, tối đa ba batch song song và 20 nội dung mỗi batch. Không có dữ liệu mới thì không gọi phân tích. Đo usage kể cả lô bị loại. Tổng token đo được bằng input cộng output. Không cộng thêm cached input hoặc reasoning. Lượt thiếu số liệu báo riêng.

Hiển thị mức dùng 5 giờ và tuần cùng thời điểm reset, gắn nhãn quota chung tài khoản. Không quy đổi chính xác token worker sang phần trăm quota. Khi gần hết, cảnh báo và cho phép tạm dừng theo ngưỡng cấu hình. Lưu pending khi CLI offline hoặc bị giới hạn, không dừng collector. Mỗi job mới đủ điều kiện chỉ gửi cảnh báo một lần theo khóa sự kiện. Gửi tóm tắt lượt hoàn thành riêng.
