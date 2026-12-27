# Mô hình dữ liệu D1, SQLite và R2

Xem [hướng dẫn M6](cloud-agent.md) để tra cứu hành vi đã triển khai, giới hạn, API và kiểm thử. Chương này bao gồm cả kế hoạch dài hạn.

[M4](workspace.md) dùng [migration 0004](../packages/database/migrations/0004_workspace.sql). job_states có khóa (user_id, job_id), cờ is_read, saved, hidden và notes. feedback, job_revisions và preferences lưu lịch sử riêng. user_settings lưu phiên bản hiện tại. job_imports dùng khóa nội dung theo tài khoản. import_batches đánh dấu chủ của lần nạp, user_snapshots quyết định quyền đọc. [Công cụ D1](import-d1.md) chỉ kích hoạt sau khi đối soát. Các bảng đích ở dưới mô tả cả phiên bản sau.

[Thiết kế Jobs Finder](README.md) · Kế hoạch triển khai
Xem [D1 local](../packages/database/migrations/0002_discover.sql), [SQLite](../packages/local-database/migrations/0002_snapshot.sql) và [Discover M2](discover.md) cho cấu trúc hiện hành. Phần sau mô tả thiết kế đích.

## Phạm vi M3

[Migration 0003](../packages/database/migrations/0003_access.sql) thêm invitations, users, sessions, oauth_flows và user_snapshots. Một snapshot chỉ gắn với một user và mỗi user có tối đa một snapshot active. Các bảng jobs, posts và job_matches kế thừa quyền qua khóa snapshot. Production không dùng discover_heads của M2. Xem [quy trình vận hành](cloud-setup.md).

## Quy ước

Đây là schema logic đề xuất. Dùng ID dạng TEXT tạo được ở cả hai phía, ưu tiên UUID. Lưu thời gian UTC, chuẩn hóa RFC 3339 khi truyền qua API. Khóa nguồn Facebook luôn dùng chuỗi. Kiểu boolean ánh xạ 0/1, enum có CHECK, JSON có schema Zod. Mỗi bản ghi có ID và thời điểm tạo, bản ghi mutable thêm `updated_at` và `revision`. Thiếu bằng chứng để NULL. Không biến thiếu lương hoặc kinh nghiệm thành 0.

`scope_id` là vùng dữ liệu private của một người hoặc vùng shared có thành viên được cấp quyền. Chỉ dùng private trong MVP. Dùng FK ghép theo scope cho liên kết nội dung, theo user cho CV và đơn. API kiểm tra thành viên khi kết nối dữ liệu cá nhân với một job chung. Không dedup xuyên vùng riêng tư.

```mermaid
erDiagram
  USERS ||--o{ DEVICES : pairs
  SCOPES ||--o{ SOURCES : owns
  SOURCES ||--o{ POSTS : provides
  POST_CONTENTS ||--o{ POSTS : groups
  POST_CONTENTS ||--o{ JOB_SOURCES : contains
  JOBS ||--o{ JOB_SOURCES : links
  COMPANIES o|--o{ JOBS : offers
  JOBS ||--o{ JOB_SKILLS : needs
  SKILLS ||--o{ JOB_SKILLS : describes
  USERS ||--o{ CV_PROFILES : owns
  CV_PROFILES ||--o{ CV_VERSIONS : versions
  CV_VERSIONS ||--o{ JOB_MATCHES : scores
  JOBS ||--o{ JOB_MATCHES : receives
  USERS ||--o{ JOB_STATES : marks
  JOBS ||--o{ JOB_STATES : tracks
  JOBS ||--o{ APPLICATIONS : receives
  CV_VERSIONS o|--o{ APPLICATIONS : uses
  APPLICATIONS ||--o{ APPLICATION_EVENTS : records
```

## D1 · danh tính và nguồn

| Bảng | Trường chính và ràng buộc |
|---|---|
| users, invitations | Google sub unique, verified_email, locale, status. Invitation lưu normalized_email unique, invited_by, accepted_at, revoked_at. |
| sessions | user_id, token_hash unique, expires_at, revoked_at |
| scopes, scope_members | kind, owner_id. Unique (scope_id, user_id), role. |
| devices, pairing_requests | user_id, device_name, status, last_seen_at, credential_hash, revoked_at. Mã một lần lưu hash, expires_at và consumed_at. |
| agent_ownership | user_id PK, primary_device_id, generation. Một primary tại một thời điểm. |
| sources | scope_id, platform, name, canonical_url, enabled, config_json, last_scanned_at. Unique (scope_id, platform, canonical_url). Không có lịch quét. |
| post_contents | scope_id, content_hash, normalized_text, category, extraction_version, analyzed_at. Unique (scope_id, content_hash). Chỉ đồng bộ nội dung tuyển dụng được phép lưu. |
| posts | scope_id, platform, external_id, original_url, content_id, published_at, first_seen_at, last_seen_at. Unique (scope_id, platform, external_id). |
| post_sources | post_id, source_id, source_url, first_seen_at. Unique (post_id, source_id). Giữ các nguồn cùng trỏ một ID. |

## D1 · vị trí và hồ sơ

