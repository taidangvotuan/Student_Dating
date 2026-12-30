import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildDiscoveryFeedQuery,
  type DiscoverySearchCriteria,
} from "../src/modules/discovery/discovery.queries.js";
import {
  DiscoveryQuerySchema,
  UpdateDiscoveryCriteriaSchema,
} from "../src/modules/discovery/discovery.schemas.js";
import { createDiscoveryService } from "../src/modules/discovery/discovery.service.js";
import type { DiscoveryRepository } from "../src/modules/discovery/discovery.repository.js";
import type { DiscoveryFeedRow } from "../src/modules/discovery/discovery.queries.js";
import { AppError } from "../src/shared/errors/AppError.js";
import { captureInfoLogs } from "./helpers/capture-logger.js";

function createDiscoveryRepository(
  overrides: Partial<DiscoveryRepository> = {},
): DiscoveryRepository {
  return {
    findSearchCriteria: async () => ({
      minAge: 18,
      maxAge: 100,
      preferredGender: null,
      preferredFaculty: null,
      verifiedOnly: true,
    }),
    updateSearchCriteria: async (_studentId, criteria) => ({
      minAge: 18,
      maxAge: 100,
      preferredGender: null,
      preferredFaculty: null,
      verifiedOnly: true,
      ...criteria,
    }),
    findFeed: async () => [],
    ...overrides,
  };
}

describe("Discovery query validation", () => {
  it("uses bounded defaults when pagination parameters are omitted", () => {
    assert.deepEqual(DiscoveryQuerySchema.parse({}), { limit: 20, offset: 0 });
  });

  it("rejects pagination outside the supported bounds", () => {
    assert.equal(DiscoveryQuerySchema.safeParse({ limit: 51 }).success, false);
    assert.equal(DiscoveryQuerySchema.safeParse({ offset: -1 }).success, false);
  });

  it("accepts partial criteria updates, including clearing nullable filters", () => {
    assert.deepEqual(
      UpdateDiscoveryCriteriaSchema.parse({ preferredGender: null }),
      { preferredGender: null },
    );
    assert.equal(UpdateDiscoveryCriteriaSchema.safeParse({}).success, false);
    assert.equal(
      UpdateDiscoveryCriteriaSchema.safeParse({ minAge: 30, maxAge: 20 })
        .success,
      false,
    );
  });
});

describe("Discovery feed query", () => {
  it("applies mandatory profile, interaction, match, block, age, gender and verification exclusions", () => {
    const query = buildDiscoveryFeedQuery(
      "00000000-0000-0000-0000-000000000001",
      defaultCriteria,
      21,
      0,
    );

    assert.match(query.sql, /candidate\.visibility = 'CON_HOAT_DONG'/);
    assert.match(query.sql, /student\.account_status = 'HOAT_DONG'/);
    assert.match(
      query.sql,
      /candidate_age BETWEEN candidate\.min_age AND candidate\.max_age/,
    );
    assert.match(query.sql, /FROM public\.interactions AS interaction/);
    assert.match(query.sql, /FROM public\.matches AS match/);
    assert.match(query.sql, /FROM public\.blocks AS block/);
    assert.match(
      query.sql,
      /student_private\.is_pilot_member\(candidate\.student_id\)/,
    );
    assert.match(query.sql, /candidate\.gender = candidate\.preferred_gender/);
    assert.doesNotMatch(query.sql, /profile_locations/);
    assert.match(query.sql, /student_private\.is_edu_email[\s\S]*AS verified/);
    assert.doesNotMatch(query.sql, /true AS verified/);
    assert.doesNotMatch(query.sql, /AS "distanceKm"/);
    assert.doesNotMatch(query.sql, /search_preferences/);
    assert.match(query.sql, /candidate\.ranking_score DESC/);
  });

  it("binds viewer and pagination values instead of embedding them in SQL text", () => {
    const viewerId = "00000000-0000-0000-0000-000000000001' OR true --";
    const criteria = { ...defaultCriteria, preferredFaculty: "Faculty" };
    const query = buildDiscoveryFeedQuery(viewerId, criteria, 20, 10);

    assert.equal(query.sql.includes(viewerId), false);
    assert.ok(query.values.includes(viewerId));
    assert.ok(query.values.includes(criteria.preferredFaculty));
    assert.ok(query.values.includes(criteria.minAge));
    assert.ok(query.values.includes(20));
    assert.ok(query.values.includes(10));
  });

  it("ranks by shared public interests and uses a stable tie-break with strict filters", () => {
    const query = buildDiscoveryFeedQuery(
      "00000000-0000-0000-0000-000000000001",
      defaultCriteria,
      20,
      0,
    );

    assert.match(
      query.sql,
      /count\(\*\) FROM public\.profile_interests theirs/,
    );
    assert.match(
      query.sql,
      /theirs\.is_visible AND mine\.is_visible AND i\.is_active/,
    );
    assert.match(query.sql, /public_data->'interests'/);
    assert.match(
      query.sql,
      /candidate\.ranking_score DESC, candidate\.student_id ASC/,
    );
    assert.match(
      query.sql,
      /faculty_key\(candidate\.public_data->>'faculty'\) = candidate\.preferred_faculty/,
    );
    assert.match(query.sql, /cohort_key\(candidate\.public_data->>'cohort'\) = candidate\.preferred_cohort/);
    assert.match(query.sql, /public_data->>'schoolDomain'/);
    assert.match(query.sql, /student_private\.is_profile_published/);
    assert.doesNotMatch(query.sql, /candidate\.full_name AS/);
  });
});

