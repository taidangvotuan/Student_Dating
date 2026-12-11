import { prisma } from '../../database/prisma.js';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors/AppError.js';
import { logger } from '../../shared/logger/logger.js';
import {
  MEDIA_BUCKET,
  MEDIA_UPLOAD_URL_EXPIRES_IN_SECONDS,
  mediaStorage,
  type MediaStorage,
} from '../../supabase/storage.js';
import type { MediaUploadUrlBody } from './media.schemas.js';

const extensionByContentType = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

export function createMediaService(
  storage: MediaStorage = mediaStorage,
  createObjectId: () => string = randomUUID,
  db: PrismaClient = prisma
) {
  async function createUploadUrl(studentId: string, input: MediaUploadUrlBody) {
    const extension = extensionByContentType[input.contentType];
    if (!extension) {
      throw new AppError(422, 'Unsupported media content type.');
    }

    const assetId = createObjectId();
    const objectPath = `${studentId}/${assetId}.${extension}`;
    await db.$executeRaw`INSERT INTO student_private.media_assets(id,owner_id,object_path,content_type)
      VALUES(${assetId}::uuid,${studentId}::uuid,${objectPath},${input.contentType})`;
    const upload = await storage.createSignedUploadUrl(objectPath);

    logger.info('[Media Service] Create signed upload URL success', {
      action: 'media.upload_url.created',
      studentId,
    });

    return {
      assetId,
      bucket: MEDIA_BUCKET,
      path: upload.path,
      signedUrl: upload.signedUrl,
      token: upload.token,
      expiresInSeconds: MEDIA_UPLOAD_URL_EXPIRES_IN_SECONDS,
    };
  }

  async function finalize(studentId: string, assetId: string) {
    const [asset] = await db.$queryRaw<
      Asset[]
    >`SELECT id,owner_id,object_path,content_type,size_bytes,finalized_at
      FROM student_private.media_assets WHERE id=${assetId}::uuid AND owner_id=${studentId}::uuid`;
    if (!asset) throw new AppError(404, 'Image not found.');
    if (asset.finalized_at)
      return {
        assetId: asset.id,
        contentType: asset.content_type,
        sizeBytes: asset.size_bytes,
      };
    const bytes = await storage.download(asset.object_path);
    if (
      bytes.length === 0 ||
      bytes.length > 5242880 ||
      detectImageType(bytes) !== asset.content_type
    )
      throw new AppError(
        422,
        'Uploaded bytes must match a supported image type and be at most 5 MB.'
      );
    await db.$executeRaw`UPDATE student_private.media_assets SET finalized_at=now(),size_bytes=${bytes.length}
      WHERE id=${assetId}::uuid AND owner_id=${studentId}::uuid AND finalized_at IS NULL`;
    return {
      assetId,
      contentType: asset.content_type,
      sizeBytes: bytes.length,
    };
  }
  async function read(studentId: string, assetId: string) {
    const [asset] = await db.$queryRaw<{ object_path: string }[]>`
      SELECT a.object_path FROM student_private.media_assets a WHERE a.id=${assetId}::uuid AND a.finalized_at IS NOT NULL AND (
        a.owner_id=${studentId}::uuid
        OR EXISTS(SELECT 1 FROM student_private.profile_revisions rev JOIN student_private.profile_settings ps ON ps.approved_revision_id=rev.id
          WHERE rev.avatar_asset_id=a.id AND rev.status='APPROVED' AND NOT ps.moderation_hidden AND NOT a.moderation_hidden
            AND student_private.is_pilot_member(rev.student_id)
            AND EXISTS(SELECT 1 FROM public.students s WHERE s.id=rev.student_id AND s.account_status='HOAT_DONG')
            AND (student_private.is_profile_published(rev.student_id) OR EXISTS(
              SELECT 1 FROM public.matches m WHERE (m.student_a_id=${studentId}::uuid AND m.student_b_id=rev.student_id)
                OR (m.student_b_id=${studentId}::uuid AND m.student_a_id=rev.student_id)))
            AND NOT EXISTS(SELECT 1 FROM public.blocks b WHERE (b.blocker_id=${studentId}::uuid AND b.blocked_id=rev.student_id)
              OR (b.blocked_id=${studentId}::uuid AND b.blocker_id=rev.student_id)))
        OR EXISTS(SELECT 1 FROM student_private.profile_revisions rev JOIN public.user_roles ur ON ur.user_id=${studentId}::uuid
          WHERE rev.avatar_asset_id=a.id AND rev.assigned_to=${studentId}::uuid AND ur.role::text IN ('ADMIN','MODERATOR'))
        OR EXISTS(SELECT 1 FROM student_private.report_snapshots snap
          JOIN student_private.report_assignments assigned ON assigned.report_id=snap.report_id
          JOIN public.reports report ON report.id=snap.report_id
          JOIN public.user_roles ur ON ur.user_id=${studentId}::uuid
          WHERE assigned.reviewer_id=${studentId}::uuid AND ur.role::text IN ('ADMIN','MODERATOR')
            AND report.reporter_id<>${studentId}::uuid AND report.reported_student_id<>${studentId}::uuid
            AND (snap.content#>>'{asset,id}'=a.id::text OR snap.content#>>'{profile,avatarAssetId}'=a.id::text))
      )`;
    if (!asset) throw new AppError(404, 'Image not found or unavailable.');
    return {
      url: await storage.createSignedReadUrl(asset.object_path, 60),
      expiresInSeconds: 60,
    };
  }
  async function cleanupUnused() {
    return db.$transaction(
      async (tx) => {
        // Lock assets while deleting storage so a concurrent revision cannot adopt them.
        const unused = await tx.$queryRaw<
          { id: string; object_path: string }[]
        >`
        SELECT a.id,a.object_path FROM student_private.media_assets a
        WHERE a.created_at < now() - interval '24 hours'
          AND NOT EXISTS(SELECT 1 FROM student_private.profile_revisions rev WHERE rev.avatar_asset_id=a.id)
          AND NOT EXISTS(SELECT 1 FROM student_private.report_snapshots snap
            WHERE snap.content#>>'{asset,id}'=a.id::text OR snap.content#>>'{profile,avatarAssetId}'=a.id::text)
        ORDER BY a.created_at LIMIT 50 FOR UPDATE OF a SKIP LOCKED`;
        if (!unused.length) return 0;
        await storage.remove(unused.map((asset) => asset.object_path));
        for (const asset of unused) {
          await tx.$executeRaw`DELETE FROM student_private.media_assets WHERE id=${asset.id}::uuid`;
        }
        return unused.length;
      },
      { timeout: 30_000 }
    );
  }
  return { createUploadUrl, finalize, read, cleanupUnused };
}

const mediaService = createMediaService();

export const createUploadUrl = mediaService.createUploadUrl;

interface Asset {
  id: string;
  owner_id: string;
  object_path: string;
  content_type: string;
  size_bytes: number | null;
  finalized_at: Date | null;
}
export function detectImageType(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 33 &&
    Buffer.from(bytes.subarray(0, 8)).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    ) &&
    Buffer.from(bytes.subarray(12, 16)).toString() === 'IHDR'
  )
    return 'image/png';
  if (
    bytes.length >= 12 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255 &&
    bytes[bytes.length - 2] === 255 &&
    bytes[bytes.length - 1] === 217
  )
    return 'image/jpeg';
  if (
    bytes.length >= 20 &&
    Buffer.from(bytes.subarray(0, 4)).toString() === 'RIFF' &&
    Buffer.from(bytes.subarray(8, 12)).toString() === 'WEBP' &&
    Buffer.from(bytes.subarray(12, 16)).toString().startsWith('VP8')
  )
    return 'image/webp';
  return null;
}
export const finalizeMedia = mediaService.finalize;
export const readMedia = mediaService.read;
export const cleanupUnusedMedia = mediaService.cleanupUnused;
