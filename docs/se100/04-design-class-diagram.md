# 04 · Sơ đồ lớp thiết kế

[Chỉ mục](README.md) · [BCE](03-analysis-class-diagram-bce.md) · [Tuần tự](05-sequence-diagrams.md)

Quy ước UML dùng `+` công khai, `-` riêng tư, `#` được bảo vệ. Thuộc tính `{readOnly}` tương ứng với `readonly` hoặc getter không có setter. Kiểu `string?` trong sơ đồ dữ liệu nghĩa là `string | null`. Những chữ ký chỉ có ở một luồng được ghi theo đúng phần giao diện mà luồng đó sử dụng.

## 1. Đối tượng giá trị và thực thể ghép đôi

```plantuml
@startuml
skinparam classAttributeIconSize 0
class StudentPair <<value object>> {
  +studentAId : string {readOnly}
  +studentBId : string {readOnly}
  +StudentPair(first : string, second : string)
  +lockKey : string {readOnly}
  +contains(accountId : string) : boolean
  +toKey() : PairKey
}
class Match <<entity>> {
  -_id : string | null
  -_pair : StudentPair
  -_status : MatchStatus
  +Match(_id : string | null, _pair : StudentPair, _status : MatchStatus = DA_HUY)
  +id : string | null {readOnly}
  +pair : StudentPair {readOnly}
  +status : MatchStatus {readOnly}
  +establishOrRestore(hasMutualLike : boolean, isBlocked : boolean) : boolean
  +markActive() : void
  +cancel() : boolean
  +isActiveForMessaging() : boolean
}
enum MatchStatus {
  DA_GHEP_DOI
  DANG_HOAT_DONG
  DA_HUY
}
interface InteractionRepository {
  +saveInteraction(actorId : string, targetId : string, kind : InteractionKind) : Promise<SaveInteractionResult>
  +blockPair(actorId : string, targetId : string) : Promise<readonly string[]>
  +unmatchPair(actorId : string, targetId : string) : Promise<readonly string[]>
  +unblockPair(actorId : string, targetId : string) : Promise<void>
  +removeSkip(actorId : string, targetId : string) : Promise<void>
}
class "matching.worker.ts" as Worker <<module>> {
  +processMatchingBatch(db : PrismaClient, publish : typeof publishRealtimeEvent) : Promise<void>
  -processPair(db : PrismaClient, work : MatchWork) : Promise<string | null>
  +startMatchingWorker() : () => void
}
class "interaction-pair.ts" as PairFunctions <<module>> {
  +orderedStudentPair(firstStudentId : string, secondStudentId : string) : PairKey
  +lockInteractionPair(transaction : Prisma.TransactionClient, firstStudentId : string, secondStudentId : string) : Promise<void>
}
class "createInteractionRepository()" as Adapter <<factory result>>
Match --> "1" StudentPair : pair
Match ..> MatchStatus
Worker ..> Match : establishOrRestore
Worker ..> PairFunctions
Adapter ..|> InteractionRepository
Adapter ..> Match : cancel
Adapter ..> PairFunctions
PairFunctions ..> StudentPair : lockKey
@enduml
```

`PairKey` viết gọn kiểu cấu trúc `{ studentAId: string, studentBId: string }` trả về từ `toKey()`. Có thể truyền cùng một giá trị cặp vào nhiều đối tượng miền, nên đây là liên kết đơn hướng. `Match.id` có thể rỗng ở ứng viên trước khi ghi và ở phép chiếu chỉ đọc trạng thái khi hủy. Khóa chính của hàng đã lưu luôn có giá trị. `DA_HUY` làm trạng thái ban đầu không cho gửi tin của ứng viên trong bộ nhớ. Bản ghi mới được ghi với `DA_GHEP_DOI`.

## 2. Báo cáo và đa hình chế tài

