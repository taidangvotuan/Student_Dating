import { z } from "zod";
import { translate, type Locale } from "../i18n";

// A missing or invalid optional link must not block in-app account requests.
export const supportUrl = z
  .url({ protocol: /^https?$/ })
  .transform((value) => {
    const url = new URL(value);
    return url.username || url.password ? undefined : url.href;
  })
  .optional()
  .catch(undefined);

const pilotConfigSchema = z.object({
  mode: z.literal("pilot"),
  api: z.url({ protocol: /^https?$/ }),
  supabase: z.url({ protocol: /^https?$/ }),
  key: z.string().trim().min(1),
  support: supportUrl,
});

const mode = import.meta.env.VITE_APP_MODE ?? "demo";
export const pilotMode = mode !== "demo";
export const pilotConfig = pilotConfigSchema.safeParse({
  mode,
  api: import.meta.env.VITE_API_URL,
  supabase: import.meta.env.VITE_SUPABASE_URL,
  key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  support: import.meta.env.VITE_PILOT_SUPPORT_URL || undefined,
});

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const errorMessages: Record<number, string> = {
  401: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  403: "Tài khoản chưa đủ điều kiện hoặc không có quyền thực hiện thao tác này.",
  404: "Không tìm thấy nội dung này.",
  409: "Trạng thái vừa thay đổi hoặc thao tác đã được thực hiện.",
  422: "Vui lòng kiểm tra lại thông tin đã nhập.",
  429: "Bạn đã thực hiện quá nhiều thao tác. Vui lòng đợi rồi thử lại.",
};

const statusErrorKey = (status: number) => {
  switch (status) {
    case 401:
      return "error.401" as const;
    case 403:
      return "error.403" as const;
    case 404:
      return "error.404" as const;
    case 409:
      return "error.409" as const;
    case 422:
      return "error.422" as const;
    case 429:
      return "error.429" as const;
    default:
      return "error.500" as const;
  }
};

export function errorText(error: unknown, locale: Locale = "vi") {
  if (!(error instanceof ApiError)) return translate(locale, "error.network");
  if (error.status === 409) {
    switch (error.code) {
      case "INTEREST_GROUP_NAME_TAKEN":
        return translate(locale, "error.interestGroupNameTaken");
      case "INTEREST_NAME_TAKEN":
        return translate(locale, "error.interestNameTaken");
      case "SEMESTER_NAME_TAKEN":
        return translate(locale, "error.semesterNameTaken");
    }
  }
  return translate(locale, statusErrorKey(error.status));
}

export interface RequestOptions {
  method?: "POST" | "PUT" | "PATCH" | "DELETE";
  body?: object;
  signal?: AbortSignal;
}

