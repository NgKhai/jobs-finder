# Bảo mật và quyền riêng tư

Xem [hướng dẫn M6](cloud-agent.md) để tra cứu hành vi đã triển khai, giới hạn, API và kiểm thử. Chương này bao gồm cả kế hoạch dài hạn.

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
[Đăng nhập M3](cloud-setup.md) dùng Google OpenID Connect, PKCE, cookie host-only và session D1. Xem [migration quyền truy cập](../packages/database/migrations/0003_access.sql) và [kiểm thử ranh giới tài khoản](../apps/api/scripts/access.test.ts). Agent và pairing thuộc các mốc sau.

## Danh tính và phân quyền

- Google OAuth với danh sách mời. Dùng luồng đăng nhập có xác thực danh tính, kiểm tra state, nonce, issuer, audience, thời hạn và email đã xác minh. Ràng buộc tài khoản bằng Google sub sau lần chấp nhận đầu. Từ chối email ngoài danh sách. Khi thu hồi quyền, hủy cả session và credential liên quan.
- Cookie phiên HttpOnly, Secure ở môi trường HTTPS, SameSite phù hợp. Kiểm tra Origin và chống CSRF cho yêu cầu thay đổi dữ liệu. Callback riêng cho từng môi trường. Không lưu token phiên trong localStorage.
- API suy ra user từ session hoặc device credential. Kiểm tra quyền trên từng tài nguyên gồm file, source, command và job. Không chia sẻ CV, phản hồi, job match, đơn hoặc nội dung nhóm riêng qua vùng chung.
- Pairing yêu cầu người dùng đăng nhập xác nhận trên web. Mã ngẫu nhiên dùng một lần, đề xuất hết hạn sau 5 phút. Giới hạn số lần thử và ràng buộc với bí mật của thiết bị. Chỉ lưu hash phía server. Giữ credential agent trong kho bảo mật hệ điều hành, có thể thu hồi.
- Tài khoản Facebook riêng, chỉ thu thập nội dung được phép. Phiên Edge và Codex ở local. Không sao chép cookie lên cloud. Khi cần đăng nhập, yêu cầu thao tác trực tiếp.

## Dữ liệu không tin cậy

Bài đăng, JD tải lên và phản hồi model đều có thể chứa chỉ dẫn độc hại. Chỉ xử lý như dữ liệu. Không cho nội dung thay đổi quyền, bật công cụ, chạy lệnh hay tự gửi hồ sơ. Không truyền cookie, thư mục Edge hoặc toàn bộ repo vào prompt. Lọc thông tin liên hệ phổ biến trước khi gửi, giải thích rõ đây không phải ẩn danh tuyệt đối.

Render text an toàn, kiểm tra scheme link và mở nguồn ngoài trong browser. Không nhận đường dẫn shell từ frontend. Giới hạn nguồn desktop bằng allowlist connector. Khi mở rộng nhập URL, kiểm tra đích và redirect, chặn địa chỉ nội bộ. Giới hạn loại, kích thước và nội dung tài liệu tải lên. Cô lập trình xử lý PDF và LaTeX, vô hiệu hóa shell escape, giới hạn thời gian và quyền truy cập file.

## CV và gửi hồ sơ

PDF trong D1 BLOB riêng tư, tối đa 1.500.000 byte, ghi một lần qua API có CSRF. Không xuất link công khai. Mỗi lượt tải kiểm tra chủ sở hữu. Không ghi PDF vào log, cache demo hoặc artifact CI. Hạn chế quyền agent ở phạm vi đã cấp. Dữ liệu cá nhân trong CV không được dùng làm dữ liệu mẫu.

Khi triển khai gửi hồ sơ, quyền gửi thư tách khỏi đăng nhập. Mặc định Assisted có preview. Trước khi gửi, xác minh job, nguồn, địa chỉ nhận, CV version, nội dung, thời hạn phê duyệt và khóa chống gửi lặp. Nếu gửi xong nhưng thiếu xác nhận, ghi trạng thái cần đối soát. Không retry mù. V1 không xếp hàng gửi hồ sơ thật.

## Checklist trước release

- Kiểm thử hai tài khoản không đọc, sửa hay tải file của nhau, kể cả khi biết ID. Kiểm tra token hết hạn, mã dùng lại và thiết bị bị thu hồi.
- Demo dùng fixture tổng hợp và state riêng. Không gắn API token, gọi Codex, điều khiển máy thật hay gửi email. Không cho staging đọc binding production.
- Bỏ qua data, cấu hình cá nhân, file môi trường, bí mật Wrangler và cache build nhạy cảm trong Git. Giữ secrets trong kho quản lý riêng từng môi trường. Log theo ID và mã lỗi, tránh raw payload.
- Trước khi đưa dữ liệu thật lên cloud, kiểm tra phạm vi dữ liệu, backup, khả năng xóa và quyền truy cập. Khi lộ thiết bị, revoke, kết thúc phiên liên quan, kiểm tra audit và xoay credential bị ảnh hưởng.
