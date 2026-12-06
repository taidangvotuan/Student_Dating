import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express, { type RequestHandler } from 'express';
import { UserRole, VerificationStatus } from '@prisma/client';
import {
  buildDiscoveryFeedQuery,
  type DiscoverySearchCriteria,
} from '../src/modules/discovery/discovery.queries.js';
import { createDiscoveryRouter } from '../src/modules/discovery/discovery.router.js';
import {
  DiscoveryQuerySchema,
  UpdateDiscoveryCriteriaSchema,
} from '../src/modules/discovery/discovery.schemas.js';
import { createDiscoveryService } from '../src/modules/discovery/discovery.service.js';
import type { DiscoveryRepository } from '../src/modules/discovery/discovery.repository.js';
import type { DiscoveryFeedRow } from '../src/modules/discovery/discovery.queries.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { requireVerifiedStudent } from '../src/shared/middleware/require-verified-student.js';
import { captureInfoLogs } from './helpers/capture-logger.js';

function createDiscoveryRepository(
  overrides: Partial<DiscoveryRepository> = {}
): DiscoveryRepository {
  return {
    findViewerContext: async () => ({
      latitude: null,
      longitude: null,
    }),
    findSearchCriteria: async () => ({
      minAge: 18,
      maxAge: 100,
      preferredGender: null,
      preferredFaculty: null,
      maxDistanceKm: null,
      verifiedOnly: true,
    }),
    updateSearchCriteria: async (_studentId, criteria) => ({
      minAge: 18,
      maxAge: 100,
      preferredGender: null,
      preferredFaculty: null,
      maxDistanceKm: null,
      verifiedOnly: true,
      ...criteria,
    }),
    findFeed: async () => [],
    ...overrides,
  };
}

describe('Discovery query validation', () => {
  it('uses bounded defaults when pagination parameters are omitted', () => {
    assert.deepEqual(DiscoveryQuerySchema.parse({}), { limit: 20, offset: 0 });
  });

  it('rejects pagination outside the supported bounds', () => {
    assert.equal(DiscoveryQuerySchema.safeParse({ limit: 51 }).success, false);
    assert.equal(DiscoveryQuerySchema.safeParse({ offset: -1 }).success, false);
  });

  it('accepts partial criteria updates, including clearing nullable filters', () => {
    assert.deepEqual(
      UpdateDiscoveryCriteriaSchema.parse({ preferredGender: null }),
      { preferredGender: null }
    );
    assert.equal(UpdateDiscoveryCriteriaSchema.safeParse({}).success, false);
    assert.equal(
      UpdateDiscoveryCriteriaSchema.safeParse({ minAge: 30, maxAge: 20 }).success,
      false
    );
  });
});

