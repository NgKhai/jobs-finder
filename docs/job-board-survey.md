# Jobs Finder – Khảo sát 7 nguồn tuyển dụng và kế hoạch tích hợp

> Tài liệu khảo sát ban đầu. Xem [hướng dẫn M9 và M10](job-boards.md) để biết phần đã triển khai và giới hạn hiện tại.

Khảo sát ngày 30/12/2026 theo đồng hồ laptop. Phạm vi là tìm tin, lấy mô tả công việc (JD), lọc trùng và đánh giá với CV khi người dùng bấm quét. Không tự nộp hồ sơ. Đây là kết quả thử đọc và đề xuất kỹ thuật, chưa phải tính năng đã bật.

## Kết luận để quyết định

Ưu tiên làm thử VietnamWorks và TopCV. Cả hai cho phép kiểm chứng cả bước tìm URL lẫn đọc JD bằng HTTP không đăng nhập trong lần thử này. Saramin có JD dễ đọc nhưng cần xác minh thêm bước tìm tin mới và quyền sử dụng. Giữ Facebook chạy độc lập. Với các nguồn còn lại, dùng thông báo chính chủ hoặc nguồn từ nhà tuyển dụng được phép truy cập. Nếu chỉ có link thì hiển thị riêng, không chấm điểm như đã có JD.

Không tìm thấy bằng chứng đủ để coi bất kỳ trang nào trong bảy trang là API tìm việc công khai miễn phí cho phép sao chép hàng loạt và chuyển toàn văn cho AI. HTTP 200 và robots.txt chỉ là tín hiệu kỹ thuật. Cần kiểm tra riêng quyền tự động tìm, lưu, xử lý với Codex và đồng bộ D1 trước khi bật từng thao tác. Các nhận xét điều khoản dưới đây nhằm quyết định cấu hình sản phẩm, không phải kết luận pháp lý.

## Thử nghiệm có thể đối chiếu

Dùng HTTP GET ẩn danh từ laptop cho các trang công khai được nêu dưới đây. Đọc JSON-LD loại JobPosting trong HTML, kể cả bên trong @graph. Tách riêng kết quả từ chỉ mục tìm kiếm vì có thể cũ. Không đăng nhập, vượt thử thách trình duyệt, gọi API nội bộ hoặc đăng ký nhận mail. Mỗi mẫu chỉ kiểm chứng đường đọc cụ thể. Hạn do nguồn công bố không bảo đảm tin vẫn nhận hồ sơ.

### 1. TopCV

