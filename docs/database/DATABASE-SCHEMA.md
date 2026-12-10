# Student Dating — Database Architecture & Schema

## 1. Overview & technology selection

- **Engine:** PostgreSQL managed by Supabase. The supplied host identifies the intended project; no credentials are stored here.
- **Authentication:** Supabase Auth (`auth.users`) owns email, password and email OTP. Do not add a second password or OTP table.
- **Query layer:** The backend uses the Prisma singleton in [`src/database/prisma.ts`](../../backend/src/database/prisma.ts). The profile module reads and updates profiles, interests and search preferences through Prisma. See [`DATABASE-INSTRUCTION.md`](DATABASE-INSTRUCTION.md) for query examples and connection setup.
- **Migrations:** [Supabase SQL migrations](../../backend/supabase/migrations) define the physical schema. `20261203000100_core_identity_profiles.sql` adds the roster and identity linkage. The CR-08/CR-10 target includes `20261209000000_remove_gps_and_legacy_card_verification.sql`. See the [migration order](DATABASE-INSTRUCTION.md#2-migrations).
- **Names:** plural `snake_case` tables/columns, UUID keys aligned with `auth.users.id`, `timestamptz` for instants.

The schema covers student verification, dating profiles, discovery preferences, interactions, matches and chat.

## 2. Entity-relationship diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| STUDENTS : account
    STUDENTS ||--o| STUDENT_IDENTITIES : enrolls
    STUDENT_ROSTER ||--o| STUDENT_IDENTITIES : verifies
    STUDENTS ||--o| PROFILES : owns
    PROFILES ||--o| SEARCH_PREFERENCES : filters
    PROFILES ||--o{ PROFILE_INTERESTS : has
    INTERESTS ||--o{ PROFILE_INTERESTS : selected
    PROFILES ||--o{ INTERACTIONS : initiates
    PROFILES ||--o{ BLOCKS : blocks
    PROFILES ||--o{ MATCHES : participates
    MATCHES ||--o| CONVERSATIONS : opens
    CONVERSATIONS ||--o{ MESSAGES : contains
    CONVERSATIONS ||--o{ CONVERSATION_READS : tracks

    STUDENTS {
        uuid id PK
        AccountStatus account_status
    }
    STUDENT_ROSTER {
        text student_number PK
        text email UK
        boolean active
    }
    STUDENT_IDENTITIES {
        uuid student_id PK, FK
        text student_number FK, UK
        timestamptz verified_at
    }
    PROFILES {
        uuid student_id PK, FK
        text full_name
        date birth_date
        ProfileVisibility visibility
    }
    INTERESTS {
        uuid id PK
        text name
    }
    PROFILE_INTERESTS {
        uuid student_id PK, FK
        uuid interest_id PK, FK
    }
    SEARCH_PREFERENCES {
        uuid student_id PK, FK
        smallint min_age
        smallint max_age
    }
    INTERACTIONS {
        uuid actor_id PK, FK
        uuid target_id PK, FK
        InteractionKind kind
    }
    BLOCKS {
        uuid blocker_id PK, FK
        uuid blocked_id PK, FK
    }
    MATCHES {
        uuid id PK
        uuid student_a_id FK
        uuid student_b_id FK
        MatchStatus status
    }
    CONVERSATIONS {
        uuid id PK
        uuid match_id FK, UK
    }
    MESSAGES {
        uuid id PK
        uuid conversation_id FK
        uuid sender_id FK
    }
    CONVERSATION_READS {
        uuid conversation_id PK, FK
        uuid student_id PK, FK
    }
```

`AUTH_USERS` is Supabase managed. `STUDENT_ROSTER` and `STUDENT_IDENTITIES` are in `student_private`. The other entities shown are in `public`.

## 3. Physical schema and domain mapping

The target schema after CR-08/CR-10 has 39 application tables across `public` (17) and `student_private` (22), excluding Supabase-managed tables. This is the 41 application tables defined through `20261203000300` minus `public.verifications` and `student_private.profile_locations`. The target also drops `public.search_preferences.max_distance_km`. The live database layout has not been verified for this update.

SQL migrations own the schema. The backend uses [Prisma](../../backend/prisma/schema.prisma) for mapped models and queries the private roster and identity tables through authorized server-side SQL. Migration `20261129000100` converts the core status and interaction columns to native PostgreSQL enums.

The original domain classes, now kept in `gg/`, map to tables as follows. The current profile API uses Prisma models instead of those in-memory classes.

| Code | Database | Note |
| --- | --- | --- |
| `StudentAccountManager` | `auth.users`, `students`, `profiles` | `email` stays in Auth; `fullName` is `profiles.full_name`. |
| `CampusVerification` | `auth.users`, `student_private.student_roster`, `student_private.student_identities` | Supabase Auth confirms the email. MSSV enrollment links the account to the matching active roster record. |
| `SinhVien`, `HoSoHenHo` | `students`, `profiles` | The backend applies profile privacy through `student_private.public_profile`. |
| `SoThich`, `TieuChiTimKiem` | `interests`, `profile_interests`, `search_preferences` | Many-to-many interests use an explicit join table. |
| `LuotThich`, `ChanNguoiDung` | `interactions`, `blocks` | One interaction per ordered pair; blocking is directional. |
| `KetNoi`, `CuocTroChuyen`, `TinNhan` | `matches`, `conversations`, `messages`, `conversation_reads` | One conversation per match; read state is per participant. |

`matches.student_a_id < student_b_id` stores each pair in one canonical order. A match is created by the trusted server only after two `THICH` interactions, with no block in either direction and both accounts eligible. Creating a block cancels the match; the matching service then asks Chat to deactivate its conversation in a separate write. Chat sends must be checked by the server for active match, active conversation, sender membership and block state. These cross-table rules are **not** enforced by the DDL alone.

### 3.1. Table and column descriptions

Các mục dưới đây mô tả 13 bảng lõi trong sơ đồ. `auth.users` do Supabase Auth quản lý riêng. Email đăng nhập và thông tin xác thực do Auth quản lý. Roster riêng tư lưu email UIT dùng để đối chiếu khi xác minh MSSV.

Ký hiệu: **PK** = khóa chính, **FK** = khóa ngoại, **NULL: Có** = cột cho phép để trống. Khóa chính ghép được ghi dưới bảng tương ứng. Kiểu dữ liệu ở đây là kiểu PostgreSQL, không phải tên kiểu TypeScript/Prisma.

| Kiểu | Ý nghĩa |
| --- | --- |
| `uuid` | Mã định danh UUID. |
| `text` | Chuỗi văn bản. |
| `date` | Ngày, không chứa giờ. |
| `timestamptz` | Thời điểm có thông tin múi giờ. |
| `boolean` | Giá trị `true` hoặc `false`. |
| `smallint`, `integer` | Số nguyên. |

#### public.students

Lưu trạng thái tài khoản sinh viên, liên kết một-một với tài khoản Supabase Auth.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `id` | `uuid` | Không | PK, FK → `auth.users.id`; dùng chung UUID với tài khoản Auth. |
| `account_status` | `AccountStatus` | Không | `HOAT_DONG`, `TAM_KHOA`, `KHOA_VINH_VIEN`; mặc định `HOAT_DONG`. |
| `created_at` | `timestamptz` | Không | Thời điểm tạo; mặc định `now()`. |
| `updated_at` | `timestamptz` | Không | Lần cập nhật gần nhất; mặc định `now()`. |

#### student_private.student_roster

Danh sách chính thức do quản trị viên nhập. Bản ghi đang hoạt động được dùng để đối chiếu MSSV và email UIT đã xác nhận.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `student_number` | `text` | Không | PK, mã số sinh viên, 3–30 ký tự chữ, số, gạch dưới hoặc gạch nối. |
| `email` | `text` | Không | Email UIT duy nhất, chuẩn hóa chữ thường và loại khoảng trắng đầu/cuối. |
| `full_name` | `text` | Không | Họ tên chính thức, 2–200 ký tự. |
| `birth_date` | `date` | Không | Ngày sinh dùng để kiểm tra điều kiện 18+. |
| `faculty` | `text` | Không | Khoa theo roster. |
| `class_name` | `text` | Không | Lớp theo roster. |
| `cohort` | `text` | Không | Khóa theo roster. |
| `active` | `boolean` | Không | Bản ghi đang hoạt động, mặc định `true`. |
| `created_at` | `timestamptz` | Không | Thời điểm tạo, mặc định `now()`. |
| `updated_at` | `timestamptz` | Không | Thời điểm cập nhật, mặc định `now()`. |

#### student_private.student_identities

Liên kết được tạo sau khi xác minh MSSV. Mỗi tài khoản liên kết với tối đa một MSSV và mỗi MSSV chỉ được liên kết với một tài khoản.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `student_id` | `uuid` | Không | PK, FK → `public.students.id`, xóa bị chặn khi còn liên kết. |
| `student_number` | `text` | Không | Duy nhất, FK → `student_private.student_roster.student_number`, xóa bị chặn khi còn liên kết. |
| `verified_at` | `timestamptz` | Không | Thời điểm tạo liên kết, mặc định `now()`. |

#### public.profiles

Lưu hồ sơ hẹn hò của sinh viên: thông tin cá nhân hiển thị, giới thiệu, thông tin học tập và trạng thái hiển thị.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `student_id` | `uuid` | Không | PK, FK → `public.students.id`; mỗi sinh viên có tối đa một hồ sơ. |
| `full_name` | `text` | Không | Họ tên; không được rỗng hoặc chỉ có khoảng trắng. |
| `birth_date` | `date` | Không | Ngày sinh, dùng để tính tuổi. |
| `gender` | `text` | Có | Giới tính; SQL chưa giới hạn tập giá trị. |
| `bio` | `text` | Có | Giới thiệu bản thân, tối đa 2.000 ký tự. |
| `faculty` | `text` | Có | Khoa/ngành học. |
| `cohort` | `text` | Có | Khóa học. |
| `connection_goal` | `text` | Có | Mục tiêu kết nối/hẹn hò. |
| `visibility` | `ProfileVisibility` | Không | `CON_HOAT_DONG`, `BI_AN`, `BI_KHOA`, `NGUNG_SU_DUNG`; mặc định `BI_AN`. |
| `created_at` | `timestamptz` | Không | Thời điểm tạo; mặc định `now()`. |
| `updated_at` | `timestamptz` | Không | Lần cập nhật gần nhất; mặc định `now()`. |

#### public.interests

Danh mục sở thích dùng chung để sinh viên lựa chọn cho hồ sơ.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `id` | `uuid` | Không | PK; mặc định sinh UUID bằng `gen_random_uuid()`. |
| `name` | `text` | Không | Tên sở thích; duy nhất và không rỗng. |
| `is_active` | `boolean` | Không | Sở thích còn được sử dụng trong danh mục; mặc định `true`. |
| `created_at` | `timestamptz` | Không | Thời điểm tạo; mặc định `now()`. |
| `updated_at` | `timestamptz` | Không | Lần cập nhật gần nhất; mặc định `now()`. |

#### public.profile_interests

Bảng nối nhiều-nhiều giữa hồ sơ và sở thích; mỗi dòng là một sở thích đã được sinh viên chọn.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `student_id` | `uuid` | Không | Thành phần PK, FK → `public.profiles.student_id`. |
| `interest_id` | `uuid` | Không | Thành phần PK, FK → `public.interests.id`. |
| `is_visible` | `boolean` | Không | Cho phép hiển thị sở thích này trên hồ sơ; mặc định `true`. |
| `created_at` | `timestamptz` | Không | Thời điểm chọn; mặc định `now()`. |

PK ghép `(student_id, interest_id)` ngăn một hồ sơ chọn trùng cùng sở thích.

#### public.search_preferences

Lưu bộ lọc độ tuổi, giới tính, khoa và yêu cầu xác minh của từng hồ sơ. Khóa học và sở thích được lưu trong `student_private.discovery_preferences`.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `student_id` | `uuid` | Không | PK, FK → `public.profiles.student_id`. |
| `min_age` | `smallint` | Không | Tuổi tối thiểu, từ 18 đến 100; mặc định 18. |
| `max_age` | `smallint` | Không | Tuổi tối đa, từ 18 đến 100; mặc định 100. |
| `preferred_gender` | `text` | Có | Giới tính mong muốn. |
| `preferred_faculty` | `text` | Có | Khoa/ngành mong muốn. |
| `verified_only` | `boolean` | Không | Chỉ đề xuất hồ sơ đã xác minh MSSV, mặc định `true`. |
| `created_at` | `timestamptz` | Không | Thời điểm tạo; mặc định `now()`. |
| `updated_at` | `timestamptz` | Không | Lần cập nhật gần nhất; mặc định `now()`. |

SQL yêu cầu `min_age <= max_age`; backend áp dụng các bộ lọc này khi tìm hồ sơ.

#### public.interactions

Lưu lựa chọn thích hoặc bỏ qua từ một hồ sơ tới hồ sơ khác, có phân biệt chiều tương tác.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `actor_id` | `uuid` | Không | Thành phần PK, FK → `public.profiles.student_id`; người thực hiện. |
| `target_id` | `uuid` | Không | Thành phần PK, FK → `public.profiles.student_id`; người được tương tác. |
| `kind` | `InteractionKind` | Không | `THICH` hoặc `BO_QUA`. |
| `created_at` | `timestamptz` | Không | Thời điểm tạo tương tác; mặc định `now()`. |

PK ghép `(actor_id, target_id)` giới hạn một dòng cho mỗi cặp có hướng; `actor_id` phải khác `target_id`.

#### public.blocks

Lưu danh sách chặn có hướng: một sinh viên chặn sinh viên khác.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `blocker_id` | `uuid` | Không | Thành phần PK, FK → `public.profiles.student_id`; người chặn. |
| `blocked_id` | `uuid` | Không | Thành phần PK, FK → `public.profiles.student_id`; người bị chặn. |
| `created_at` | `timestamptz` | Không | Thời điểm chặn; mặc định `now()`. |

PK ghép `(blocker_id, blocked_id)` ngăn chặn trùng; hai ID phải khác nhau.

#### public.matches

Lưu cặp hồ sơ đã ghép đôi và trạng thái kết nối giữa hai sinh viên.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `id` | `uuid` | Không | PK; mặc định `gen_random_uuid()`. |
| `student_a_id` | `uuid` | Không | FK → `public.profiles.student_id`; UUID nhỏ hơn trong cặp. |
| `student_b_id` | `uuid` | Không | FK → `public.profiles.student_id`; UUID lớn hơn trong cặp. |
| `status` | `MatchStatus` | Không | `DA_GHEP_DOI`, `DANG_HOAT_DONG`, `DA_HUY`; mặc định `DA_GHEP_DOI`. |
| `created_at` | `timestamptz` | Không | Thời điểm ghép đôi; mặc định `now()`. |
| `updated_at` | `timestamptz` | Không | Lần cập nhật gần nhất; mặc định `now()`. |

Cặp `(student_a_id, student_b_id)` là duy nhất, với `student_a_id < student_b_id`, nên không lưu trùng cặp theo chiều ngược lại.

#### public.conversations

Lưu cuộc trò chuyện của một cặp đã ghép đôi; mỗi match có tối đa một cuộc trò chuyện.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `id` | `uuid` | Không | PK; mặc định `gen_random_uuid()`. |
| `match_id` | `uuid` | Không | FK → `public.matches.id`; duy nhất. |
| `status` | `ConversationStatus` | Không | `HOAT_DONG` hoặc `KHONG_HOAT_DONG`; mặc định `HOAT_DONG`. |
| `created_at` | `timestamptz` | Không | Thời điểm tạo; mặc định `now()`. |
| `updated_at` | `timestamptz` | Không | Lần cập nhật gần nhất; mặc định `now()`. |

#### public.messages

Lưu tin nhắn trong cuộc trò chuyện, người gửi và trạng thái xóa mềm.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `id` | `uuid` | Không | PK; mặc định `gen_random_uuid()`. |
| `conversation_id` | `uuid` | Không | FK → `public.conversations.id`; cuộc trò chuyện chứa tin nhắn. |
| `sender_id` | `uuid` | Không | FK → `public.profiles.student_id`; người gửi. |
| `body` | `text` | Có | Nội dung; phải có khi `DA_GUI`, phải là `NULL` khi `DA_XOA`. |
| `status` | `MessageStatus` | Không | `DA_GUI` hoặc `DA_XOA`; mặc định `DA_GUI`. |
| `sent_at` | `timestamptz` | Không | Thời điểm gửi; mặc định `now()`. |
| `deleted_at` | `timestamptz` | Có | Thời điểm xóa mềm. |

Tin mới ở trạng thái `DA_GUI` phải có từ 1 đến 1.000 ký tự và chưa có `deleted_at`. Lịch sử giữ nguyên những tin cũ dài hơn. Tin `DA_XOA` có nội dung `NULL` và có `deleted_at`.

#### public.conversation_reads

Lưu mốc đọc gần nhất của từng sinh viên trong từng cuộc trò chuyện để tính tin chưa đọc.

| Cột | Kiểu PostgreSQL | NULL | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `conversation_id` | `uuid` | Không | Thành phần PK, FK → `public.conversations.id`. |
| `student_id` | `uuid` | Không | Thành phần PK, FK → `public.profiles.student_id`; người đọc. |
| `last_read_at` | `timestamptz` | Không | Thời điểm gửi của tin nhắn đã xem gần nhất. |
| `last_read_message_id` | `uuid` | Có | FK → `public.messages.id`, dùng để phân định các tin nhắn trùng thời điểm gửi. |

PK ghép `(conversation_id, student_id)` giữ một mốc đọc cho mỗi người trong một cuộc trò chuyện. Backend phải kiểm tra người đọc là thành viên của cuộc trò chuyện.

## 4. Security and access

- Application tables have RLS enabled. The pilot admission migration revokes direct application-table privileges for API roles. The roster and identity tables also explicitly revoke access from `PUBLIC`, `anon` and `authenticated` and are read or written through the backend.
- The backend checks membership, role and ownership for profile, match and chat operations. `students.account_status` controls account access and `profiles.visibility` controls profile visibility.
- Access for students requires confirmed UIT email, an active roster record linked through `student_identities`, and an eligible account. Staff invitations authorize eligible moderator or admin accounts independently of MSSV enrollment.
- Discovery checks publication, eligibility, privacy, filters, blocks and prior interactions. It returns the public projection and the roster-based `verified` flag. Roster email, MSSV and legal identity stay outside the public projection.
- Profile avatars use the private `media-content` bucket with server-authorized URLs and revision review. `student_private.media_assets.moderation_hidden` suppresses a specific asset from public projections and viewer URL authorization after a manual moderation decision.

## 5. Indexing and migration strategy

Foreign keys not covered by a leading primary/unique key have indexes. `matches` has partial indexes for active pair lookups; `messages` has a conversation/time index for chronological paging. Check query plans after real data exists before adding more indexes.

Apply the SQL migrations in timestamp order. The CR-08/CR-10 cleanup follows the roster, admin and discovery preference migrations. It must remove legacy verification provisioning from the Auth signup trigger along with the card verification table and GPS storage. Historical notification types remain readable for existing rows.

**Deployment record (2026-10-31):** Applied migration `20261031000000` to Supabase project `qsnwyxjqrpskochuvtod` with Supabase CLI 2.122.0. A read-only check afterward found 13 application tables, RLS enabled on all 13, 19 policies and a matching migration-history entry. The private schema was inaccessible to `anon` and `authenticated` in the privilege check.

## 6. Integration notes

Use the [database instructions](DATABASE-INSTRUCTION.md#2-migrations) to run the roster schema checks on a disposable database. Prisma's `@updatedAt` updates timestamps for Prisma writes. Set `updated_at` explicitly on raw SQL writes where the table has no automatic timestamp trigger.