describe('Discovery feed query', () => {
  it('applies mandatory profile, interaction, match, block, age, and distance exclusions', () => {
    const query = buildDiscoveryFeedQuery(
      '00000000-0000-0000-0000-000000000001',
      defaultCriteria,
      21,
      0
    );

    assert.match(query.sql, /candidate\.visibility = 'CON_HOAT_DONG'/);
    assert.match(query.sql, /student\.account_status = 'HOAT_DONG'/);
    assert.match(query.sql, /candidate_age BETWEEN candidate\.min_age AND candidate\.max_age/);
    assert.match(query.sql, /candidate\.distance_km <= candidate\.max_distance_km/);
    assert.match(query.sql, /ST_Distance\(/);
    assert.match(query.sql, /ST_MakePoint\(viewer\.longitude, viewer\.latitude\)/);
    assert.match(query.sql, /ST_MakePoint\(location\.longitude, location\.latitude\)/);
    assert.match(query.sql, /::geography/);
    assert.doesNotMatch(query.sql, /ASIN\(SQRT/);
    assert.match(query.sql, /FROM public\.interactions AS interaction/);
    assert.match(query.sql, /FROM public\.matches AS match/);
    assert.match(query.sql, /FROM public\.blocks AS block/);
    assert.match(query.sql, /FROM public\.verifications AS verification/);
    // C2 / SEQ-19: bộ lọc verifiedOnly phải được áp dụng, không nằm trong comment.
    assert.match(query.sql, /NOT candidate\.verified_only/);
    assert.doesNotMatch(query.sql, /\/\*\s*AND \(/);
    assert.doesNotMatch(query.sql, /search_preferences/);
    assert.match(query.sql, /candidate\.ranking_score DESC/);
  });

  it('binds viewer and pagination values instead of embedding them in SQL text', () => {
    const viewerId = "00000000-0000-0000-0000-000000000001' OR true --";
    const criteria = { ...defaultCriteria, preferredFaculty: 'Faculty' };
    const query = buildDiscoveryFeedQuery(viewerId, criteria, 20, 10);

    assert.equal(query.sql.includes(viewerId), false);
    assert.ok(query.values.includes(viewerId));
    assert.ok(query.values.includes(criteria.preferredFaculty));
    assert.ok(query.values.includes(criteria.minAge));
    assert.ok(query.values.includes(criteria.maxDistanceKm));
    assert.ok(query.values.includes(20));
    assert.ok(query.values.includes(10));
  });

  it('calculates every configured ranking component, including the decaying new-user boost', () => {
    const query = buildDiscoveryFeedQuery(
      '00000000-0000-0000-0000-000000000001',
      defaultCriteria,
      20,
      0
    );

    assert.match(query.sql, /candidate\.interest_score \*/);
    assert.match(query.sql, /candidate\.distance_score \*/);
    assert.match(query.sql, /candidate\.faculty_score \*/);
    assert.match(query.sql, /candidate\.age_score \*/);
    assert.match(query.sql, /candidate\.gender_score \*/);
    assert.match(query.sql, /candidate\.new_user_score \*/);
    assert.match(query.sql, /CURRENT_TIMESTAMP - candidate\.created_at/);
    assert.ok([0.3, 0.2, 0.15, 0.1].every((weight) => query.values.includes(weight)));
  });
});

describe('DiscoveryService', () => {
  it('logs feed retrieval with the Discovery service source and result context', async () => {
    const service = createDiscoveryService(createDiscoveryRepository({
      findFeed: async () => [],
    }));

    const logs = await captureInfoLogs(async () => {
      await service.getDiscoveryFeed('viewer-id', 20, 10);
    });

    assert.deepEqual(logs, [{
      message: '[Discovery Service] Get discovery feed success',
      metadata: {
        action: 'discovery.feed.retrieved',
        studentId: 'viewer-id',
        limit: 20,
        offset: 10,
        returnedCount: 0,
        hasMore: false,
      },
    }]);
  });

  it('returns search criteria for the authenticated profile', async () => {
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findSearchCriteria: async () => ({
          ...defaultCriteria,
          maxAge: 25,
        }),
      })
    );

    assert.deepEqual(await service.getSearchCriteria('viewer-id'), {
      ...defaultCriteria,
      maxAge: 25,
    });
  });

  it('updates search criteria while preserving omitted values and validating the combined age range', async () => {
    let updatedCriteria: Partial<DiscoverySearchCriteria> | undefined;
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findSearchCriteria: async () => ({ ...defaultCriteria, maxAge: 25 }),
        updateSearchCriteria: async (_studentId, criteria) => {
          updatedCriteria = criteria;
          return { ...defaultCriteria, maxAge: 25, ...criteria };
        },
      })
    );

    await assert.rejects(
      () => service.updateSearchCriteria('viewer-id', { minAge: 30 }),
      (error: unknown) => error instanceof AppError && error.statusCode === 422
    );
    assert.equal(updatedCriteria, undefined);

    const updated = await service.updateSearchCriteria('viewer-id', {
      preferredGender: null,
      maxAge: 30,
    });
    assert.deepEqual(updated, {
      ...defaultCriteria,
      maxAge: 30,
      preferredGender: null,
    });
  });

  it('returns a not-found error when the viewer has no profile', async () => {
    const repository = createDiscoveryRepository({
      findSearchCriteria: async () => null,
    });
    const service = createDiscoveryService(repository);

    await assert.rejects(
      () => service.getDiscoveryFeed('viewer-id', 20, 0),
      (error: unknown) => error instanceof AppError && error.statusCode === 404
    );
  });

  it('requires viewer coordinates when a maximum distance is configured', async () => {
    let feedWasQueried = false;
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findSearchCriteria: async () => ({ ...defaultCriteria, maxDistanceKm: 20 }),
        findViewerContext: async () => ({
          latitude: null,
          longitude: null,
        }),
        findFeed: async () => {
          feedWasQueried = true;
          return [];
        },
      })
    );

    await assert.rejects(
      () => service.getDiscoveryFeed('viewer-id', 20, 0),
      (error: unknown) => error instanceof AppError && error.statusCode === 422
    );
    assert.equal(feedWasQueried, false);
  });

  it('fetches one extra row to determine whether another page exists', async () => {
    let requestedLimit = 0;
    let receivedCriteria: DiscoverySearchCriteria | undefined;
    const rows: DiscoveryFeedRow[] = [
      {
        studentId: 'candidate-1',
        fullName: 'Student One',
        age: 20,
        gender: null,
        bio: null,
        faculty: null,
        connectionGoal: null,
        interests: [],
        distanceKm: null,
      },
      {
        studentId: 'candidate-2',
        fullName: 'Student Two',
        age: 21,
        gender: null,
        bio: null,
        faculty: null,
        connectionGoal: null,
        interests: [],
        distanceKm: null,
      },
    ];
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findFeed: async (_studentId, criteria, limit) => {
          requestedLimit = limit;
          receivedCriteria = criteria;
          return rows;
        },
      })
    );

    const result = await service.getDiscoveryFeed('viewer-id', 1, 0);

    assert.equal(requestedLimit, 2);
    assert.deepEqual(receivedCriteria, defaultCriteria);
    assert.deepEqual(result, { items: [rows[0]], hasMore: true });
  });
});