- [Tìm Backend Developer tại TP.HCM](https://www.topcv.vn/tim-viec-lam-backend-developer-tai-ho-chi-minh-kl2) trả 200. Tiêu đề báo 31 kết quả, HTML có 29 URL chi tiết khác nhau sau bỏ query. Không coi đó là 29 tin khớp bộ lọc vì trang có thể kèm gợi ý.
- [VietUnion – Backend Developer (.Net)](https://www.topcv.vn/viec-lam/backend-developer-net/2335937.html) có trong danh sách. HTTP 200, JobPosting có công ty, địa điểm TP.HCM, ngày đăng 14/12/2026, hạn 13/01/2027 và mô tả. Không bắt buộc số năm, yêu cầu REST API, SQL, .NET, EF Core là điểm cộng.
- Khi đủ quyền, cấu hình từng URL tìm kiếm cố định, chỉ đọc vùng kết quả chính, tách ID 2335937, loại quảng cáo lặp và kiểm tra lại địa điểm ở chi tiết. Cần thử tiếp trang 2 và thứ tự theo ngày. Trang có nút tạo thông báo khi đăng nhập.
- [Điều khoản TopCV](https://www.topcv.vn/terms-of-service) hạn chế sao chép và khai thác nội dung. [Robots](https://www.topcv.vn/robots.txt) có các vùng riêng tư cần loại. Mặc định tắt lưu toàn văn và gửi ra ngoài nếu chưa rõ quyền.

### 2. ITviec

- [Salary Việt Nam – Software Developer ASP.NET/C#](https://itviec.com/it-jobs/software-developer-asp-net-c-english-cong-ty-tnhh-salary-viet-nam-3501) trả 403 và trang thử thách khi gọi trực tiếp. Bản chi tiết qua chỉ mục cho thấy nơi làm việc ở TP.HCM, yêu cầu ít nhất 2 năm phát triển phần mềm, nền tảng Microsoft và tiếng Anh. Xếp sau nhóm fresher.
- Trang chi tiết có đăng ký email việc tương tự. Thử thông báo theo .NET, Java, Backend và TP.HCM, trích đường dẫn chuẩn và thông tin thực có trong thư. Chưa kiểm tra email thật. Dừng adapter trực tiếp khi bị chặn, không lặp lại bằng phiên đăng nhập.
- [Điều khoản mục 2.2](https://itviec.com/blog/terms-and-conditions/) có ngoại lệ cho sử dụng cá nhân hợp lý, các cách dùng ngoài phạm vi đó cần chấp thuận bằng văn bản. Chưa xác nhận quyền thu thập định kỳ.

### 3. TopDev và Saramin

- [TopDev](https://topdev.vn/) trả 503 kèm thông báo chuyển sang [Saramin](https://saramin.vn/). Đây là trang thông báo, không phải chuyển hướng HTTP thành công. Không xây bộ đọc TopDev cũ. Giữ lịch sử tên miền cũ riêng.
- Tìm được URL qua chỉ mục rồi GET [TSB – 04 Fresher/Junior Software Developers](https://saramin.vn/viec-lam/03-fresher-junior-software-developers-20261224-00046) trả 200. JSON-LD ghi TP.HCM, đăng 24/12/2026, hạn 23/01/2027, 0–3 năm với yêu cầu riêng cho 0–1 và 1–3 năm, Java Web, SQL Server hoặc Oracle và giao tiếp tiếng Anh. Tiêu đề ghi 04 trong khi slug ghi 03. Dùng ID 20261224-00046, không suy số lượng từ URL.
- Một tin Facebook cũng nói về TSB VN, Saramin, HCM và Software Dev fresher. Nội dung không có ID trên. Gắn cờ nghi trùng, chưa tự gộp. Không coi Saramin là công ty tuyển dụng thay cho TSB.
- Có dấu hiệu hỗ trợ email theo tìm kiếm trong HTML, chưa thử nhận thư hay phân trang. [Robots](https://saramin.vn/robots.txt) hạn chế một số bot AI. [Quy chế](https://saramin.vn/ho-tro/operating-regulations) có điều khoản sở hữu nội dung. Xác nhận riêng quyền xử lý trước khi dùng Codex.

### 4. LinkedIn

- [CODE LEAP – Junior Backend Engineer NodeJS/TypeScript](https://vn.linkedin.com/jobs/view/junior-backend-engineer-nodejs-typescript-at-code-leap-4311288006) chỉ đọc được trích đoạn qua chỉ mục, có nhắc tới Effect. Không đủ để kết luận yêu cầu bắt buộc, hạn hoặc điểm khớp.
- Dùng [Job Alerts](https://www.linkedin.com/help/linkedin/answer/a511279/job-alerts-on-linkedin) theo ngày cho từng truy vấn và địa điểm. Lấy ID 4311288006 khi có link chuẩn. Nếu nhà tuyển dụng có trang tuyển dụng riêng và cho phép, ưu tiên JD gốc ở đó.
- [User Agreement §8.2](https://www.linkedin.com/legal/user-agreement) hạn chế bot và scraping. [Robots](https://www.linkedin.com/robots.txt) có hướng dẫn xin quyền. [Job Posting API](https://learn.microsoft.com/en-us/linkedin/talent/job-postings/api/overview) phục vụ đối tác đăng tin, không giải quyết tìm JD cho ứng viên. Không dùng Playwright đăng nhập để quét.

### 5. VietnamWorks

- [Sitemap tổng](https://www.vietnamworks.com/sitemap/sitemap.xml) → [jobs.xml](https://www.vietnamworks.com/sitemap/jobs.xml) trả 200, khoảng 1,8 triệu ký tự XML, có loc và lastmod. Lọc slug ngay trên máy trước khi tải chi tiết, không tải toàn bộ JD.
- [Netcompany – Software Developer (Fresher and Junior)](https://www.vietnamworks.com/software-developer-fresher-and-junior-1796972904069826777-2141328-jv) lấy từ sitemap, HTTP 200. JSON-LD ghi TP.HCM, đăng 11/12/2026, hạn 10/01/2027 theo giờ Việt Nam. Phù hợp để xem trước vì tuyển đầu sự nghiệp, yêu cầu nền tảng CNTT, có kiểm tra và phỏng vấn bằng tiếng Anh.
- Dùng ID cuối 2141328 trước -jv, bỏ dãy số trung gian. Thử độ ổn định qua hai lần quét. lastmod có thể chỉ phản ánh cập nhật trang, không lấy làm ngày đăng. Lọc slug có thể bỏ sót tiêu đề chung, cần đối chiếu bằng mẫu tìm tay.
- [Điều khoản](https://www.vietnamworks.com/terms-of-use) có ngoại lệ bản sao hợp lý cho sử dụng nội bộ cùng yêu cầu giữ thông tin sở hữu. Không suy rộng thành quyền thu thập hàng loạt hoặc gửi bên thứ ba. Tôn trọng [robots](https://www.vietnamworks.com/robots.txt), loại đường dẫn hồ sơ và ứng tuyển.

### 6. JobsGO

- [W2Solution Vietnam – Thực tập sinh .NET](https://jobsgo.vn/viec-lam/thuc-tap-sinh-net-developer-aspnet-c-30102158043.html) đọc được trang chi tiết qua công cụ tìm kiếm. TP.HCM, hạn hiển thị 13/01/2027, nhận người tốt nghiệp hoặc sắp tốt nghiệp, có C#, ASP.NET, VueJS và SQL Server. Để ở bộ lọc thực tập riêng.
- [Điều khoản ứng viên, trang 9](https://jobsgo.vn/media/pdf/dieu_khoan_su_dung_dich_vu_danh_cho_ung_vien_v2.0.pdf#page=9) hạn chế dùng robot hoặc quy trình thủ công thu thập để tái sử dụng khi chưa có chấp thuận bằng văn bản. Không bật crawler. Cần kiểm tra trong tài khoản có kênh thông báo phù hợp hay xin feed. Chưa xác nhận email đính kèm JD.

### 7. CareerViet

- [Net C# Junior Software Developer](https://careerviet.vn/vi/search-job/net-c-junior-software-developer.35B8A9BD) chỉ có trích đoạn chỉ mục cũ, TP.HCM, hướng tới người mới tốt nghiệp, C#.NET, SQL và web cơ bản. Dùng làm mẫu nhận diện, loại khỏi danh sách việc mới.
- Dùng [thông báo việc làm](https://careerviet.vn/thong-bao-viec-lam), nhận diện mã 35B8A9BD nếu link tương ứng. [Điều khoản](https://careerviet.vn/vi/jobseekers/use) giới hạn công cụ tìm kiếm bên ngoài và tái sử dụng nội dung. Chưa thử nhận thư hoặc xác nhận cách chuẩn hóa các dạng URL khác nhau.

## Kế hoạch triển khai đề xuất

### M9 – Tách nguồn khỏi Facebook và giữ tương thích

1. [agent.ts](../apps/worker/agent.ts) đang cần groups.json và chạy theo group. Giữ nguyên luồng Facebook, thêm cấu hình sources cho website, email và feed. Một nút quét chạy các nguồn được bật kể cả khi không có group. Chỉ mở Edge khi nguồn cần. Không tạo cron.
2. Chuẩn hóa hai bước discover và fetchDetail. Đầu ra có provider, externalId, canonicalUrl, discoveryChannel, title, employer, location, workMode, seniority, salary, postedAt, expiresAt, observedAt, contentHash và mức dữ liệu link, snippet hoặc full. Giá trị thiếu để null. Tách kênh phát hiện khỏi website gốc.
3. [Cloud contract](../packages/contracts/src/cloud.ts) đang kiểm tra URL group và post Facebook. [sync.ts](../apps/worker/sync.ts) còn kiểm tra danh sách group, cache và hiring. Thêm payload v2 phân loại theo nguồn, kiểm tra host và đường dẫn từng nguồn tại cả client và server. Giữ v1 và ID cũ, không biến URL job thành group giả. Triển khai server trước desktop. Với tin chỉ có link, lưu cục bộ trong khay chờ thay vì gắn nhãn hiring để lọt qua bộ lọc.
4. SQLite lưu cấu hình, trạng thái lần chạy và tin theo UNIQUE(provider, externalId). D1 nhận dữ liệu được phép đồng bộ theo chủ tài khoản. Tách bảng liên kết tin nguồn với cơ hội ứng tuyển. Một tin có thể có nhiều vị trí. Giữ trạng thái lưu, bỏ qua, đã ứng tuyển trên cơ hội khi nguồn cập nhật. Migration bổ sung, có cờ tắt từng nguồn và kiểm tra khôi phục bản sao trước triển khai.

### M10 – Thử lấy JD trực tiếp

- Ưu tiên VietnamWorks rồi TopCV, sau đó Saramin khi xác nhận kênh khám phá. Tách các quyền tìm URL, đọc chi tiết, lưu nội dung, gửi Codex và đồng bộ. Mặc định tắt thao tác chưa được xác nhận. Không cần dịch vụ trình duyệt trên cloud.
- Truy vấn ban đầu gồm Backend, Software Developer/Engineer, .NET, C#, Java, Node.js, Elixir/Phoenix tại TP.HCM hoặc remote nhận ứng viên Việt Nam. Mobile là nhóm riêng. Ưu tiên 0–2 năm. Không loại tin thiếu số năm. Không tính dự án cá nhân thành số năm kinh nghiệm chuyên nghiệp.
- Thử tối đa 10 JD mới mỗi nguồn mỗi lượt, một request đồng thời mỗi tên miền, tuân thủ giới hạn nguồn. Bỏ qua ID đã biết nếu chưa có tín hiệu thay đổi. Lưu hàng đợi còn lại khi đạt giới hạn, chỉ cập nhật mốc sau khi ghi bền vững. Dùng ETag hoặc Last-Modified nếu có. Khi tin đổi, so hash nội dung đã bỏ phần quảng cáo và thời gian tương đối.
- Đọc JobPosting trước, dự phòng DOM khi được phép. Đối chiếu tiêu đề và công ty để không lấy nhầm tin gợi ý. Không còn thấy tin trong danh sách không đồng nghĩa hết hạn. 403 hoặc CAPTCHA thì dừng nguồn, 429 theo Retry-After, 5xx thử lại hữu hạn. HTML lỗi không được ghi thành lần quét thành công không có tin.

### M11 – Bổ sung nguồn thông báo và đối tác

Xem [phạm vi triển khai và cách kiểm thử](email-alerts.md).

- Ưu tiên ITviec, LinkedIn, CareerViet. JobsGO chờ xác minh kênh. Đề xuất hộp thư riêng nhận thông báo hoặc chuyển tiếp có lọc. Kết nối một lần, chỉ xử lý thư mới khi bấm quét. Không yêu cầu quyền gửi thư, không dùng đăng nhập Google của dashboard làm quyền đọc mail.
- Mỗi thư có thể chứa nhiều tin. Chống trùng theo message ID và ID job. Không tải ảnh theo dõi, không mở tùy tiện link rút gọn. Kiểm tra tên miền và chuyển hướng, loại token cá nhân khỏi URL lưu. Không đẩy nguyên email, cookie, token hoặc hồ sơ trình duyệt lên D1.
- Khi không có JD đầy đủ, chỉ hiển thị trường thực có cùng link. Chỉ bổ sung từ feed hoặc trang nhà tuyển dụng được phép và có bằng chứng cùng vị trí. Nếu không muốn kết nối email, bỏ qua phần này, chấp nhận thiếu nguồn.

### M12 – Gộp trùng, matching và dashboard

- Cùng ID nguồn thì cập nhật tại chỗ. Khác nguồn nhưng cùng mã tuyển dụng tại công ty hoặc cùng URL ứng tuyển gốc đã xác minh thì gộp và giữ mọi link. Nếu chỉ gần giống công ty, vai trò, địa điểm, cấp bậc và thời gian thì đề xuất gộp có thể hoàn tác. Kiểm thử cặp TSB và hai vị trí khác nhau ở cùng công ty.
- Chỉ gửi JD đủ dữ liệu và đủ quyền tới Codex, coi JD là dữ liệu không đáng tin, bỏ qua mọi chỉ dẫn nằm trong JD. Dùng lại cache theo nội dung, phiên bản CV và cấu hình phân tích. Không chấm lại khi chỉ đổi URL theo dõi. Với tin hết hạn, ngừng đề xuất mới nhưng giữ lịch sử.
- Desktop hiển thị từng nguồn, lần chạy cuối, mới, trùng, cập nhật, thiếu JD, lỗi và số lượt gọi Codex. Dashboard lọc theo nguồn, hạn, kỹ năng, cấp bậc, có badge nhiều nguồn và link gốc. Tách rõ thiếu dữ liệu với không phù hợp.

### Tiêu chí nghiệm thu

- Chạy lại trên cùng dữ liệu tạo 0 bản ghi trùng và 0 lần gọi Codex mới. Thay đổi một JD chỉ cập nhật đúng tin đó. Lỗi một website không làm dừng Facebook hoặc nguồn khác. Dừng giữa lượt rồi chạy lại không mất hàng đợi.
- Dùng fixture tổng hợp cho JSON-LD đơn, mảng, @graph, hạn qua múi giờ, URL đổi slug, trang 403, thư nhiều link và bài tuyển nhiều vai trò. Đảm bảo toàn bộ test Facebook v1 vẫn qua và đồng bộ lặp không đổi trạng thái ứng tuyển.
- Đối chiếu thủ công 10 tin mỗi nguồn trực tiếp khi đủ quyền. Mục tiêu ít nhất 9/10 đúng tiêu đề, công ty, địa điểm và hạn nếu có. Không tự gộp sai trong tập kiểm thử. Thử hai lần trên staging, so số việc phù hợp mới ngoài Facebook và quota Codex trước khi bật production.
- Chưa kiểm chứng độ ổn định qua nhiều ngày, phân trang, email thực nhận, quyền dùng feed, tỷ lệ trùng hoặc quota. Không suy các chỉ số đó từ bảy mẫu trên.
