// Run only against a freshly migrated disposable Supabase stack.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient, InteractionKind } from "@prisma/client";
import { createAccountService } from "../../src/modules/account/account.service.js";
import { createDiscoveryRepository } from "../../src/modules/discovery/discovery.repository.js";
import { createInteractionRepository } from "../../src/modules/interaction/interaction.repository.js";
import { listBlockedUsers } from "../../src/modules/interaction/interaction-blocklist.js";
import {
  createChatRepository,
  setConversationHidden,
} from "../../src/modules/chat/chat.repository.js";
import { processMatchingBatch } from "../../src/modules/matching/matching.worker.js";
import { logger } from "../../src/shared/logger/logger.js";

test("Real PostgreSQL discovery, matching, chat, privacy and concurrent mutations", async (t) => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(process.env.PILOT_E2E_DISPOSABLE, "1");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "54322");
  const db = new PrismaClient({ datasources: { db: { url: url.href } } });
  logger.silent = true;
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  const [a, b, c] = ids;
  const interestId = randomUUID();
  const accounts = createAccountService(db, () => {});
  const discovery = createDiscoveryRepository(db);
  const interactions = createInteractionRepository(db);
  const chat = createChatRepository(db);
  const match = () => processMatchingBatch(db, () => {});
  let conversationId = "";
  let lastIncomingMessageId = "";
  try {
    await db.$transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        const number = `race${id.replaceAll("-", "").slice(0, 12)}`;
        const email = `${number}@gm.uit.edu.vn`;
        await tx.$executeRaw`INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data)
          VALUES(${id}::uuid,${email},now(),'{"terms_accepted":true,"terms_version":"2026-12-29","fullname":"PRIVATE LEGAL NAME","birthday":"2000-01-01"}'::jsonb)`;
        await tx.$executeRaw`INSERT INTO student_private.account_controls(student_id) VALUES(${id}::uuid) ON CONFLICT DO NOTHING`;
        await tx.$executeRaw`INSERT INTO student_private.profile_settings(student_id)
          VALUES(${id}::uuid) ON CONFLICT DO NOTHING`;
        const revisionId = randomUUID();
        await tx.$executeRaw`INSERT INTO student_private.profile_revisions(id,student_id,display_name,bio,status,version)
          VALUES(${revisionId}::uuid,${id}::uuid,${`Public ${index}`},'Approved bio','APPROVED',1)`;
        await tx.$executeRaw`UPDATE student_private.profile_settings SET approved_revision_id=${revisionId}::uuid WHERE student_id=${id}::uuid`;
        await tx.$executeRaw`UPDATE public.profiles SET visibility='CON_HOAT_DONG',faculty='Fixture faculty',cohort='Fixture cohort' WHERE student_id=${id}::uuid`;
      }
      await tx.interest.create({
        data: { id: interestId, name: `Shared ${interestId}` },
      });
      await tx.profileInterest.createMany({
        data: [a, b].map((studentId) => ({ studentId, interestId })),
      });
    });

    await t.test(
      "public projection, strict filters, shared-interest ranking and partial criteria validation",
      async () => {
        const criteria = await discovery.updateSearchCriteria(a, {
          preferredCohort: "Fixture cohort",
          interestIds: [],
        });
        const feed = await discovery.findFeed(a, criteria, 50, 0);
        assert.equal(feed[0].studentId, b);
        assert.equal(feed[0].fullName, "Public 1");
        assert.equal(feed[0].schoolDomain, null);
        assert.equal(
          JSON.stringify(feed).includes("PRIVATE LEGAL NAME"),
          false,
        );
        assert.ok(feed.some((row) => row.studentId === c));
        const filtered = await discovery.updateSearchCriteria(a, {
          interestIds: [interestId],
        });
        assert.deepEqual(
          (await discovery.findFeed(a, filtered, 50, 0)).map(
            (row) => row.studentId,
          ),
          [b],
        );
        await db.$executeRaw`UPDATE public.profiles SET faculty='Công nghệ thông tin',cohort='Khóa 2022' WHERE student_id=${b}::uuid`;
        await db.$executeRaw`UPDATE student_private.profile_settings SET privacy=privacy||'{"school":true}'::jsonb WHERE student_id=${b}::uuid`;
        const byStudy = { ...filtered, preferredFaculty: "cntt", preferredCohort: "K2022" };
        const [student] = await discovery.findFeed(a, byStudy, 50, 0);
        assert.equal(student.studentId, b);
        assert.equal(student.schoolDomain, "gm.uit.edu.vn");
        assert.ok(!JSON.stringify(student).includes("@"));
        await db.$executeRaw`UPDATE student_private.profile_settings SET privacy=privacy||'{"school":false,"faculty":false,"age":false}'::jsonb WHERE student_id=${b}::uuid`;
        assert.deepEqual(await discovery.findFeed(a, byStudy, 50, 0), []);
        await db.$executeRaw`UPDATE public.profiles SET faculty='Fixture faculty',cohort='Fixture cohort' WHERE student_id=${b}::uuid`;
        const privateFeed = await discovery.findFeed(a, filtered, 50, 0);
        assert.equal(privateFeed[0].faculty, null);
        assert.equal(privateFeed[0].schoolDomain, null);
        assert.equal(privateFeed[0].age, null);
        assert.equal(
          (
            await discovery.findFeed(
              a,
              { ...filtered, preferredFaculty: "Fixture faculty" },
              50,
              0,
            )
          ).length,
          0,
        );
        assert.equal(
          (await discovery.findFeed(a, { ...filtered, minAge: 20 }, 50, 0))
            .length,
          0,
        );
        await discovery.updateSearchCriteria(a, { minAge: 18, maxAge: 100 });
        const updates = await Promise.allSettled([
          discovery.updateSearchCriteria(a, { minAge: 30 }),
          discovery.updateSearchCriteria(a, { maxAge: 20 }),
        ]);
        assert.equal(
          updates.filter((result) => result.status === "fulfilled").length,
          1,
        );
        const saved = await discovery.findSearchCriteria(a);
        assert.ok(saved && saved.minAge <= saved.maxAge);
        await discovery.updateSearchCriteria(a, {
          minAge: 18,
          maxAge: 100,
          interestIds: [],
        });
      },
    );

    await t.test(
      "one-sided like notifies once; parallel mutual likes create one match and settle the notice",
      async () => {
        const inboxOf = (recipientId: string) =>
          db.notificationRecipient.findMany({
            where: { recipientId },
            select: {
              status: true,
              notification: { select: { type: true, actorId: true } },
            },
            orderBy: { createdAt: "asc" },
          });
        await interactions.saveInteraction(a, b, InteractionKind.THICH);
        await interactions.saveInteraction(a, b, InteractionKind.THICH); // a repeat never re-notifies
        await match();
        assert.equal(
          await db.match.count({
            where: { OR: [{ studentAId: a }, { studentBId: a }] },
          }),
          0,
        );
        // B learns who liked them, once, and nothing else is created.
        assert.deepEqual(await inboxOf(b), [
          {
            status: "CHUA_DOC",
            notification: { type: "DUOC_THICH", actorId: a },
          },
        ]);
        assert.deepEqual(await inboxOf(a), []);
        await Promise.all([
          interactions.saveInteraction(b, a, InteractionKind.THICH),
          interactions.saveInteraction(a, b, InteractionKind.THICH),
        ]);
        await Promise.all([match(), match()]);
        const page = await chat.listConversations(a, 20);
        assert.equal(page.conversations.length, 1);
        conversationId = page.conversations[0].id;
        assert.equal(page.conversations[0].participant.fullName, "Public 1");
        // Liking back settled the liked-you notice; only the match is unread.
        const inbox = await inboxOf(b);
        assert.equal(inbox.length, 2);
        assert.deepEqual(inbox[0], {
          status: "DA_DOC",
          notification: { type: "DUOC_THICH", actorId: a },
        });
        assert.equal(inbox[1].notification.type, "GHEP_DOI");
        assert.equal(inbox[1].status, "CHUA_DOC");
        assert.equal(await chat.getConversation(c, conversationId), null);
        assert.equal(await chat.listMessages(c, conversationId, 20), null);
      },
    );

    await t.test(
      "hide is per-user, new message reveals history, receipts and recall are persisted",
      async () => {
        await setConversationHidden(a, conversationId, true, db);
        assert.equal(
          (await chat.listConversations(a, 1)).conversations.length,
          0,
        );
        assert.equal(
          (await chat.listConversations(a, 1, undefined, true)).conversations[0]
            .id,
          conversationId,
        );
        assert.equal(
          (await chat.listConversations(b, 1)).conversations[0].id,
          conversationId,
        );
        await assert.rejects(() =>
          setConversationHidden(c, conversationId, true, db),
        );
        const sent = await chat.sendMessage(
          b,
          conversationId,
          "Persistent synthetic text",
        );
        assert.equal(sent.kind, "created");
        assert.equal(
          (await chat.listConversations(a, 1)).conversations[0].id,
          conversationId,
        );
        assert.equal(
          (await chat.getConversation(a, conversationId))!.unreadCount,
          1,
        );
        if (sent.kind !== "created")
          throw new Error("Message was not persisted.");
        const loaded = (await chat.listMessages(a, conversationId, 20))!.messages[0];
        assert.equal(loaded.id, sent.message.id);
        const later = await chat.sendMessage(b, conversationId, "Arrived after the history was loaded");
        if (later.kind !== "created") throw new Error("Newer message was not persisted.");
        lastIncomingMessageId = later.message.id;

        await chat.markRead(a, conversationId, loaded.id);
        assert.equal((await chat.getConversation(a, conversationId))!.unreadCount, 1);
        assert.equal((await chat.listConversations(a, 1)).conversations[0].unreadCount, 1);
        assert.equal((await chat.getConversation(b, conversationId))!.otherLastReadMessageId, loaded.id);
        assert.equal((await chat.getConversation(b, conversationId))!.otherLastReadAt?.getTime(), loaded.sentAt.getTime());
        await assert.rejects(() => chat.markRead(b, conversationId, lastIncomingMessageId), /incoming message/);

        await chat.markRead(a, conversationId, lastIncomingMessageId);
        assert.equal((await chat.getConversation(a, conversationId))!.unreadCount, 0);
        const retry = await chat.markRead(a, conversationId, loaded.id);
        assert.equal(retry?.lastReadMessageId, lastIncomingMessageId);
        assert.equal(retry?.recipientId, null);

        assert.equal(
          (await chat.deleteMessage(a, conversationId, lastIncomingMessageId)).kind,
          "forbidden",
        );
        assert.equal(
          (await chat.deleteMessage(b, conversationId, lastIncomingMessageId)).kind,
          "deleted",
        );
        assert.equal(
          (await chat.listMessages(a, conversationId, 20))!.messages[0].body,
          null,
        );
      },
    );

    await t.test(
      "unmatch needs two fresh likes and preserves the original conversation",
      async () => {
        await interactions.unmatchPair(a, b);
        assert.equal(
          (await chat.sendMessage(a, conversationId, "Must fail")).kind,
          "inactive",
        );
        assert.equal(
          (await chat.markRead(a, conversationId, lastIncomingMessageId))!.recipientId,
          null,
        );
        await interactions.saveInteraction(a, b, InteractionKind.THICH);
        await interactions.unmatchPair(a, b); // idempotent retry cannot erase the fresh like
        await match();
        assert.equal(
          (await chat.getConversation(a, conversationId))!.status,
          "KHONG_HOAT_DONG",
        );
        assert.equal(
          (await chat.getConversation(b, conversationId))!.hasLiked,
          false,
        );
        await interactions.saveInteraction(b, a, InteractionKind.THICH);
        await Promise.all([match(), match()]);
        assert.equal(
          (await chat.getConversation(a, conversationId))!.status,
          "HOAT_DONG",
        );
        assert.equal(
          (await chat.listConversations(a, 20)).conversations[0].id,
          conversationId,
        );
        // Both earlier messages survive the rematch: the original text and the
        // recalled message, which stays in the history as a tombstone.
        assert.equal(
          (await chat.listMessages(a, conversationId, 20))!.messages.length,
          2,
        );
      },
    );

    await t.test(
      "block wins against matching and sending; unblock does not rematch",
      async () => {
        await Promise.all([
          interactions.blockPair(a, b),
          match(),
          chat.sendMessage(b, conversationId, "Racing message"),
        ]);
        assert.equal(
          (await chat.getConversation(a, conversationId))!.status,
          "KHONG_HOAT_DONG",
        );
        assert.equal(
          (await chat.sendMessage(b, conversationId, "Must fail after block"))
            .kind,
          "inactive",
        );
        await assert.rejects(() =>
          interactions.saveInteraction(b, a, InteractionKind.THICH),
        );
        const blocked = await listBlockedUsers(a, 20, undefined, db);
        assert.equal(blocked.items[0].id, b);
        assert.equal(blocked.items[0].fullName, "Public 1");
        assert.equal(
          (await listBlockedUsers(b, 20, undefined, db)).items.length,
          0,
        );
        await interactions.unblockPair(a, b);
        await match();
        assert.equal(
          (await chat.getConversation(a, conversationId))!.status,
          "KHONG_HOAT_DONG",
        );
        assert.equal(
          (await chat.getConversation(a, conversationId))!.hasLiked,
          false,
        );
      },
    );

    await t.test(
      "hidden filtering precedes pagination, and deactivation blocks messaging immediately",
      async () => {
        await Promise.all([
          interactions.saveInteraction(a, c, InteractionKind.THICH),
          interactions.saveInteraction(c, a, InteractionKind.THICH),
        ]);
        await match();
        const other = (await chat.listConversations(a, 20)).conversations.find(
          (row) => row.id !== conversationId,
        )!;
        await setConversationHidden(a, other.id, true, db);
        const visible = await chat.listConversations(a, 1);
        assert.equal(visible.conversations[0].id, conversationId);
        assert.equal(visible.nextCursor, null);
        await accounts.deactivate(c);
        assert.equal(
          (await chat.sendMessage(a, other.id, "Inactive recipient")).kind,
          "inactive",
        );
        assert.equal(
          (await chat.getConversation(a, other.id))!.status,
          "KHONG_HOAT_DONG",
        );
      },
    );
  } finally {
    // Fixtures remain in this disposable stack to preserve the audited history.
    await db.profile.updateMany({
      where: { studentId: { in: ids } },
      data: { visibility: "BI_AN" },
    });
    await db.$disconnect();
  }
});
