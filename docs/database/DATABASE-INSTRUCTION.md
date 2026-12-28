# Database Instructions — Prisma Client & Migrations

> Source files: [`prisma/schema.prisma`](../../backend/prisma/schema.prisma) · [`src/database/prisma.ts`](../../backend/src/database/prisma.ts)

Tra cứu 40 bảng ứng dụng (17 `public` và 23 `student_private`), cột và ràng buộc tại [mô tả bảng và cột](DATABASE-SCHEMA.md#31-table-and-column-descriptions). Migration SQL định nghĩa schema đích của pilot.

---

## 1. Using the Prisma Client in Code

### Import

Always import the singleton proxy. Never instantiate `PrismaClient` directly in feature code.

```typescript
import { prisma } from './database/prisma.js';

// Enums are also re-exported from the same module
import { AccountStatus, MatchStatus, InteractionKind } from './database/prisma.js';
```

The `prisma` export is a lazy proxy — the real client is only initialised on first access, so import order does not matter.

---

### Enum values

```typescript
// AccountStatus
'HOAT_DONG'      // active
'TAM_KHOA'       // temporarily locked
'KHOA_VINH_VIEN' // permanently locked

// ProfileVisibility
'CON_HOAT_DONG'  // discoverable
'BI_AN'          // hidden (default on creation)
'BI_KHOA'        // locked by admin
'NGUNG_SU_DUNG'  // deactivated

// InteractionKind
'THICH'          // like
'BO_QUA'         // skip

// MatchStatus
'DA_GHEP_DOI'    // matched
'DANG_HOAT_DONG' // active
'DA_HUY'         // cancelled

// ConversationStatus
'HOAT_DONG'      // open
'KHONG_HOAT_DONG'// closed

// MessageStatus
'DA_GUI'         // sent
'DA_XOA'         // soft-deleted
```

---

### Common query patterns

**Find a student with their profile:**
```typescript
const student = await prisma.student.findUnique({
  where: { id: studentId },
  include: { profile: true },
});
```

**Find active interests:**
```typescript
const interests = await prisma.interest.findMany({
  where: { isActive: true },
  orderBy: { name: 'asc' },
});
```

**Upsert search preferences:**
```typescript
await prisma.searchPreference.upsert({
  where: { studentId },
  create: { studentId, minAge: 18, maxAge: 30, verifiedOnly: true },
  update: { minAge: 18, maxAge: 30 },
});
```

**Record a like interaction:**
```typescript
await prisma.interaction.create({
  data: { actorId, targetId, kind: 'THICH' },
});
```

**Create a match, then let Chat create or reactivate its conversation:**

> [!IMPORTANT]
> `studentAId` must be lexicographically less than `studentBId`. Sort both UUIDs before calling this.

```typescript
const [a, b] = [studentId1, studentId2].sort();

const match = await prisma.match.upsert({
  where: { studentAId_studentBId: { studentAId: a, studentBId: b } },
  create: { studentAId: a, studentBId: b },
  update: { status: 'DA_GHEP_DOI' },
});
await chatService.activateConversation(match.id);
```

**Cancel a match, then let Chat deactivate its conversation:**
```typescript
const [a, b] = [studentId1, studentId2].sort();
const matches = await prisma.match.updateManyAndReturn({
  where: { studentAId: a, studentBId: b },
  data: { status: 'DA_HUY' },
  select: { id: true },
});
await chatService.deactivateConversations(matches.map(({ id }) => id));
```

**Paginate messages in a conversation (newest first):**
```typescript
const messages = await prisma.message.findMany({
  where: { conversationId, status: 'DA_GUI' },
  orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
  take: 30,
  cursor: lastMessageId ? { id: lastMessageId } : undefined,
  skip: lastMessageId ? 1 : 0,
});
```

**Soft-delete a message:**
```typescript
await prisma.message.update({
  where: { id: messageId },
  data: { status: 'DA_XOA', body: null, deletedAt: new Date() },
});
```

**Acknowledge the last incoming message displayed in a conversation:**
```typescript
await chatRepository.markRead(studentId, conversationId, messageId);
```

---

### Connection lifecycle helpers

```typescript
import {
  prisma,
  disconnectPrisma,
  verifyPrismaConnection,
} from './database/prisma.js';

// Startup health check
await verifyPrismaConnection(); // throws on failure

// Graceful shutdown
process.on('SIGTERM', async () => {
  await disconnectPrisma();
  process.exit(0);
});
```

---

## 2. Migrations

Áp dụng đủ 23 tệp trong `backend/supabase/migrations/` theo thứ tự timestamp, từ `20261031000000_initial_student_dating.sql` đến `20261218000100_open_edu_signup_privacy.sql`. Xem [diễn biến số bảng](DATABASE-SCHEMA.md#2-diễn-biến-số-bảng) và [quyền truy cập](DATABASE-SCHEMA.md#rls). Migration `20261212000100` bổ sung `student_private.ai_moderation_results`.

### Kiểm tra tương thích schema cũ

Đăng ký dùng email `.edu.vn`, OTP 6 chữ số và ngày sinh tự khai đủ 18 tuổi. Không đối chiếu MSSV, danh sách sinh viên hoặc thư mời. Bốn bảng `student_roster`, `student_identities`, `identity_requests` và `pilot_invitations` còn trong `student_private` để tương thích lịch sử.

Sau khi áp dụng đủ migration trên PostgreSQL kiểm thử, chạy từ thư mục `backend`.

```bash
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/roster_verification_schema.sql
```

[Tên suite giữ theo lịch sử](../../backend/supabase/tests/roster_verification_schema.sql#L5). Suite kiểm tra quyền và RLS trên hai bảng cũ cùng việc loại bỏ bảng xác minh thẻ, GPS và cột khoảng cách. Điều kiện đăng ký hiện hành nằm trong [migration cuối](../../backend/supabase/migrations/20261218000100_open_edu_signup_privacy.sql#L15).

### Scripts

| Script | Command | When to use |
|---|---|---|
| `prisma:validate` | `npm run prisma:validate` | Check `schema.prisma` syntax before committing |
| `prisma:generate` | `npm run prisma:generate` | Regenerate TS client after any model change |
| `prisma:migrate` | `npm run prisma:migrate` | Create + apply a migration file in development |
| `db:push` | `npm run db:push` | Rapid prototype — pushes schema without a migration file (dev only) |
| `prisma:studio` | `npm run prisma:studio` | Open Prisma Studio GUI to browse data |
| `db:check` | `npm run db:check` | Verify the live Prisma connection |

---

### Workflow after changing `schema.prisma`

```bash
# 1. Validate the schema
npm run prisma:validate

# 2. Create a migration file and apply it (development)
npm run prisma:migrate
# When prompted, enter a descriptive name, e.g. "add_avatar_url_to_profiles"

# 3. Regenerate the TypeScript client
npm run prisma:generate

# 4. Rebuild
npm run build
```

A new file is written to `prisma/migrations/<timestamp>_<name>/migration.sql`. Commit this file together with the updated `schema.prisma`.

---

### Adding a column safely (Expand-and-Contract)

> [!WARNING]
> **Never rename or drop a column in a single deployment** — it breaks any running instance still reading the old name. Always use the four-phase pattern.

**Phase 1 — Add the column as nullable:**
```bash
npm run prisma:migrate
# migration.sql will contain:
# ALTER TABLE "profiles" ADD COLUMN "avatar_url" TEXT;
```

**Phase 2 — Dual-write in application code** (write both old and new fields), then backfill existing rows:
```typescript
// Backfill in chunks to avoid row locks
await prisma.$executeRaw`
  UPDATE profiles
  SET avatar_url = legacy_avatar_path
  WHERE avatar_url IS NULL AND legacy_avatar_path IS NOT NULL
  LIMIT 1000
`;
```

**Phase 3 — Switch reads** to the new column. Deploy and monitor.

**Phase 4 — Drop the old column** once no code references it:
```bash
# Remove old field from schema.prisma, then:
npm run prisma:migrate
# migration.sql will contain:
# ALTER TABLE "profiles" DROP COLUMN "legacy_avatar_path";
```

---

### Adding an index on a large table

Prisma does not use `CONCURRENTLY` by default. Write the index migration manually to avoid locking:

```sql
-- In supabase/migrations/<timestamp>_add_profiles_faculty_idx.sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS profiles_faculty_idx ON public.profiles (faculty);
```

Apply via the Supabase CLI:
```bash
supabase db push
```