| Bảng | Trường chính và ràng buộc |
|---|---|
| companies | scope_id, name, normalized_name, website, industry. Tên gần nhau chỉ dùng để tìm ứng viên trùng. |
| jobs | scope_id, company_id nullable, title, family, seniority, description, requirements_json, benefits_json, locations_json, work_mode, employment_type, experience_min/max, salary_min/max, currency, salary_period, apply_url, apply_email, deadline, status, first_seen_at, jd_revision, completeness |
| job_sources | job_id, content_id, role_key, evidence_json. Unique (content_id, role_key). Dùng định danh vị trí ổn định, không dùng thứ hạng hiện tại. |
| skills, job_skills | normalized_name unique, display_name. Unique (job_id, skill_id, requirement_type), years. Loại required, preferred hoặc mentioned. |
| cv_profiles | user_id, name, summary, years, skills, experience, projects, education, languages, active_version_id |
| cv_versions | user_id, profile_id, version, type, snapshot_json, object_key nullable, checksum, created_at. Unique (profile_id, version). Không sửa bản đã dùng. |
| preferences | user_id, version, priority_order, hard_filters, soft_preferences, notification_settings. Unique (user_id, version). |
| job_matches | user_id, job_id, cv_version_id, preferences_version, jd_revision, model, prompt_version, input_hash, score 0–100, fit, priority, confidence, strengths, gaps, blockers, reason, analyzed_at. Unique (user_id, job_id, input_hash). |
| job_states | user_id, job_id, read_at, saved_at, hidden_at, notes. PK (user_id, job_id). |
| feedback | user_id, job_id, reason_code, comment, created_at. Không ghi đè preferences trực tiếp. |
| applications | user_id, job_id, cv_version_id nullable, method, status, applied_at, recipient, notes, next_follow_up_at. Cho phép nhập đơn cũ thiếu CV. |
| application_events | application_id, actor_id, event_type, from_status, to_status, scheduled_at, notes, created_at. Ghi nối tiếp. |

Đọc bảng kết quả hiện hành theo phiên bản CV, JD và preferences. Nếu mới đổi CV, cho phép xem kết quả cũ kèm nhãn cần cập nhật. Không xóa trạng thái cá nhân khi chạy lại AI. Bổ sung bằng chứng JD thủ công dưới dạng phiên bản mới riêng của người dùng.

## D1 · vận hành

| Bảng | Trách nhiệm |
|---|---|
| commands | user_id, target_device_id, generation, type, payload, status, expires_at, lease_until, request_key, result_ref. Unique (user_id, request_key). |
| sync_receipts | device_id, event_id, payload_hash, applied_at, result_ref. PK (device_id, event_id). |
| worker_runs, source_runs | run_id, device_id, trigger, timestamps, status, source_id theo lượt con, số bài gặp/mới/trùng, số vị trí và lỗi đã lọc |
| ai_usage, quota_snapshots | user_id, device_id, run_id nullable, model, task, tổng input/cache/output, duration, recorded_at, phần trăm và reset từng cửa sổ |
| notifications | user_id, event_key, type, target_id, created_at, read_at. Unique (user_id, event_key). |

Index theo truy vấn chính gồm `jobs(scope_id, first_seen_at, id)`, `job_matches(user_id, cv_version_id, priority, score, job_id)`, `job_states(user_id, saved_at)`, `applications(user_id, status, updated_at)` và `commands(target_device_id, status, expires_at)`. Kiểm tra kế hoạch truy vấn với dữ liệu mẫu. Giới hạn kích thước trang và tránh quét toàn bảng trên mỗi lần poll.

## SQLite và R2

SQLite giữ `collected_posts` với unique (platform, external_id) trong mỗi hồ sơ local, `contents` theo hash, `source_checkpoints`, `analysis_cache` theo input_hash, `pending_analysis`, `runs`, `outbox`, `processed_commands`, `sync_cursors`, cấu hình cache có version, token usage và log. Bản ghi local có trạng thái đồng bộ và số lần retry. Credential không đặt trong các bảng này.

R2 lưu PDF riêng tư theo khóa ngẫu nhiên gắn với user và CV version. D1 lưu metadata và checksum. Chỉ chuyển trạng thái upload sang ready sau khi kiểm tra file thành công. Dọn object mồ côi khi upload hoặc ghi metadata lỗi.

## Chính sách lưu mặc định

| Dữ liệu | Thời hạn đề xuất |
|---|---|
| Log chi tiết | 14 ngày |
| Spam và nội dung không tuyển dụng | 30 ngày |
| Cache AI không dùng và usage chi tiết | 90 ngày |
| Bài thô và job không lưu, không ứng tuyển | 180 ngày |
| CV, đơn, job đã lưu, thống kê tổng hợp | Không tự xóa |
| ID và hash chống trùng tối thiểu | Lưu lâu dài trong phạm vi được phép |

Dọn theo lô nhỏ, có dry-run, loại trừ dữ liệu chưa đồng bộ và bản ghi còn được tham chiếu. Giữ tombstone đủ để thiết bị cũ không khôi phục dữ liệu đã xóa. Xóa theo yêu cầu chủ dữ liệu được ưu tiên hơn chính sách lưu mặc định.
