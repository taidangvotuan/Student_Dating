import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  INITIAL_FLAGGED_CONTENT,
  INITIAL_HISTORY,
  INITIAL_REPORTS,
  INITIAL_VERIFICATIONS,
  type ModFlaggedContent,
  type ModHistoryEntry,
  type ModReport,
  type ModReportDecision,
  type ModVerificationRequest,
} from "../../mocks/moderatorData";
import { createHistoryEntry, maskEmail } from "./moderatorLogic";

type ModeratorContextValue = {
  verifications: ModVerificationRequest[];
  reports: ModReport[];
  flagged: ModFlaggedContent[];
  history: ModHistoryEntry[];
  notice: string | null;
  pendingVerificationsCount: number;
  openReportsCount: number;
  flaggedContentCount: number;
  approveVerification: (id: string) => void;
  rejectVerification: (id: string, reason: string) => void;
  claimReport: (id: string) => void;
  decideReport: (id: string, decision: ModReportDecision, note: string) => void;
  resolveContent: (id: string, outcome: "approved" | "hidden") => void;
};

const ModeratorContext = createContext<ModeratorContextValue | null>(null);

export function ModeratorProvider({ children }: { children: ReactNode }) {
  const [verifications, setVerifications] = useState<ModVerificationRequest[]>(
    () => INITIAL_VERIFICATIONS,
  );
  const [reports, setReports] = useState<ModReport[]>(() => INITIAL_REPORTS);
  const [flagged, setFlagged] = useState<ModFlaggedContent[]>(
    () => INITIAL_FLAGGED_CONTENT,
  );
  const [history, setHistory] = useState<ModHistoryEntry[]>(
    () => INITIAL_HISTORY,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 3200);
  }, []);

  const approveVerification = useCallback(
    (id: string) => {
      const target = verifications.find((item) => item.id === id);
      if (!target) return;
      setVerifications((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, status: "approved", rejectReason: undefined }
            : item,
        ),
      );
      setHistory((prev) => [
        createHistoryEntry({
          ticketId: target.id,
          target: `${target.fullName} (${target.studentId})`,
          action: "Phê duyệt thẻ sinh viên",
          reason: "Thông tin đăng ký và ảnh giấy tờ trùng khớp hợp lệ",
        }),
        ...prev,
      ]);
      showNotice(`Đã phê duyệt thẻ sinh viên cho ${target.fullName}.`);
    },
    [verifications, showNotice],
  );

  const rejectVerification = useCallback(
    (id: string, reason: string) => {
      const cleanReason = reason.trim();
      const target = verifications.find((item) => item.id === id);
      if (!target || !cleanReason) return;
      setVerifications((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, status: "rejected", rejectReason: cleanReason }
            : item,
        ),
      );
      setHistory((prev) => [
        createHistoryEntry({
          ticketId: target.id,
          target: `${target.fullName} (${target.studentId})`,
          action: "Từ chối thẻ sinh viên",
          reason: cleanReason,
        }),
        ...prev,
      ]);
      showNotice(`Đã từ chối yêu cầu ${target.id} của ${target.fullName}.`);
    },
    [verifications, showNotice],
  );

  const claimReport = useCallback(
    (id: string) => {
      const target = reports.find((item) => item.id === id);
      if (!target) return;
      setReports((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, assignee: "me" } : item,
        ),
      );
      setHistory((prev) => [
        createHistoryEntry({
          ticketId: target.id,
          target: `${target.reportedName} (${maskEmail(target.reportedEmail)})`,
          action: "Nhận xử lý báo cáo",
          reason: `Tiếp nhận phiếu phân loại "${target.reason}"`,
        }),
        ...prev,
      ]);
      showNotice(`Đã nhận xử lý phiếu ${target.id}.`);
    },
    [reports, showNotice],
  );

  const decideReport = useCallback(
    (id: string, decision: ModReportDecision, note: string) => {
      const cleanNote = note.trim();
      const target = reports.find((item) => item.id === id);
      if (!target || !cleanNote) return;
      setReports((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                status: "resolved",
                decision,
                decisionNote: cleanNote,
              }
            : item,
        ),
      );
      setHistory((prev) => [
        createHistoryEntry({
          ticketId: target.id,
          target: `${target.reportedName} (${maskEmail(target.reportedEmail)})`,
          action: decision,
          reason: cleanNote,
        }),
        ...prev,
      ]);
      showNotice(`Đã xử lý phiếu ${target.id}: ${decision}.`);
    },
    [reports, showNotice],
  );

  const resolveContent = useCallback(
    (id: string, outcome: "approved" | "hidden") => {
      const target = flagged.find((item) => item.id === id);
      if (!target) return;
      const actionLabel =
        outcome === "approved"
          ? "Gỡ cờ & Duyệt hiển thị"
          : "Ẩn nội dung vi phạm";
      const reasonText =
        outcome === "approved"
          ? "Kiểm tra thủ công hợp lệ, gỡ cảnh báo AI"
          : `Ẩn nội dung theo cảnh báo: ${target.aiLabel}`;
      setFlagged((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, status: outcome } : item,
        ),
      );
      setHistory((prev) => [
        createHistoryEntry({
          ticketId: target.id,
          target: `${target.ownerName} (${target.kind === "photo" ? "Ảnh" : "Hồ sơ"})`,
          action: actionLabel,
          reason: reasonText,
        }),
        ...prev,
      ]);
      showNotice(
        outcome === "approved"
          ? `Đã gỡ cờ và duyệt hiển thị cho ${target.id}.`
          : `Đã ẩn nội dung vi phạm ${target.id}.`,
      );
    },
    [flagged, showNotice],
  );

  const pendingVerificationsCount = useMemo(
    () => verifications.filter((item) => item.status === "pending").length,
    [verifications],
  );

  const openReportsCount = useMemo(
    () =>
      reports.filter(
        (item) =>
          item.status === "open" &&
          (item.assignee === "me" || item.assignee === null),
      ).length,
    [reports],
  );

  const flaggedContentCount = useMemo(
    () => flagged.filter((item) => item.status === "flagged").length,
    [flagged],
  );

  const value = useMemo<ModeratorContextValue>(
    () => ({
      verifications,
      reports,
      flagged,
      history,
      notice,
      pendingVerificationsCount,
      openReportsCount,
      flaggedContentCount,
      approveVerification,
      rejectVerification,
      claimReport,
      decideReport,
      resolveContent,
    }),
    [
      verifications,
      reports,
      flagged,
      history,
      notice,
      pendingVerificationsCount,
      openReportsCount,
      flaggedContentCount,
      approveVerification,
      rejectVerification,
      claimReport,
      decideReport,
      resolveContent,
    ],
  );

  return (
    <ModeratorContext.Provider value={value}>
      {children}
    </ModeratorContext.Provider>
  );
}

export function useModerator(): ModeratorContextValue {
  const ctx = useContext(ModeratorContext);
  if (!ctx) {
    throw new Error("useModerator must be used within ModeratorProvider");
  }
  return ctx;
}
