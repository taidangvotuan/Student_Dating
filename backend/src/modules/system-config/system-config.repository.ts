import type { PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import type { SystemConfigKey } from './system-config.schemas.js';

export interface SystemConfigRepository {
  /** Trả về giá trị JSON thô; undefined nếu khóa chưa được nạp. */
  findValue(key: SystemConfigKey): Promise<unknown>;
}

export function createSystemConfigRepository(
  client: PrismaClient = prisma
): SystemConfigRepository {
  return {
    async findValue(key) {
      const row = await client.cauHinhHeThong.findUnique({
        where: { khoa: key },
        select: { giaTri: true },
      });
      return row?.giaTri ?? undefined;
    },
  };
}

export const systemConfigRepository = createSystemConfigRepository();
