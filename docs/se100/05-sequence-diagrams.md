# 05 · Sáu sơ đồ tuần tự

[Chỉ mục](README.md) · [Đặc tả](02-use-case-specifications.md) · [Vòng đời](06-statechart-diagrams.md)

Các lifeline có tên module biểu diễn hàm hoặc đối tượng được factory tạo. `DB` gộp Prisma và PostgreSQL. Mốc commit thể hiện thời điểm lời gọi `$transaction` hoàn tất. Mũi tên về phía realtime biểu diễn yêu cầu phát, không xác nhận thiết bị đã nhận.

## SQ01 · Đăng ký, OTP và đọc trạng thái · UC01

```mermaid
sequenceDiagram
    autonumber
    actor G as Khách
    participant UI as PilotAuth
    participant Auth as Supabase Auth
    participant DB as PostgreSQL
    participant API as account.router
    participant AS as accountService
    G->>UI: Nhập dữ liệu đăng ký
    UI->>Auth: auth.signUp({email, password, options})
    Auth->>DB: INSERT auth.users
    DB->>DB: validate_auth_user_signup() trước INSERT
    alt Miền, tên hoặc ngày sinh không hợp lệ
        DB-->>Auth: check_violation
        Auth-->>UI: Lỗi đăng ký
    else Dữ liệu hợp lệ
        DB->>DB: handle_new_auth_user() sau INSERT
        DB->>DB: Tạo students, profiles, profile_settings, account_controls
        Auth-->>G: Gửi OTP qua email
        G->>UI: Nhập OTP
        UI->>Auth: auth.verifyOtp với type signup
        alt Mã hợp lệ
            Auth->>DB: Cập nhật email_confirmed_at
            Auth-->>UI: Phiên đã xác nhận
            G->>API: GET /api/account/status với phiên
            API->>API: authenticateIdentity
            API->>AS: status(id)
            AS->>DB: Đọc students, auth.users, user_roles, account_controls
            AS-->>API: emailVerified, verified, canReactivate và trạng thái
            API-->>G: 200
        else Mã sai hoặc hết hạn
            Auth-->>UI: Lỗi xác nhận
        end
    end
```

