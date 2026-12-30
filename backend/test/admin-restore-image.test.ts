import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma, type PrismaClient } from '@prisma/client';
import { createAdminRepository } from '../src/modules/admin/admin.repository.js';
import { RestoreImageSchema } from '../src/modules/admin/admin.schemas.js';
import { AppError } from '../src/shared/errors/AppError.js';

const actor = '00000000-0000-4000-8000-000000000001';
const target = '00000000-0000-4000-8000-000000000002';
const assetId = '00000000-0000-4000-8000-00000000000a';
const input = { assetId, reason: 'Appeal accepted' };

function setup(role = 'ADMIN', affected = 1) {
  const writes: Prisma.Sql[] = [];
  const tx = {
    async $queryRaw(parts: TemplateStringsArray) {
      return parts.join('?').includes('SELECT role::text') ? [{ role }] : [{ id: target }];
    },
    async $executeRaw(parts: TemplateStringsArray, ...values: unknown[]) {
      writes.push(Prisma.sql(parts, ...values));
      return affected;
    },
  };
  const db = {
    async $transaction(run: (transaction: typeof tx) => Promise<unknown>) { return run(tx); },
  } as unknown as PrismaClient;
  return { repository: createAdminRepository(db), writes };
}

describe('Restoring moderated photos', () => {
  it('requires one normalized asset ID and a non-empty justification', () => {
    assert.deepEqual(RestoreImageSchema.parse({ assetId: assetId.toUpperCase(), reason: ' Appeal accepted ' }), input);
    for (const body of [{}, { ...input, reason: '  ' }, { ...input, assetId: '*' }, { ...input, ownerId: actor }])
      assert.equal(RestoreImageSchema.safeParse(body).success, false);
  });

  it('rechecks administrator privileges and blocks restoration of one’s own photo', async () => {
    for (const [role, owner] of [['MODERATOR', target], ['ADMIN', actor]]) {
      const { repository, writes } = setup(role);
      await assert.rejects(repository.restoreImage(actor, owner, input),
        (error: unknown) => error instanceof AppError && error.statusCode === 403);
      assert.equal(writes.length, 0);
    }
  });

  it('does not revoke sanctions or log success when no matching hidden image was found', async () => {
    const { repository, writes } = setup('ADMIN', 0);
    await assert.rejects(repository.restoreImage(actor, target, input),
      (error: unknown) => error instanceof AppError && error.statusCode === 409);
    assert.equal(writes.length, 1);
    assert.match(writes[0].sql, /media_assets/);
  });

  it('limits the change and audit to the selected hidden asset of this account', async () => {
    const { repository, writes } = setup();
    await repository.restoreImage(actor, target, input);
    assert.equal(writes.length, 3);
    const [image, sanctions, audit] = writes;
    assert.match(image.sql, /media_assets SET moderation_hidden=false/);
    assert.match(image.sql, /owner_id=.*finalized_at IS NOT NULL AND moderation_hidden/s);
    assert.deepEqual(image.values, [assetId, target]);
    assert.match(sanctions.sql, /HIDE_CONTENT.*IMAGE.*context->>'id'/s);
    assert.deepEqual(sanctions.values, [target, assetId]);
    assert.deepEqual(audit.values, [actor, target, 'IMAGE_RESTORED', JSON.stringify(input)]);
  });

  it('leaves image sanctions untouched when restoring a profile', async () => {
    const { repository, writes } = setup();
    await repository.restoreProfile(actor, target, input.reason);
    assert.ok(writes[1].sql.includes('PROFILE'));
    assert.ok(!writes[1].sql.includes('IMAGE'));
  });
});
