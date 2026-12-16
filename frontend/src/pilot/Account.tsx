import { useCallback, useState, type FormEvent } from "react";
import { z } from "zod";
import { CoastalAuthLayout } from "../components/auth/CoastalAuthLayout";
import { Button, Field, Modal } from "../components/ui";
import {
  accountResponse,
  acknowledgement,
  blocksResponse,
  errorText,
} from "./api";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { useResource } from "./useResource";

type AccountData = z.infer<typeof accountResponse>;

const statusLabels: Record<string, string> = {
  TAM_KHOA: "Tài khoản đang tạm khóa để xem xét.",
  BI_KHOA: "Tài khoản đã bị khóa quyền truy cập.",
  CAM_VINH_VIEN: "Tài khoản đã ngừng quyền truy cập.",
  VO_HIEU_HOA: "Tài khoản đang tạm ngừng hoạt động.",
};

export function AccountGate({ account }: { account: AccountData }) {
  const { request, auth, refresh, session } = usePilot();
  const [studentNumber, setStudentNumber] = useState(
    String(session?.user.user_metadata.student_number ?? ""),
  );
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (account.deactivated) {
        const result = await auth.signInWithPassword({
          email: account.email,
          password,
        });
        if (result.error) {
          setError("Mật khẩu chưa chính xác.");
          return;
        }
        // Use the newly issued token through the provider on the next render.
        const { data } = await auth.getSession();
        if (!data.session) throw new Error("Missing session");
        await request("/account/reactivate", acknowledgement, {
          method: "POST",
        });
      } else
        await request("/account/enroll", acknowledgement, {
          method: "POST",
          body: { studentNumber: studentNumber.trim() },
        });
      refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
      setPassword("");
    }
  }

  return (
    <CoastalAuthLayout>
      <section className="coastal-form-content pilot-form">
        <h1>
          {account.deactivated
            ? "Kích hoạt lại tài khoản"
            : !account.enrolled
              ? "Xác minh sinh viên UIT"
              : "Tài khoản đang bị hạn chế"}
        </h1>
        <p style={{ margin: 0, color: "var(--ink-soft)", lineHeight: 1.55 }}>
          {account.deactivated
            ? "Nhập mật khẩu hiện tại để mở lại tài khoản của bạn."
            : !account.enrolled
              ? "Nhập mã số sinh viên trùng khớp với email trường để hoàn tất xác thực."
              : (statusLabels[account.accountStatus] ??
                "Tài khoản hiện chưa thể sử dụng các tính năng kết nối.")}
        </p>
        {(account.canReactivate ||
          (!account.enrolled &&
            !account.deactivated &&
            account.accountStatus === "HOAT_DONG")) && (
          <form className="pilot-form" onSubmit={submit}>
            {account.deactivated ? (
              <Field
                label="Mật khẩu xác nhận"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            ) : (
              <Field
                label="Mã số sinh viên"
                value={studentNumber}
                onChange={(e) => setStudentNumber(e.target.value)}
                required
                maxLength={30}
              />
            )}
            <Button type="submit" disabled={busy}>
              {account.deactivated ? "Kích hoạt lại" : "Xác minh MSSV"}
            </Button>
          </form>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <Button
          variant="secondary"
          onClick={() => void auth.signOut({ scope: "local" })}
        >
          Đăng xuất
        </Button>
      </section>
    </CoastalAuthLayout>
  );
}

/**
 * Account settings. Staff accounts (moderators and admins) have no dating
 * profile, so they get only account deactivation, not the block list.
 */
export function AccountSettings({ staff = false }: { staff?: boolean }) {
  const { request, refresh } = usePilot();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  async function deactivate() {
    setBusy(true);
    setError("");
    try {
      await request("/account/deactivate", acknowledgement, { method: "POST" });
      refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ maxWidth: "46rem", minWidth: 0 }}>
      <div className="page-heading">
        <h1>Cài đặt tài khoản</h1>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          style={{
            margin: "0 0 16px",
            fontSize: "14px",
            color: "var(--green)",
          }}
        >
          {notice}
        </p>
      )}
      <div
        style={{
          background: "#fffdf9",
          border: "1px solid #dfd8cd",
          borderRadius: "14px",
          padding: "clamp(20px, 3vw, 30px)",
          boxShadow: "0 12px 32px rgba(28, 34, 26, 0.045)",
          display: "grid",
          gap: "28px",
        }}
      >
        {!staff && (
          <BlockedUsers
            busy={busy}
            setBusy={setBusy}
            setError={setError}
            setNotice={setNotice}
          />
        )}

        <section
          className="pilot-form"
          style={{
            ...(staff
              ? {}
              : { borderTop: "1px solid #e6e0d5", paddingTop: "24px" }),
            gap: "14px",
          }}
        >
          <div>
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: "22px",
                fontWeight: 600,
                letterSpacing: "-0.015em",
                lineHeight: 1.2,
                color: "var(--ink)",
              }}
            >
              Tạm ngừng tài khoản
            </h2>
            <p
              className="muted"
              style={{ margin: "4px 0 0", fontSize: "13px" }}
            >
              {staff
                ? "Tài khoản sẽ mất quyền kiểm duyệt và quản trị cho tới khi bạn đăng nhập mở lại."
                : "Hồ sơ sẽ tạm ẩn khỏi Khám phá và ngừng nhận tương tác mới cho tới khi bạn đăng nhập mở lại."}
            </p>
          </div>
          <div>
            <Button variant="danger" onClick={() => setConfirm(true)}>
              Vô hiệu hóa
            </Button>
          </div>
        </section>
      </div>

      {confirm && (
        <Modal title="Vô hiệu hóa tài khoản?" onClose={() => setConfirm(false)}>
          <p>
            {staff
              ? "Tài khoản của bạn sẽ tạm ngừng."
              : "Hồ sơ của bạn sẽ tạm ẩn."}{" "}
            Bất cứ lúc nào muốn quay lại, bạn chỉ cần đăng nhập và xác nhận mật
            khẩu.
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Hủy
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void deactivate()}
            >
              Xác nhận vô hiệu hóa
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function BlockedUsers({
  busy,
  setBusy,
  setError,
  setNotice,
}: {
  busy: boolean;
  setBusy: (busy: boolean) => void;
  setError: (error: string) => void;
  setNotice: (notice: string) => void;
}) {
  const { request, refresh } = usePilot();
  const [cursor, setCursor] = useState("");
  const load = useCallback(
    (signal: AbortSignal) =>
      request(
        `/interactions/blocks?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        blocksResponse,
        { signal },
      ),
    [request, cursor],
  );
  const blocks = useResource(load);

  async function unblock(id: string) {
    setBusy(true);
    setError("");
    try {
      await request(
        `/interactions/${encodeURIComponent(id)}/block`,
        acknowledgement,
        { method: "DELETE" },
      );
      setNotice("Đã bỏ chặn. Hai bên cần thích lại nhau để kết nối.");
      blocks.retry();
      refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="pilot-form" style={{ gap: "14px" }}>
      <div>
        <h2
          style={{
            margin: 0,
            fontFamily: "var(--font-display)",
            fontSize: "22px",
            fontWeight: 600,
            letterSpacing: "-0.015em",
            lineHeight: 1.2,
            color: "var(--ink)",
          }}
        >
          Danh sách đã chặn
        </h2>
        <p className="muted" style={{ margin: "4px 0 0", fontSize: "13px" }}>
          Những người bạn đã chặn sẽ không thể nhắn tin hoặc thấy hồ sơ của bạn.
        </p>
      </div>
      <LoadFeedback {...blocks} />
      {blocks.data && blocks.data.items.length > 0 && (
        <div style={{ borderTop: "1px solid #e6e0d5" }}>
          {blocks.data.items.map((item) => (
            <div
              key={item.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                padding: "12px 0",
                borderBottom: "1px solid #e6e0d5",
              }}
            >
              <span style={{ fontSize: "14px", fontWeight: 500 }}>
                {item.fullName}
              </span>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void unblock(item.id)}
              >
                Bỏ chặn
              </Button>
            </div>
          ))}
        </div>
      )}
      {blocks.data && !blocks.data.items.length && (
        <p className="muted" style={{ margin: 0, fontSize: "14px" }}>
          Bạn chưa chặn ai.
        </p>
      )}
      {(cursor || blocks.data?.nextCursor) && (
        <div className="pilot-inline-actions">
          {cursor && (
            <Button variant="ghost" onClick={() => setCursor("")}>
              Về đầu
            </Button>
          )}
          {blocks.data?.nextCursor && (
            <Button
              variant="secondary"
              onClick={() => setCursor(blocks.data?.nextCursor ?? "")}
            >
              Trang tiếp theo
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