`signUp` nhận một object gồm các trường được ghi trên mũi tên. Đọc trạng thái là yêu cầu riêng sau khi có phiên. [PilotAuth.tsx](../../frontend/src/pilot/PilotAuth.tsx#L63) · [trigger](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L30) · [AccountService](../../backend/src/modules/account/account.service.ts#L18).

## SQ02 · Nộp hồ sơ, AI và người duyệt · UC02–UC03

```mermaid
sequenceDiagram
    autonumber
    actor S as Sinh viên
    participant P as ProfileController
    participant PS as ProfileService
    participant PR as ProfileRepository
    participant DB as DB
    participant W as AI worker
    participant AI as AiModerationService
    participant V as AiModerationProvider
    actor M as Người duyệt
    participant R as moderationRouter
    participant A as AdminService
    participant MR as moderationRepository
    S->>P: PATCH /api/profile
    P->>PS: updateProfile(studentId, body)
    PS->>PR: hasProfile(studentId)
    PS->>PR: updateProfile(studentId, updateData)
    PR->>DB: Khóa students, tạo thiết lập nếu thiếu
    PR->>PR: loadEditorial(tx, studentId)
    opt Nội dung thay đổi và không trùng bản chờ
        PR->>DB: Xác minh ảnh nếu có, thay thế bản chờ cũ
        PR->>DB: INSERT profile_revisions với version mới
    end
    PR->>DB: profile.update và đọc dữ liệu hồ sơ
    PR-->>PS: Commit, trả hồ sơ
    PS-->>P: Hồ sơ
    P-->>S: 200
    W->>DB: processPendingAiRevisions chọn bản đến hạn chưa giao
    W->>AI: evaluateRevision(revisionId)
    AI->>DB: loadConfig() và đọc bản nộp
    opt Còn PENDING và AI bật
        AI->>V: analyzeProfile(input)
        alt Provider trả verdict
            AI->>AI: classifyRiskScore(verdict.riskScore, config)
            AI->>DB: Khóa students rồi profile_revisions FOR UPDATE
            AI->>DB: INSERT ai_moderation_results
            alt Có quyền tự quyết, còn chờ, chưa giao và cờ phù hợp
                AI->>DB: APPROVED hoặc REJECTED, cập nhật liên quan và audit
            else Chỉ chú thích, đã giao hoặc đã xử lý
                AI->>DB: Cập nhật thuộc tính AI, giữ quyết định hiện có
            end
        else Provider lỗi
            AI->>DB: Ghi lần lỗi, lên lịch lại hoặc đặt ai_status FAILED
        end
    end
    opt Cần duyệt thủ công
        M->>R: POST /profiles/:id/claim
        R->>A: claim(actor, id)
        A->>MR: claim(actor, id)
        MR->>DB: assertOperator, khóa, gán người duyệt, audit
        M->>R: GET /profiles/:id
        R->>A: profile(actor, id)
        A->>MR: profile(actor, id)
        MR->>DB: Đọc phiên bản đã giao
        M->>R: POST /profiles/:id/review
        R->>A: review(actor, id, input)
        A->>MR: review(actor, id, input)
        MR->>DB: assertOperator, khóa sinh viên và bản nộp
        alt Đúng người, PENDING và version khớp
            MR->>DB: Ghi quyết định, cập nhật con trỏ và bio nếu duyệt, audit
        else Sai phân công hoặc bản đã đổi
            MR-->>A: AppError 403 hoặc 409
        end
    end
```

Các tuyến cuối có tiền tố `/api/moderation`. Nếu có ảnh, service tải dữ liệu qua `storage.download` trước khi gọi provider. Phần thủ công có thể bắt đầu trong lúc provider chạy. Kiểm tra lại `assigned_to` dưới khóa ngăn AI giành quyền quyết định. [Nộp](../../backend/src/modules/profile/profile.repository.ts#L140) · [chọn việc](../../backend/src/modules/ai-moderation/ai-moderation.worker.ts#L6) · [đánh giá](../../backend/src/modules/ai-moderation/ai-moderation.service.ts#L119) · [duyệt](../../backend/src/modules/admin/admin.moderation.ts#L73).

## SQ03 · Khám phá, lượt thích và ghép đôi hai pha · UC04–UC05

```mermaid
sequenceDiagram
    autonumber
    actor A as Sinh viên
    participant D as DiscoveryController
    participant DS as DiscoveryService
    participant DR as DiscoveryRepository
    participant C as InteractionController
    participant S as InteractionService
    participant I as InteractionRepository
    participant DB as DB
    participant W as MatchingWorker
    participant M as Match
    participant N as NotificationRepository
    participant RT as Realtime
    A->>D: GET /api/discovery
    D->>DS: getDiscoveryFeed(studentId, limit, offset)
    DS->>DS: loadSearchCriteria(studentId)
    DS->>DR: findSearchCriteria(studentId)
    DS->>DR: findFeed(studentId, criteria, limit + 1, offset)
    DR->>DB: buildDiscoveryFeedQuery rồi $queryRaw
    DS-->>D: items, hasMore
    D-->>A: 200
    Note over C,DB: Pha 1. Một giao dịch cho mỗi lượt thích
    A->>C: POST /api/interactions/:targetId/like
    C->>C: handleInteraction và parse targetId
    C->>S: likeInteraction(actorId, targetId)
    S->>S: validateTarget qua StudentPair
    S->>I: saveInteraction(actorId, targetId, THICH)
    I->>DB: lockInteractionPair, lockEligiblePilotPair, findBlockBetween
    I->>DB: interaction.findUnique rồi upsert, đánh dấu DUOC_THICH ngược đã đọc
    I->>DB: INSERT match_work ON CONFLICT DO NOTHING
    I->>I: likeAnnouncement(tx, actorId, targetId, previousKind)
    opt Đủ điều kiện thông báo lần đầu
        I->>N: createNotification(DUOC_THICH)
        N->>DB: notification.create trong cùng giao dịch
    end
    I-->>S: Commit, likeNotified và heldUntilPublished
    opt likeNotified
        S->>RT: publishToUsers cho đích, interaction.like.received
    end
    S-->>C: action THICH và heldUntilPublished
    C-->>A: 200
    Note over DB,W: Pha 2. Worker độc lập, có thể chạy ngay sau commit pha 1
    W->>DB: processMatchingBatch đọc tối đa 26 việc
    loop Tối đa 25 việc
        W->>W: processPair(db, work), new StudentPair
        W->>DB: lockInteractionPair rồi DELETE tới hạn RETURNING
        alt Việc còn và lockEligiblePilotPair hợp lệ
            W->>DB: findBlockBetween, đếm THICH nếu không bị chặn
            opt Đủ hai lượt
                W->>DB: match.findUnique theo cặp
            end
            W->>M: establishOrRestore(likes === 2, blocked)
            W->>M: isActiveForMessaging()
            alt Match mới hoặc khôi phục
                W->>DB: match.upsert rồi conversation.upsert
                W->>N: createNotification(GHEP_DOI) cho A và B
                N->>DB: notification.create cùng transaction
                DB-->>W: Commit và trả matchId
                W->>RT: publish cho hai bên, matching.match.created
            else Match đã mở và vẫn đủ hai lượt
                W->>DB: conversation.upsert rồi commit, không báo trùng
            else Không đủ lượt hoặc có chặn
                W->>DB: Kết thúc giao dịch, không tạo match
            end
        else Việc biến mất hoặc cặp không đủ điều kiện
            W->>W: Trả null
        end
    end
```

Hai lượt có thể thuộc hai lượt chạy worker khác nhau. Nếu pha 2 thất bại trước commit, xóa việc cũng rollback. `processMatchingBatch` tăng `attempts` và lùi `available_at` tối đa 60 giây. Lỗi phát sau commit chỉ ghi log. Hộp thư lưu bền cho phép đọc lại. [Pha 1](../../backend/src/modules/interaction/interaction.repository.ts#L120) · [pha 2](../../backend/src/modules/matching/matching.worker.ts#L15) · [thông báo giữ lại](../../backend/src/modules/interaction/incoming-like-notices.ts#L43).

## SQ04 · Gửi tin dưới khóa cặp · UC06

```mermaid
sequenceDiagram
    autonumber
    actor A as Người gửi
    participant C as ChatController
    participant S as ChatService
    participant R as ChatRepository
    participant DB as DB
    participant RT as RealtimePublisher
    A->>C: POST /api/chat/:conversationId/messages
    C->>S: sendMessage(studentId, conversationId, body)
    S->>R: sendMessage(studentId, conversationId, body)
    R->>DB: conversation.findFirst với participantWhere(studentId)
    alt Không tìm thấy hoặc đã đóng
        R-->>S: not-found hoặc inactive
        S-->>C: AppError 404 hoặc 409
    else Thành viên và hội thoại đang mở
        R->>DB: lockInteractionPair(tx, studentAId, studentBId)
        R->>DB: conversation.findFirst đọc lại match và tin gần nhất
        alt Đã hủy trong lúc chờ
            R-->>S: inactive
        else Chưa hủy
            R->>DB: resolvePilotAccount cho từng bên với khóa
            R->>DB: findBlockBetween nếu cả hai hợp lệ
            alt Mất quyền hoặc bị chặn
                R-->>S: inactive
            else Được gửi
                R->>DB: conversation.updateMany nếu HOAT_DONG
                alt Có hàng được cập nhật
                    R->>DB: message.create với sentAt tăng
                    R-->>S: Commit, created, message, recipientId
                    S->>RT: publishToUsers cho người nhận, chat.message.created
                    S-->>C: message
                    C-->>A: 201
                else Không còn hàng phù hợp
                    R-->>S: inactive
                end
            end
        end
    end
```

Mọi kết quả `inactive` ánh xạ sang 409. Khi lỗi phát, service vẫn trả tin đã commit. Luồng này kiểm tra trực tiếp trạng thái lưu trữ, không gọi `Match.markActive()`. [ChatRepository](../../backend/src/modules/chat/chat.repository.ts#L505) · [ChatService](../../backend/src/modules/chat/chat.service.ts#L79).

## SQ05 · Hủy kết nối hoặc chặn khi worker đã đọc việc · UC07

```mermaid
sequenceDiagram
    autonumber
    actor A as Sinh viên
    participant C as InteractionController
    participant S as InteractionService
    participant R as InteractionRepository
    participant DB as DB
    participant W as MatchingWorker
    participant RT as RealtimePublisher
    W->>DB: SELECT việc đến hạn trước khi A thao tác
    A->>C: POST unmatch hoặc block
    alt Hủy ghép
        C->>S: unmatchInteraction(actorId, targetId)
        S->>R: unmatchPair(actorId, targetId)
        R->>DB: lockInteractionPair rồi match.findUnique
        R->>R: new Match với trạng thái đọc được, cancel()
        Note over R,DB: Không có match trả 404, đã hủy trả mảng rỗng
    else Chặn
        C->>S: blockInteraction(actorId, targetId)
        S->>R: blockPair(actorId, targetId)
        R->>DB: lockInteractionPair, profile.findUnique, block.upsert
    end
    opt Chặn hợp lệ hoặc vừa chuyển sang hủy
        R->>R: cancelPair(tx, actorId, targetId)
        R->>DB: interaction.deleteMany, xóa match_work và DUOC_THICH
        R->>DB: match.updateManyAndReturn với trạng thái chưa hủy
        opt Có match thay đổi
            R->>DB: conversation.updateMany sang KHONG_HOAT_DONG
        end
        R-->>S: Commit, matchIds
        S->>S: publishCancellation(actorId, targetId, matchIds)
        opt matchIds không rỗng
            S->>RT: matching.match.cancelled cho hai bên
        end
    end
    W->>DB: processPair lấy khóa và DELETE RETURNING
    DB-->>W: Không có việc nếu chưa có lượt thích mới
    W->>W: Trả null, không khôi phục
```

Sơ đồ chọn lịch hủy lấy khóa trước worker. Nếu worker thắng, hủy sẽ khóa sau và xử lý kết nối vừa tạo. `unblockPair` chỉ xóa chặn của người gọi. [Repository](../../backend/src/modules/interaction/interaction.repository.ts#L72) · [kiểm thử việc cũ](../../backend/test/interaction.test.ts#L402).

## SQ06 · Báo cáo, Strategy và phục hồi quản trị · UC08–UC10

```mermaid
sequenceDiagram
    autonumber
    actor U as Người báo cáo
    participant C as ReportController
    participant S as ReportService
    participant R as ReportRepository
    participant E as Report
    participant G as Registry
    participant T as ModerationActionStrategy
    participant DB as DB
    participant Bus as EventBus
    actor M as Người duyệt
    U->>C: POST /api/reports
    C->>S: createReport(reporterId, input)
    S->>E: assertDistinct(reporterId, reportedStudentId)
    S->>R: studentExists(reportedStudentId)
    opt Ngữ cảnh chat
        S->>R: canReportChatContext(kind, id, reporterId, reportedStudentId)
    end
    S->>S: normalizeContext và getContextFingerprint
    S->>R: findDuplicate(reporterId, reportedStudentId, fingerprint)
    S->>R: createReport(input) nếu chưa trùng
    R->>DB: Chụp dữ liệu, report.create và INSERT report_snapshots
    R-->>S: Commit và trả ReportRecord
    S->>Bus: publish report.submitted
    C-->>U: 201 sau khi service trả kết quả
    M->>C: POST /api/reports/:reportId/claim
    C->>S: claimReport(reviewerId, reportId)
    S->>R: claimReport(reportId, reviewerId)
    R->>DB: assertOperator, FOR UPDATE, gán người duyệt và audit
    M->>C: GET /api/reports/:reportId
    C->>S: getReport(reviewerId, reportId)
    S->>R: getReport rồi getSnapshot với reportId trước
    M->>C: PATCH /api/reports/:reportId/status
    C->>S: reviewReport(reviewerId, reportId, input)
    S->>R: getReport(reportId, reviewerId)
    S->>E: new Report(record).review(reviewerId, input)
    S->>R: reviewReport(reportId, reviewerId, input)
    R->>DB: assertOperator, FOR UPDATE báo cáo, đọc bản hiện tại và phân công
    alt Sai người, đã kết thúc hoặc version cũ
        R-->>S: 403 hoặc undefined được ánh xạ thành 409
    else Được phép xử lý
        R->>E: new Report(current), isOpen(), review(reviewerId, input)
        opt Có hành động giải quyết
            R->>G: get(action)
            G-->>R: strategy
            opt requiresSubject
                R->>DB: Khóa sinh viên rồi đọc lại role và account_status
            end
            R->>T: plan(target, context, endsAt trong một object)
            T-->>R: SanctionPlan hoặc null
            opt Phương án khác null
                R->>DB: Áp dụng tác động, tạo BAO_CAO_CAP_NHAT, ghi account_sanctions
            end
        end
        R->>DB: report.update, reportHistory.create, audit, đọc kết quả
        R-->>S: Commit và trả bản ghi
        opt HIDE_CONTENT và snapshot có tin hợp lệ
            S->>R: getSnapshot(reportId, reviewerId)
            S->>S: publishRealtimeEvent chat.message.deleted
        end
        S->>Bus: publish report.reviewed
        S-->>C: Kết quả
        opt SUSPEND hoặc BAN
            C->>C: disconnectPilotAccount(reportedStudentId)
        end
        C-->>M: 200
    end
    opt UC10 là yêu cầu độc lập sau chế tài
        actor A as ADMIN
        participant AR as adminRouter
        participant AS as AdminService
        participant AD as adminRepository
        A->>AR: POST /api/admin/accounts/:id/restore
        AR->>AS: restore(actor, id, reason)
        AS->>AD: restore(actor, id, reason)
        AD->>DB: assertOperator, phục hồi có điều kiện, thu hồi chế tài, audit
        AD-->>AS: Commit, accountStatus HOAT_DONG
        AR-->>A: 200 sau khi service trả kết quả
    end
```

Mỗi lần dựng Report dùng trạng thái vừa đọc. Chỉ thao tác trong transaction giữ khóa mới ghi được quyết định. Việc nhận báo cáo không đổi `status`. Khi lập phương án lỗi, không ghi lịch sử thành công. [Service](../../backend/src/modules/report/report.service.ts#L157) · [repository](../../backend/src/modules/report/report.repository.ts#L184) · [phục hồi](../../backend/src/modules/admin/admin.repository.ts#L151).
