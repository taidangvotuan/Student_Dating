import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiscoveryFeedQuery,
  type DiscoveryRankingWeights,
  type DiscoverySearchCriteria,
} from '../src/modules/discovery/discovery.queries.js';
import {
  DiscoveryQuerySchema,
  UpdateDiscoveryCriteriaSchema,
} from '../src/modules/discovery/discovery.schemas.js';
import {
  createDiscoveryService,
  type DiscoveryServiceDependencies,
} from '../src/modules/discovery/discovery.service.js';
import type { DiscoveryRepository } from '../src/modules/discovery/discovery.repository.js';
import type { DiscoveryFeedRow } from '../src/modules/discovery/discovery.queries.js';
import { DEFAULT_PRIVACY_SETTINGS } from '../src/modules/profile/profile.privacy.js';
import { AppError } from '../src/shared/errors/AppError.js';
import { captureInfoLogs } from './helpers/capture-logger.js';

const defaultCriteria: DiscoverySearchCriteria = {
  minAge: 18,
  maxAge: 100,
  preferredGender: null,
  preferredFaculty: null,
  preferredCohort: null,
  preferredLop: null,
  interestIds: [],
  maxDistanceKm: null,
  verifiedOnly: true,
};

const weights: DiscoveryRankingWeights = {
  interests: 0.3,
  distance: 0.2,
  faculty: 0.15,
  age: 0.15,
  gender: 0.1,
  newUser: 0.1,
};

function createDiscoveryRepository(
  overrides: Partial<DiscoveryRepository> = {}
): DiscoveryRepository {
  return {
    findViewerContext: async () => ({
      latitude: null,
      longitude: null,
    }),
    findSearchCriteria: async () => defaultCriteria,
    countActiveInterests: async (ids) => ids.length,
    updateSearchCriteria: async (_studentId, criteria) => ({
      ...defaultCriteria,
      ...criteria,
      interestIds: criteria.interestIds ?? defaultCriteria.interestIds,
    }),
    findFeed: async () => [],
    ...overrides,
  };
}

function createDependencies(
  overrides: Partial<DiscoveryServiceDependencies> = {}
): DiscoveryServiceDependencies {
  return {
    config: {
      getValue: (async (key: string) => {
        if (key === 'trong_so_xep_hang') return weights;
        throw new Error(`Unexpected config key ${key}`);
      }) as DiscoveryServiceDependencies['config']['getValue'],
    },
    storage: {
      createSignedReadUrls: async (_bucket, paths) =>
        new Map(paths.map((path) => [path, `https://signed.example/${path}`])),
    },
    ...overrides,
  };
}

function row(overrides: Partial<DiscoveryFeedRow> = {}): DiscoveryFeedRow {
  return {
    studentId: 'candidate-1',
    fullName: 'Student One',
    age: 20,
    gender: 'Nữ',
    bio: 'Thích đọc sách',
    faculty: 'Khoa học Máy tính',
    cohort: 'K19',
    lop: 'KHMT2024',
    connectionGoal: 'Bạn bè',
    interests: ['Đọc sách'],
    distanceKm: 1.2,
    avatarPath: null,
    privacy: DEFAULT_PRIVACY_SETTINGS,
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

  it('accepts cohort, class and interest criteria (M13) and rejects unknown fields', () => {
    assert.equal(
      UpdateDiscoveryCriteriaSchema.safeParse({
        preferredCohort: 'K19',
        preferredLop: 'KHMT2024',
        interestIds: ['a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'],
      }).success,
      true
    );
    assert.equal(
      UpdateDiscoveryCriteriaSchema.safeParse({ interestIds: Array(11).fill('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11') }).success,
      false
    );
    assert.equal(UpdateDiscoveryCriteriaSchema.safeParse({ radius: 5 }).success, false);
  });
});

