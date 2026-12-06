import type {
  ModFlaggedStatus,
  ModHistoryEntry,
  ModSla,
  VerificationStatus,
} from "../../mocks/moderatorData";

export const SLA_LABELS: Record<ModSla, string> = {
  urgent: "Khẩn cấp - 15p",
  normal: "Thường - 24h",
};

export const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Đã từ chối",
};

export const CONTENT_STATUS_LABELS: Record<ModFlaggedStatus, string> = {
  flagged: "Bị gắn cờ",
  approved: "Đã duyệt hiển thị",
  hidden: "Đã ẩn vi phạm",
};

export const REPORT_DECISIONS = [
  { value: "Bác bỏ", variant: "secondary" },
  { value: "Cảnh cáo", variant: "secondary" },
  { value: "Tạm khóa", variant: "adminPrimary" },
  { value: "Khóa vĩnh viễn", variant: "danger" },
  { value: "Chuyển Quản trị viên", variant: "ghost" },
] as const;

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0) return trimmed;
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const visibleCount = local.length > 4 ? 4 : Math.max(1, local.length - 1);
  return `${local.slice(0, visibleCount)}****@${domain}`;
}

export function formatConfidence(confidence: number): string {
  const clamped = Math.max(0, Math.min(1, confidence));
  return `${Math.round(clamped * 100)}%`;
}

export function formatHistoryTime(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  return `${hh}:${mm} · ${dd}/${mo}/${date.getFullYear()}`;
}

export function createHistoryEntry(params: {
  ticketId: string;
  target: string;
  action: string;
  reason: string;
  now?: Date;
}): ModHistoryEntry {
  const timestamp = params.now ?? new Date();
  return {
    id: `HIS-${timestamp.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
    time: formatHistoryTime(timestamp),
    ticketId: params.ticketId,
    target: params.target,
    action: params.action,
    reason: params.reason,
  };
}
