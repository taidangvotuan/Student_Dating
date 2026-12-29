import { useCallback, useState, type FormEvent } from "react";
import { z } from "zod";
import { CoastalAuthLayout } from "../components/auth/CoastalAuthLayout";
import { Button, Field, Modal } from "../components/ui";
import { translateAccountStatus, useI18n } from "../i18n";
import { dateTimeLabel } from "../services/dates";
import { AccountSupport } from "./AccountSupport";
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

export function AccountGate({ account }: { account: AccountData }) {
  const { locale, t } = useI18n();
  const { request, auth, refresh } = usePilot();
  const restricted =
    account.accountStatus === "TAM_KHOA" ||
    account.accountStatus === "KHOA_VINH_VIEN";
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!account.canReactivate || restricted) return;
      {
        const result = await auth.signInWithPassword({
          email: account.email,
          password,
        });
        if (result.error) {
          setError(t("account.wrongPassword"));
          return;
        }
        // Use the newly issued token through the provider on the next render.
        const { data } = await auth.getSession();
        if (!data.session) throw new Error(t("error.missingSession"));
        await request("/account/reactivate", acknowledgement, {
          method: "POST",
        });
      }
      refresh();
    } catch (err) {
      setError(errorText(err, locale));
    } finally {
      setBusy(false);
      setPassword("");
    }
  }

  return (
    <CoastalAuthLayout>
      <section className="coastal-form-content pilot-form">
        <h1>
          {account.deactivated && !restricted
            ? t("account.reactivateTitle")
            : t("account.restrictedTitle")}
        </h1>
        <p style={{ margin: 0, color: "var(--ink-soft)", lineHeight: 1.55 }}>
          {account.deactivated && !restricted
            ? t("account.reactivatePrompt")
            : translateAccountStatus(account.accountStatus, locale) ||
              t("account.restrictedFallback")}
        </p>
        {restricted && (
          <div className="account-restriction">
            <strong>{t("help.reason")}</strong>
            <p className="support-message">
              {account.restrictionReason || t("help.reasonMissing")}
            </p>
            <p>
              {account.accountStatus === "KHOA_VINH_VIEN"
                ? t("help.permanent")
                : account.restrictionEndsAt
                  ? t("help.ends", {
                      date: dateTimeLabel(account.restrictionEndsAt),
                    })
                  : t("help.endsMissing")}
            </p>
          </div>
        )}
        {account.canReactivate && !restricted && (
          <form className="pilot-form" onSubmit={submit}>
            <Field
              label={t("account.confirmPassword")}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Button type="submit" disabled={busy}>
              {t("account.reactivateButton")}
            </Button>
          </form>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <AccountSupport restricted={restricted} />
        <Button
          variant="secondary"
          onClick={() => void auth.signOut({ scope: "local" })}
        >
          {t("common.signOut")}
        </Button>
      </section>
    </CoastalAuthLayout>
  );
}

/**
 * Account settings. Staff accounts (moderators and admins) have no dating
 * profile and do not need the block list.
 */
export function AccountSettings({ staff = false }: { staff?: boolean }) {
  const { locale, t } = useI18n();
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
      setError(errorText(err, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ maxWidth: "46rem", minWidth: 0 }}>
      <div className="page-heading">
        <h1>{t("account.settingsTitle")}</h1>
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
              {t("account.deactivateHeading")}
            </h2>
            <p
              className="muted"
              style={{ margin: "4px 0 0", fontSize: "13px" }}
            >
              {staff
                ? t("account.deactivateStaffDesc")
                : t("account.deactivateStudentDesc")}
            </p>
          </div>
          <div>
            <Button variant="danger" onClick={() => setConfirm(true)}>
              {t("account.deactivateButton")}
            </Button>
          </div>
        </section>
        <AccountSupport />
      </div>

      {confirm && (
        <Modal
          title={t("account.deactivateModalTitle")}
          onClose={() => setConfirm(false)}
        >
          <p>
            {staff
              ? t("account.deactivateModalStaff")
              : t("account.deactivateModalStudent")}{" "}
            {t("account.deactivateModalCommon")}
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void deactivate()}
            >
              {t("account.deactivateConfirm")}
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
  const { locale, t } = useI18n();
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
      setNotice(t("account.unblockedNotice"));
      blocks.retry();
      refresh();
    } catch (err) {
      setError(errorText(err, locale));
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
          {t("account.blockedHeading")}
        </h2>
        <p className="muted" style={{ margin: "4px 0 0", fontSize: "13px" }}>
          {t("account.blockedDesc")}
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
                {t("common.unblock")}
              </Button>
            </div>
          ))}
        </div>
      )}
      {blocks.data && !blocks.data.items.length && (
        <p className="muted" style={{ margin: 0, fontSize: "14px" }}>
          {t("account.blockedEmpty")}
        </p>
      )}
      {(cursor || blocks.data?.nextCursor) && (
        <div className="pilot-inline-actions">
          {cursor && (
            <Button variant="ghost" onClick={() => setCursor("")}>
              {t("common.backToStart")}
            </Button>
          )}
          {blocks.data?.nextCursor && (
            <Button
              variant="secondary"
              onClick={() => setCursor(blocks.data?.nextCursor ?? "")}
            >
              {t("common.nextPage")}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