describe('Discovery route authorization', () => {
  async function requestRoute(
    verificationStatus: VerificationStatus,
    path: string
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const app = express();
    const authenticate: RequestHandler = (req, _res, next) => {
      req.user = { id: 'viewer-id' };
      req.account = {
        userId: 'viewer-id',
        accountStatus: 'HOAT_DONG',
        role: UserRole.USER,
        verificationStatus,
      };
      next();
    };
    app.use(createDiscoveryRouter({
      authenticate,
      requireVerifiedStudent,
      handlers: {
        getSearchCriteria: (_req, res) => {
          res.status(200).json({ status: 'success', data: defaultCriteria });
        },
        updateSearchCriteria: (_req, res) => {
          res.status(200).json({ status: 'success', data: defaultCriteria });
        },
        getDiscoveryFeed: (_req, res) => {
          res.status(200).json({ status: 'success', data: [] });
        },
      },
    }));
    app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({ status: 'fail', error: error.message, code: error.code });
        return;
      }
      next(error);
    });

    const server = app.listen(0);
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });

    try {
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('Expected the test server to bind to a TCP port.');
      }
      const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
      return {
        status: response.status,
        body: await response.json() as Record<string, unknown>,
      };
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  }

  it('requires a verified student for the feed but leaves criteria available', async () => {
    const feedResponse = await requestRoute(VerificationStatus.CHO_DUYET, '/');
    const criteriaResponse = await requestRoute(
      VerificationStatus.CHO_DUYET,
      '/criteria'
    );

    assert.equal(feedResponse.status, 403);
    assert.equal(feedResponse.body.code, 'VERIFICATION_REQUIRED');
    assert.equal(criteriaResponse.status, 200);
  });

  it('allows a verified student to access the feed', async () => {
    const response = await requestRoute(VerificationStatus.DA_XAC_THUC, '/');

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: 'success', data: [] });
  });
});

const defaultCriteria: DiscoverySearchCriteria = {
  minAge: 18,
  maxAge: 100,
  preferredGender: null,
  preferredFaculty: null,
  maxDistanceKm: null,
  verifiedOnly: true,
};