```plantuml
@startuml
skinparam classAttributeIconSize 0
class Report <<entity>> {
  +id : string {readOnly}
  -reporterId : string
  -reportedStudentId : string
  -_status : ReportStatus
  +Report(state : ReportState)
  +{static} assertDistinct(reporterId : string, reportedStudentId : string) : void
  +status : ReportStatus {readOnly}
  +isOpen() : boolean
  +review(reviewerId : string, input : Review) : void
}
interface ReportRepository {
  +getReport(reportId : string, reviewerId : string) : Promise<ReportRecord | undefined>
  +getSnapshot(reportId : string, reviewerId : string) : Promise<unknown>
  +reviewReport(reportId : string, reviewerId : string, input : ReviewReportBody) : Promise<ReportRecord | undefined>
}
class "createReportRepository()" as Repo <<factory result>>
class ModerationActionStrategyRegistry {
  -strategies : Map<Action, ModerationActionStrategy>
  +ModerationActionStrategyRegistry(strategies : readonly ModerationActionStrategy[])
  +get(action : Action) : ModerationActionStrategy
}
interface ModerationActionStrategy {
  +action : Action {readOnly}
  +requiresSubject : boolean {readOnly}
  +plan(input : PlanInput) : SanctionPlan | null
}
abstract class SanctionStrategy {
  +{abstract} action : Action
  +requiresSubject : boolean = true
  +plan(input : PlanInput) : SanctionPlan
  #{abstract} effect(input : PlanInput, target : Subject) : SanctionPlan
}
class CloseStrategy {
  +action : string = CLOSE
  +requiresSubject : boolean = false
  +plan() : null
}
class WarnStrategy {
  +action : string = WARN
  #effect() : SanctionPlan
}
class HideContentStrategy {
  +action : string = HIDE_CONTENT
  #effect(input : PlanInput) : SanctionPlan
}
class SuspendStrategy {
  +action : string = SUSPEND
  #effect(input : PlanInput, target : Subject) : SanctionPlan
}
class BanStrategy {
  +action : string = BAN
  #effect() : SanctionPlan
}
Repo ..|> ReportRepository
Repo ..> Report : review
Repo --> "1" ModerationActionStrategyRegistry : strategies
Repo ..> ModerationActionStrategy : plan
ModerationActionStrategyRegistry --> "0..*" ModerationActionStrategy : indexes
CloseStrategy ..|> ModerationActionStrategy
SanctionStrategy ..|> ModerationActionStrategy
SanctionStrategy <|-- WarnStrategy
SanctionStrategy <|-- HideContentStrategy
SanctionStrategy <|-- SuspendStrategy
SanctionStrategy <|-- BanStrategy
@enduml
```

