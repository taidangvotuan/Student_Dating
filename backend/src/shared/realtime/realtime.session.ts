import { logger } from '../logger/logger.js';

/**
 * C1 / State-TaiKhoan: ngắt mọi socket của tài khoản vừa bị khóa. Middleware Socket.IO
 * từ chối lần kết nối lại vì trạng thái đọc từ CSDL không còn HOAT_DONG.
 */
export interface RealtimeSessionControl {
  disconnectUsers(userIds: readonly string[]): void;
}

let activeControl: RealtimeSessionControl | undefined;

export function configureRealtimeSessionControl(control: RealtimeSessionControl): void {
  activeControl = control;
}

export function disconnectRealtimeUsers(userIds: readonly string[]): void {
  if (userIds.length === 0) return;
  if (!activeControl) {
    logger.warn('[Realtime] Session control not configured; sockets were not disconnected', {
      action: 'realtime.disconnect.skipped',
      userCount: userIds.length,
    });
    return;
  }
  activeControl.disconnectUsers(userIds);
}