describe("DiscoveryService", () => {
  it("logs feed retrieval with the Discovery service source and result context", async () => {
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findFeed: async () => [],
      }),
    );

    const logs = await captureInfoLogs(async () => {
      await service.getDiscoveryFeed("viewer-id", 20, 10);
    });

    assert.deepEqual(logs, [
      {
        message: "[Discovery Service] Get discovery feed success",
        metadata: {
          action: "discovery.feed.retrieved",
          studentId: "viewer-id",
          limit: 20,
          offset: 10,
          returnedCount: 0,
          hasMore: false,
        },
      },
    ]);
  });

  it("returns search criteria for the authenticated profile", async () => {
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findSearchCriteria: async () => ({
          ...defaultCriteria,
          maxAge: 25,
        }),
      }),
    );

    assert.deepEqual(await service.getSearchCriteria("viewer-id"), {
      ...defaultCriteria,
      maxAge: 25,
    });
  });

  it("updates search criteria while preserving omitted values and validating the combined age range", async () => {
    let updatedCriteria: Partial<DiscoverySearchCriteria> | undefined;
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findSearchCriteria: async () => ({ ...defaultCriteria, maxAge: 25 }),
        updateSearchCriteria: async (_studentId, criteria) => {
          updatedCriteria = criteria;
          return { ...defaultCriteria, maxAge: 25, ...criteria };
        },
      }),
    );

    await assert.rejects(
      () => service.updateSearchCriteria("viewer-id", { minAge: 30 }),
      (error: unknown) => error instanceof AppError && error.statusCode === 422,
    );
    assert.equal(updatedCriteria, undefined);

    const updated = await service.updateSearchCriteria("viewer-id", {
      preferredGender: null,
      maxAge: 30,
    });
    assert.deepEqual(updated, {
      ...defaultCriteria,
      maxAge: 30,
      preferredGender: null,
    });
  });

  it("returns a not-found error when the viewer has no profile", async () => {
    const repository = createDiscoveryRepository({
      findSearchCriteria: async () => null,
    });
    const service = createDiscoveryService(repository);

    await assert.rejects(
      () => service.getDiscoveryFeed("viewer-id", 20, 0),
      (error: unknown) => error instanceof AppError && error.statusCode === 404,
    );
  });

  it("rejects distance and unverified profile preferences in pilot", () => {
    for (const maxDistanceKm of [null, 20]) {
      assert.equal(
        UpdateDiscoveryCriteriaSchema.safeParse({ minAge: 18, maxDistanceKm })
          .success,
        false,
      );
    }
    assert.equal(
      UpdateDiscoveryCriteriaSchema.safeParse({ verifiedOnly: false }).success,
      false,
    );
  });

  it("fetches one extra row to determine whether another page exists", async () => {
    let requestedLimit = 0;
    let receivedCriteria: DiscoverySearchCriteria | undefined;
    const rows: DiscoveryFeedRow[] = [
      {
        studentId: "candidate-1",
        fullName: "Student One",
        age: 20,
        gender: null,
        bio: null,
        faculty: null,
        connectionGoal: null,
        interests: [],
        verified: true,
      },
      {
        studentId: "candidate-2",
        fullName: "Student Two",
        age: 21,
        gender: null,
        bio: null,
        faculty: null,
        connectionGoal: null,
        interests: [],
        verified: true,
      },
    ];
    const service = createDiscoveryService(
      createDiscoveryRepository({
        findFeed: async (_studentId, criteria, limit) => {
          requestedLimit = limit;
          receivedCriteria = criteria;
          return rows;
        },
      }),
    );

    const result = await service.getDiscoveryFeed("viewer-id", 1, 0);

    assert.equal(requestedLimit, 2);
    assert.deepEqual(receivedCriteria, defaultCriteria);
    assert.deepEqual(result, { items: [rows[0]], hasMore: true });
  });
});

const defaultCriteria: DiscoverySearchCriteria = {
  minAge: 18,
  maxAge: 100,
  preferredGender: null,
  preferredFaculty: null,
  verifiedOnly: true,
};