| Kiểu trong [report.domain.ts](../../backend/src/modules/report/report.domain.ts) | Ý nghĩa thiết kế |
| --- | --- |
| `ReportState` | `id`, `reporterId`, `reportedStudentId` và `status` lấy từ bản ghi. |
| `Review` | `Omit<ReviewReportBody, 'version'>`. Giữ kiểm soát cạnh tranh ở repository. |
| `Action` | Hợp các mã hành động khác undefined do [schema HTTP](../../backend/src/modules/report/report.schemas.ts#L63) quy định. |
| `PlanInput` | `context: unknown`, tùy chọn `endsAt: string` và `target: Subject` chứa vai trò, trạng thái đã đọc dưới khóa. |
| `SanctionPlan` | Có thể chỉ định trạng thái tài khoản hoặc đối tượng ẩn. `null` bỏ qua chế tài, `{}` vẫn ghi cảnh cáo. |

**SRP và đa hình.** Report quản lý chuyển trạng thái. Registry ánh xạ mã hành động đến chiến lược. `SanctionStrategy.plan` kiểm tra đối tượng là USER rồi gọi `effect` được lớp con ghi đè. Đây là Template Method bên trong các Strategy. Repository thực hiện I/O, kiểm tra số hàng ảnh bị tác động và ghi lịch sử.

**OCP và giới hạn.** Đổi cách lập phương án cho một mã đã biết có thể tiêm chiến lược khác khi tạo repository. Registry mặc định chứa năm chiến lược, từ chối mã trùng và báo lỗi khi thiếu mã. Muốn thêm mã nghiệp vụ mới vẫn phải đồng bộ schema HTTP, ràng buộc lưu trữ và bộ thực thi nếu phát sinh kiểu tác động mới. Cách tách này giữ SQL trong cùng giao dịch, tránh mỗi lớp con tự mở kết nối.

## 3. Biên dịch vụ và hạ tầng

```mermaid
classDiagram
  direction LR
  class AdminService {
    -repository
    -moderation
    -loadAnalytics
    +assignRole(actor: string, id: string, input: RoleInput) Promise~RoleResult~
    +restore(actor: string, id: string, reason: string) Promise~RestoreResult~
    +claim(actor: string, id: string) Promise~ClaimResult~
    +review(actor: string, id: string, input: RevisionReview) Promise~ReviewResult~
    +exportAnalytics(query: AnalyticsQuery) Promise~string~
  }
  class UserService {
    <<factoryResult>>
    +me(id: string, role: UserRole) MeResult
    +operations() Promise~Operations~
    +restore(actor: string, id: string, reason: string) Promise~RestoreResult~
  }
  class UserRepository {
    <<factoryResult>>
    +operations() Promise~Operations~
  }
  class AiModerationProvider {
    <<interface>>
    +string name
    +string model
    +boolean advisoryOnly
    +analyzeProfile(input: ModerationInput) Promise~ModerationVerdict~
  }
  class AdminRouter
  class ModerationRouter
  class UserRouter
  class AdminRepository
  class ModerationRepository
  class AiModerationService
  AdminRouter ..> AdminService
  ModerationRouter ..> AdminService
  UserRouter ..> UserService
  UserService --> UserRepository
  UserService --> AdminService
  AdminService --> AdminRepository
  AdminService --> ModerationRepository
  AiModerationService --> AiModerationProvider
  AiModerationProvider <|.. GeminiModerationProvider
  AiModerationProvider <|.. SelfHostedModerationProvider
  AiModerationProvider <|.. MockModerationProvider
```

Chữ ký AdminService được khai triển từ `Parameters` của hai repository. Tên rút gọn `RoleInput` và `RevisionReview` chỉ kiểu suy từ RoleSchema và RevisionReviewSchema. Kết quả lần lượt có các trường `{userId, role}`, `{accountStatus}`, `{id, assignedTo}` và `{id, status}`. `MeResult` gồm `id, role, emailVerified`. `Operations` gồm ba số `pendingMatches, retryingMatches, overdueReports`. `advisoryOnly` là tùy chọn. Ngoài AdminService và ba provider, những tên viết hoa ở hình này chỉ vai trò module, interface hoặc kết quả factory.

## 4. Bội số của 17 model public

```mermaid
classDiagram
  direction TB
  Student "1" -- "0..1" UserRoleAssignment : student
  Student "1" -- "0..1" Profile : student
  Profile "1" -- "0..1" SearchPreference : profile
  Profile "1" -- "0..*" ProfileInterest : profile
  Interest "1" -- "0..*" ProfileInterest : interest
  Profile "1" -- "0..*" Interaction : actor
  Profile "1" -- "0..*" Interaction : target
  Profile "1" -- "0..*" Block : blocker
  Profile "1" -- "0..*" Block : blocked
  Profile "1" -- "0..*" Match : studentA
  Profile "1" -- "0..*" Match : studentB
  Match "1" *-- "0..1" Conversation : match
  Conversation "1" *-- "0..*" Message : conversation
  Profile "1" -- "0..*" Message : sender
  Conversation "1" *-- "0..*" ConversationRead : conversation
  Profile "1" -- "0..*" ConversationRead : student
  Message "0..1" -- "0..*" ConversationRead : lastReadMessage
  Student "1" -- "0..*" Report : reporter
  Student "1" -- "0..*" Report : reportedStudent
  Report "1" *-- "0..*" ReportEvidence : report
  Report "1" *-- "0..*" ReportHistory : report
  Student "1" -- "0..*" ReportHistory : reviewer
  Student "0..1" -- "0..*" Notification : actor
  Match "0..1" -- "0..*" Notification : match
  Conversation "0..1" -- "0..*" Notification : conversation
  Notification "1" *-- "0..*" NotificationRecipient : notification
  Student "1" -- "0..*" NotificationRecipient : recipient
```

Nguồn bội số là [Student và Report](../../backend/prisma/schema.prisma#L89), [Profile và Interaction](../../backend/prisma/schema.prisma#L178), [Match và Chat](../../backend/prisma/schema.prisma#L279), [Notification](../../backend/prisma/schema.prisma#L375). Hai đường từ Profile đến Match là hai vai trò bắt buộc khác nhau. `Conversation.matchId` duy nhất và bắt buộc ở phía Conversation, còn phía Match có thể chưa có hội thoại. `lastReadMessageId` nullable và có thể về null khi xóa tin.

| Ký hiệu | Ngữ nghĩa và ví dụ |
| --- | --- |
| `--` hoặc `-->` Association | Một Report tham chiếu hai Student. Mỗi Student có vòng đời riêng. |
| `*--` Composition | Bằng chứng thuộc duy nhất một báo cáo và bị xóa theo chủ. Hủy match bằng đổi trạng thái vẫn giữ hội thoại. |
| `..\|>` Realization | CloseStrategy đáp ứng interface ModerationActionStrategy. |
| `--\|>` Generalization | SuspendStrategy kế thừa kiểm tra vai trò từ SanctionStrategy. |
| `..>` Dependency | Worker sử dụng Match cục bộ trong một lần xử lý. |

Khóa ngoại cascade là dấu hiệu cần xem xét cùng quyền sở hữu vòng đời. Một Message có người gửi và hội thoại, nhưng ở đây chỉ hội thoại là chủ cấu thành. Các bảng private như `match_work`, `profile_revisions` và `account_sanctions` không phải model Prisma.