describe('Discovery feed query', () => {
  it('applies mandatory profile, interaction, match, block, age, and distance exclusions', () => {
    const query = buildDiscoveryFeedQuery(
      '00000000-0000-0000-0000-000000000001',
      defaultCriteria,
      weights,
      21,
      0
    );

    assert.match(query.sql, /candidate\.visibility = 'CON_HOAT_DONG'/);
    assert.match(query.sql, /student\.account_status = 'HOAT_DONG'/);
    assert.match(query.sql, /candidate_age BETWEEN candidate\.min_age AND candidate\.max_age/);
    assert.match(query.sql, /candidate\.distance_km <= candidate\.max_distance_km/);
    assert.match(query.sql, /ST_Distance\(/);
    assert.match(query.sql, /::geography/);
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

  it('hard-filters gender, faculty, cohort and class when set (M13)', () => {
    const query = buildDiscoveryFeedQuery('viewer', defaultCriteria, weights, 20, 0);

    assert.match(query.sql, /candidate\.preferred_gender IS NULL OR candidate\.gender = candidate\.preferred_gender/);
    assert.match(query.sql, /candidate\.preferred_faculty IS NULL OR candidate\.faculty = candidate\.preferred_faculty/);
    assert.match(query.sql, /candidate\.preferred_cohort IS NULL OR candidate\.cohort = candidate\.preferred_cohort/);
    assert.match(query.sql, /candidate\.preferred_lop IS NULL OR candidate\.lop = candidate\.preferred_lop/);
  });

  it('adds an interest filter only when interests are selected (M13)', () => {
    const without = buildDiscoveryFeedQuery('viewer', defaultCriteria, weights, 20, 0);
    const interestId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
    const withInterests = buildDiscoveryFeedQuery(
      'viewer',
      { ...defaultCriteria, interestIds: [interestId] },
      weights,
      20,
      0
    );

    assert.doesNotMatch(without.sql, /FROM public\.profile_interests AS wanted/);
    assert.match(withInterests.sql, /FROM public\.profile_interests AS wanted/);
    assert.ok(withInterests.values.includes(interestId));
  });

  it('ignores the distance criterion when the viewer has no location (M14)', () => {
    const query = buildDiscoveryFeedQuery('viewer', { ...defaultCriteria, maxDistanceKm: 5 }, weights, 20, 0);

    assert.match(query.sql, /OR candidate\.viewer_without_location/);
  });

  it('returns only approved photos and the owner privacy settings (M5, M15)', () => {
    const query = buildDiscoveryFeedQuery('viewer', defaultCriteria, weights, 20, 0);

    assert.match(query.sql, /photo\.trang_thai_duyet = 'DA_DUYET'/);
    assert.match(query.sql, /candidate\.cau_hinh_hien_thi AS privacy/);
  });

  it('binds viewer, criteria, weights and pagination values instead of embedding them in SQL text', () => {
    const viewerId = "00000000-0000-0000-0000-000000000001' OR true --";
    const criteria = { ...defaultCriteria, preferredFaculty: 'Faculty', preferredLop: "x' --" };
    const query = buildDiscoveryFeedQuery(viewerId, criteria, weights, 20, 10);

    assert.equal(query.sql.includes(viewerId), false);
    assert.equal(query.sql.includes("x' --"), false);
    assert.ok(query.values.includes(viewerId));
    assert.ok(query.values.includes(criteria.preferredFaculty));
    assert.ok(query.values.includes(criteria.minAge));
    assert.ok(query.values.includes(20));
    assert.ok(query.values.includes(10));
  });

  it('uses the configured ranking weights (M11)', () => {
    const custom: DiscoveryRankingWeights = { ...weights, interests: 0.42, newUser: 0.07 };
    const query = buildDiscoveryFeedQuery('viewer', defaultCriteria, custom, 20, 0);

    assert.match(query.sql, /candidate\.interest_score \*/);
    assert.match(query.sql, /candidate\.new_user_score \*/);
    assert.match(query.sql, /CURRENT_TIMESTAMP - candidate\.created_at/);
    assert.ok(query.values.includes(0.42));
    assert.ok(query.values.includes(0.07));
  });
});

describe('DiscoveryService', () => {
  it('logs feed retrieval with the Discovery service source and result context', async () => {
    const service = createDiscoveryService(createDiscoveryRepository(), createDependencies());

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
        distanceIgnored: false,
      },
    }]);
  });

  it('returns search criteria for the authenticated profile', async () => {
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findSearchCriteria: async () => ({ ...defaultCriteria, maxAge: 25 }),
      }),
      createDependencies()
    );

    assert.deepEqual(await service.getSearchCriteria('viewer-id'), {
      ...defaultCriteria,
      maxAge: 25,
    });
  });

  it('updates search criteria while preserving omitted values and validating the combined age range', async () => {
    let updatedCriteria: unknown;
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findSearchCriteria: async () => ({ ...defaultCriteria, maxAge: 25 }),
        updateSearchCriteria: async (_studentId, criteria) => {
          updatedCriteria = criteria;
          return { ...defaultCriteria, maxAge: 25, ...criteria, interestIds: [] };
        },
      }),
      createDependencies()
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

  it('rejects inactive interests in the criteria (M13)', async () => {
    let updated = false;
    const service = createDiscoveryService(
      createDiscoveryRepository({
        countActiveInterests: async () => 0,
        updateSearchCriteria: async () => {
          updated = true;
          return defaultCriteria;
        },
      }),
      createDependencies()
    );

    await assert.rejects(
      () => service.updateSearchCriteria('viewer-id', { interestIds: ['a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'] }),
      (error: unknown) => error instanceof AppError && error.code === 'INTEREST_INVALID'
    );
    assert.equal(updated, false);
  });

  it('returns a not-found error when the viewer has no profile', async () => {
    const service = createDiscoveryService(
      createDiscoveryRepository({ findSearchCriteria: async () => null }),
      createDependencies()
    );

    await assert.rejects(
      () => service.getDiscoveryFeed('viewer-id', 20, 0),
      (error: unknown) => error instanceof AppError && error.statusCode === 404
    );
  });

  it('queries the feed without a location instead of failing when maxDistanceKm is set (M14)', async () => {
    let feedWasQueried = false;
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findSearchCriteria: async () => ({ ...defaultCriteria, maxDistanceKm: 20 }),
        findFeed: async () => {
          feedWasQueried = true;
          return [];
        },
      }),
      createDependencies()
    );

    const logs = await captureInfoLogs(async () => {
      await service.getDiscoveryFeed('viewer-id', 20, 0);
    });
    assert.equal(feedWasQueried, true);
    assert.equal(logs[0]?.metadata.distanceIgnored, true);
  });

  it('passes the configured weights and fetches one extra row to detect another page', async () => {
    let requestedLimit = 0;
    let receivedWeights: DiscoveryRankingWeights | undefined;
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findFeed: async (_studentId, _criteria, feedWeights, limit) => {
          requestedLimit = limit;
          receivedWeights = feedWeights;
          return [row(), row({ studentId: 'candidate-2' })];
        },
      }),
      createDependencies()
    );

    const result = await service.getDiscoveryFeed('viewer-id', 1, 0);

    assert.equal(requestedLimit, 2);
    assert.deepEqual(receivedWeights, weights);
    assert.equal(result.hasMore, true);
    assert.equal(result.items.length, 1);
  });

  it('only returns the fields each owner allows and signs approved avatars (M15, M5)', async () => {
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findFeed: async () => [
          row({
            avatarPath: 'candidate-1/avatar.jpg',
            privacy: { ...DEFAULT_PRIVACY_SETTINGS, tuoi: false, gioiThieu: false, lop: true },
          }),
        ],
      }),
      createDependencies()
    );

    const { items } = await service.getDiscoveryFeed('viewer-id', 20, 0);

    assert.deepEqual(items[0], {
      studentId: 'candidate-1',
      fullName: 'Student One',
      avatarUrl: 'https://signed.example/candidate-1/avatar.jpg',
      gender: 'Nữ',
      faculty: 'Khoa học Máy tính',
      cohort: 'K19',
      lop: 'KHMT2024',
      connectionGoal: 'Bạn bè',
      interests: ['Đọc sách'],
      distanceKm: 1.2,
    });
    assert.equal('age' in items[0], false);
    assert.equal('bio' in items[0], false);
  });

  it('keeps the feed working when avatar signing fails', async () => {
    const service = createDiscoveryService(
      createDiscoveryRepository({ findFeed: async () => [row({ avatarPath: 'candidate-1/a.jpg' })] }),
      createDependencies({
        storage: {
          createSignedReadUrls: async () => {
            throw new Error('storage down');
          },
        },
      })
    );

    const { items } = await service.getDiscoveryFeed('viewer-id', 20, 0);
    assert.equal(items[0]?.avatarUrl, null);
  });
});
