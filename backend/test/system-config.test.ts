import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSystemConfigService } from '../src/modules/system-config/system-config.service.js';
import { SystemConfigValueSchemas } from '../src/modules/system-config/system-config.schemas.js';
import { AppError } from '../src/shared/errors/AppError.js';
import type { SystemConfigRepository } from '../src/modules/system-config/system-config.repository.js';

function repositoryWith(findValue: SystemConfigRepository['findValue']): SystemConfigRepository {
  return { findValue, listAll: async () => [], updateValue: async () => undefined };
}

describe('System config service (M11, C8)', () => {
  it('returns a validated minimum age', async () => {
    const service = createSystemConfigService(repositoryWith(async () => 18));
    assert.equal(await service.getMinimumAge(), 18);
  });

  it('fails closed with CONFIG_MISSING when the key is absent', async () => {
    const service = createSystemConfigService(repositoryWith(async () => undefined));

    await assert.rejects(
      () => service.getMinimumAge(),
      (error: unknown) => error instanceof AppError && error.code === 'CONFIG_MISSING'
    );
  });

  it('fails closed with CONFIG_INVALID for values below 18 or of the wrong type', async () => {
    for (const value of [16, '18', 18.5, null]) {
      const service = createSystemConfigService(repositoryWith(async () => value));
      await assert.rejects(
        () => service.getMinimumAge(),
        (error: unknown) => error instanceof AppError && error.code === 'CONFIG_INVALID'
      );
    }
  });

  it('normalizes and validates email domains', () => {
    assert.deepEqual(
      SystemConfigValueSchemas.mien_email_cho_phep.parse([' UIT.EDU.VN ', 'gm.uit.edu.vn']),
      ['uit.edu.vn', 'gm.uit.edu.vn']
    );
    assert.equal(SystemConfigValueSchemas.mien_email_cho_phep.safeParse([]).success, false);
    assert.equal(
      SystemConfigValueSchemas.mien_email_cho_phep.safeParse(['not a domain']).success,
      false
    );
  });

  it('requires every ranking weight between 0 and 1', () => {
    const weights = { interests: 0.3, distance: 0.2, faculty: 0.15, age: 0.15, gender: 0.1, newUser: 0.1 };
    assert.equal(SystemConfigValueSchemas.trong_so_xep_hang.safeParse(weights).success, true);
    assert.equal(
      SystemConfigValueSchemas.trong_so_xep_hang.safeParse({ ...weights, age: -1 }).success,
      false
    );
    assert.equal(
      SystemConfigValueSchemas.trong_so_xep_hang.safeParse({ ...weights, extra: 1 }).success,
      false
    );
  });
});