export async function pilotRequest<Schema extends z.ZodType>(
  origin: string,
  token: string | null,
  path: string,
  schema: Schema,
  { method, body, signal }: RequestOptions = {},
): Promise<z.infer<Schema>> {
  const response = await fetch(`${origin.replace(/\/$/, "")}/api${path}`, {
    method,
    signal,
    cache: "no-store",
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { "Content-Type": "application/json" }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const details = z
      .object({ code: z.string() })
      .safeParse(await response.json().catch(() => null));
    throw new ApiError(
      response.status,
      errorMessages[response.status] ||
        "Máy chủ đang gặp sự cố. Vui lòng thử lại.",
      details.data?.code,
    );
  }
  if (response.status === 204) return schema.parse(undefined);
  return schema.parse(await response.json());
}

export const payload = <Schema extends z.ZodType>(data: Schema) =>
  z
    .object({ status: z.literal("success"), data: z.unknown() })
    .transform((result) => result.data)
    .pipe(data);
export const acknowledgement = z.unknown();
export function getCommunityRules(origin: string, signal: AbortSignal) {
  return pilotRequest(
    origin,
    null,
    "/account/community-rules",
    payload(z.object({ communityRules: z.string() })),
    { signal },
  );
}
/** `heldUntilPublished`: the sender's own profile is not published yet, so the like waits. */
export const likeResponse = payload(
  z.object({ heldUntilPublished: z.boolean().optional() }),
);
const nullableString = z
  .string()
  .nullish()
  .transform((value) => value ?? "");
const interest = z.object({ id: z.string(), name: z.string() });
export const accountResponse = payload(
  z.object({
    id: z.string(),
    role: z.enum(["USER", "MODERATOR", "ADMIN"]),
    email: z.string(),
    emailVerified: z.boolean(),
    accountStatus: z.string(),
    restrictionReason: z.string().nullish(),
    restrictionEndsAt: z.iso.datetime({ offset: true }).nullish(),
    deactivated: z.boolean(),
    verified: z.boolean(),
    canReactivate: z.boolean(),
  }),
);
const revisionSchema = z.object({
  id: z.string(),
  version: z.number(),
  displayName: nullableString,
  bio: nullableString,
  avatarAssetId: z.string().nullable(),
  avatarModerationHidden: z.boolean().default(false),
  status: z.string(),
  reason: nullableString,
  aiStatus: z.string().nullish(),
  aiSummary: nullableString,
  reviewedByAi: z.boolean().nullish(),
});
export const privacySchema = z.object({
  age: z.boolean(),
  gender: z.boolean(),
  school: z.boolean().default(false),
  faculty: z.boolean(),
  cohort: z.boolean(),
  interests: z.boolean(),
  connectionGoal: z.boolean(),
});
export const interestList = payload(z.array(interest));
export const meResponse = payload(
  z.object({
    role: z.enum(["USER", "MODERATOR", "ADMIN"]),
  }),
);
export const profileResponse = payload(
  z.object({
    fullName: z.string(),
    schoolDomain: nullableString,
    birthDate: z.string(),
    bio: nullableString,
    gender: nullableString,
    faculty: nullableString,
    cohort: nullableString,
    connectionGoal: nullableString,
    visibility: z.string(),
    profileInterests: z.array(
      z.object({ interest, isVisible: z.boolean().default(true) }),
    ),
    displayName: nullableString,
    phone: nullableString,
    privacy: privacySchema.default({
      age: true,
      gender: true,
      school: false,
      faculty: true,
      cohort: true,
      interests: true,
      connectionGoal: true,
    }),
    approvedRevision: revisionSchema.nullish(),
    pendingRevision: revisionSchema.nullish(),
  }),
);
export const criteriaResponse = payload(
  z.object({
    minAge: z.number(),
    maxAge: z.number(),
    preferredGender: z.string().nullable(),
    preferredFaculty: z.string().nullable(),
    preferredCohort: z.string().nullable().default(null),
    interestIds: z.array(z.string()).default([]),
    verifiedOnly: z.boolean(),
  }),
);
export type Criteria = z.infer<typeof criteriaResponse>;

export const candidateSchema = z.object({
  studentId: z.string(),
  schoolDomain: nullableString,
  fullName: z.string(),
  age: z.number().nullable(),
  cohort: nullableString,
  avatarAssetId: z.string().nullish(),
  gender: nullableString,
  faculty: nullableString,
  bio: nullableString,
  connectionGoal: nullableString,
  interests: z.array(z.string()),
  verified: z.boolean(),
});
export type Candidate = z.infer<typeof candidateSchema>;
export const discoveryResponse = z.object({
  status: z.literal("success"),
  data: z.array(candidateSchema),
});

const messageSchema = z.object({
  id: z.string(),
  senderId: z.string(),
  body: z.string().nullable(),
  sentAt: z.string(),
});
export const conversationSchema = z.object({
  id: z.string(),
  matchId: z.string(),
  status: z.string(),
  canReconnect: z.boolean().default(false),
  hasLiked: z.boolean().default(false),
  isBlockedByMe: z.boolean().default(false),
  participant: z.object({ id: z.string(), fullName: z.string() }),
  latestMessage: messageSchema.nullable(),
  unreadCount: z.number(),
  lastReadMessageId: z.string().nullable().default(null),
  otherLastReadAt: z.string().nullable().default(null),
  otherLastReadMessageId: z.string().nullable().default(null),
});
export const conversationResponse = payload(conversationSchema);
export const blocksResponse = payload(
  z.object({
    items: z.array(
      z.object({ id: z.string(), fullName: z.string(), blockedAt: z.string() }),
    ),
    nextCursor: z
      .string()
      .nullish()
      .transform((value) => value ?? null),
  }),
);
export type Conversation = z.infer<typeof conversationSchema>;
export const conversationsResponse = payload(
  z.object({
    conversations: z.array(conversationSchema),
    nextCursor: z
      .string()
      .nullish()
      .transform((value) => value ?? null),
  }),
);
export const messagesResponse = payload(
  z.object({
    messages: z.array(messageSchema),
    nextCursor: z
      .string()
      .nullish()
      .transform((value) => value ?? null),
  }),
);
export type Message = z.infer<typeof messageSchema>;
export const messageResponse = payload(messageSchema);
export const notificationsResponse = payload(
  z.object({
    items: z.array(
      z.object({
        id: z.string(),
        type: z.string().optional(),
        title: z.string(),
        body: z.string(),
        status: z.string(),
        createdAt: z.string(),
        references: z.object({
          matchId: z.string().optional(),
          conversationId: z.string().optional(),
          actorId: z.string().optional(),
        }),
        actorProfile: z.object({ fullName: z.string() }).optional(),
        /** On DUOC_THICH: the like still waits for a like back or a skip. */
        canRespond: z.boolean().optional(),
      }),
    ),
    nextCursor: z
      .string()
      .nullish()
      .transform((value) => value ?? null),
    unreadCount: z.number(),
  }),
);

const reportSchema = z.object({
  id: z.string(),
  reportedStudentId: z.string().optional(),
  reasonCategory: z.string(),
  reasonNote: nullableString,
  status: z.string(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
  assignedTo: z.string().nullish(),
  context: z.object({ type: z.string(), id: z.string().nullish() }).nullish(),
  evidenceUrls: z.array(z.string()).default([]),
  contextMessage: z.object({ body: z.string().nullable() }).nullish(),
  snapshot: z.record(z.string(), z.unknown()).nullish(),
  history: z
    .array(
      z.object({
        id: z.string(),
        decision: nullableString,
        action: nullableString,
        processedAt: z.string(),
        reviewerId: z.string().nullish(),
        note: nullableString,
      }),
    )
    .default([]),
});
export type Report = z.infer<typeof reportSchema>;
export const reportResponse = payload(reportSchema);
export const reportsResponse = payload(
  z.object({
    items: z.array(reportSchema),
    nextCursor: z
      .string()
      .nullish()
      .transform((value) => value ?? null),
  }),
);

export { isEduEmail } from "../services/auth";
