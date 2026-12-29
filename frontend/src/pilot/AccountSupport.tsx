import { useCallback, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button, Modal } from "../components/ui";
import { useI18n } from "../i18n";
import { dateTimeLabel } from "../services/dates";
import { ApiError, errorText, payload } from "./api";
import { Community } from "./Community";
import { LoadFeedback } from "./Feedback";
import { usePilot } from "./PilotProvider";
import { useResource } from "./useResource";
import "./account-support.css";

const record = z.object({
  id: z.uuid(),
  kind: z.enum(["APPEAL", "DELETION"]),
  createdAt: z.iso.datetime({ offset: true }),
});
const myRequests = payload(
  z.array(
    record.extend({
      response: z.string().nullable(),
      closedAt: z.iso.datetime({ offset: true }).nullable(),
    }),
  ),
);
const queueEntry = record.extend({
  studentId: z.uuid(),
  message: z.string().nullable(),
});
const queuedRequests = payload(z.array(queueEntry));
const saved = payload(z.object({ id: z.uuid() }));
type Kind = z.infer<typeof record>["kind"];
type QueueEntry = z.infer<typeof queueEntry>;

function RequestDialog({
  kind,
  review,
  onClose,
  onSaved,
}: {
  kind: Kind;
  review?: QueueEntry;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { request } = usePilot();
  const { t, locale } = useI18n();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isAppeal = kind === "APPEAL";
  const needsMessage = Boolean(review) || isAppeal;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (needsMessage && !text.trim())) return;
    setBusy(true);
    setError("");
    try {
      if (review) {
        await request(`/account/requests/${review.id}/respond`, saved, {
          method: "POST",
          body: { response: text.trim() },
        });
      } else {
        await request("/account/requests", saved, {
          method: "POST",
          body: isAppeal
            ? { kind, message: text.trim() }
            : { kind, confirm: true },
        });
      }
      onSaved();
    } catch (err) {
      if (!review && err instanceof ApiError && err.status === 409) {
        // A different tab already sent this request. Reload its pending status.
        onSaved();
      } else {
        setError(errorText(err, locale));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t(isAppeal ? "help.appeal" : "help.delete")}
      onClose={() => !busy && onClose()}
    >
      <form className="pilot-form support-dialog" onSubmit={submit}>
        {review ? (
          <>
            <p>{t("help.queueHint")}</p>
            <p>
              {t("help.sender")} <code>{review.studentId}</code>
            </p>
            {review.message && (
              <p className="support-message">{review.message}</p>
            )}
          </>
        ) : (
          <p>{t(isAppeal ? "help.appealHint" : "help.deleteHint")}</p>
        )}
        {needsMessage && (
          <label className="field">
            {t(review ? "help.replyLabel" : "help.appealMessage")}
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={5}
              required
              maxLength={1000}
              disabled={busy}
            />
          </label>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            variant={review || isAppeal ? "primary" : "danger"}
            disabled={busy || (needsMessage && !text.trim())}
          >
            {t(
              busy
                ? "mod.processing"
                : review
                  ? "help.close"
                  : isAppeal
                    ? "help.submitAppeal"
                    : "help.submitDelete",
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function AccountSupport({
  restricted = false,
}: {
  restricted?: boolean;
}) {
  const { t } = useI18n();
  const { request } = usePilot();
  const [dialog, setDialog] = useState<Kind>();
  const load = useCallback(
    (signal: AbortSignal) =>
      request("/account/requests", myRequests, { signal }),
    [request],
  );
  const requests = useResource(load);
  const appeal = requests.data?.find((row) => row.kind === "APPEAL");
  const deletion = requests.data?.find((row) => row.kind === "DELETION");
  return (
    <section className="account-support">
      <h2>{t("help.title")}</h2>
      <Community />
      <LoadFeedback {...requests} />
      {requests.data?.map((row) => (
        <div className="support-result" key={row.id}>
          {row.closedAt ? (
            <>
              <strong>
                {t(
                  row.kind === "APPEAL"
                    ? "help.appealReply"
                    : "help.deleteReply",
                )}
              </strong>
              <p className="support-message">{row.response}</p>
            </>
          ) : (
            <strong role="status">
              {t(
                row.kind === "APPEAL"
                  ? "help.pendingAppeal"
                  : "help.pendingDelete",
              )}
            </strong>
          )}
          <small>{dateTimeLabel(row.closedAt ?? row.createdAt)}</small>
        </div>
      ))}
      {restricted && (!appeal || appeal.closedAt) && (
        <>
          <p>{t("help.appealHint")}</p>
          <Button onClick={() => setDialog("APPEAL")}>
            {t("help.appeal")}
          </Button>
        </>
      )}
      {(!deletion || deletion.closedAt) && (
        <Button variant="secondary" onClick={() => setDialog("DELETION")}>
          {t("help.delete")}
        </Button>
      )}
      {(requests.data?.length ?? 0) > 0 && (
        <Button
          variant="ghost"
          disabled={requests.loading}
          onClick={requests.retry}
        >
          {t("help.refresh")}
        </Button>
      )}
      {dialog && (
        <RequestDialog
          kind={dialog}
          onClose={() => setDialog(undefined)}
          onSaved={() => {
            setDialog(undefined);
            requests.retry();
          }}
        />
      )}
    </section>
  );
}

export function AccountRequestQueue() {
  const { t } = useI18n();
  const { request } = usePilot();
  const [offset, setOffset] = useState(0);
  const [review, setReview] = useState<QueueEntry>();
  const load = useCallback(
    (signal: AbortSignal) =>
      request(`/account/requests/queue?offset=${offset}`, queuedRequests, {
        signal,
      }),
    [request, offset],
  );
  const queue = useResource(load);
  return (
    <section className="admin-section">
      <header className="admin-section-header">
        <h2>{t("help.queue")}</h2>
        <Button
          variant="secondary"
          disabled={queue.loading}
          onClick={queue.retry}
        >
          {t("help.refresh")}
        </Button>
      </header>
      <p className="admin-secondary">{t("help.queueHint")}</p>
      <LoadFeedback {...queue} />
      {queue.data?.length === 0 && <p>{t("help.empty")}</p>}
      {queue.data?.map((row) => (
        <article key={row.id} className="support-result">
          <strong>
            {t(row.kind === "APPEAL" ? "help.appeal" : "help.delete")}
          </strong>
          <small>{dateTimeLabel(row.createdAt)}</small>
          <p>
            {t("help.sender")} <code>{row.studentId}</code>
          </p>
          {row.message && <p className="support-message">{row.message}</p>}
          <Button variant="secondary" onClick={() => setReview(row)}>
            {t("help.reply")}
          </Button>
        </article>
      ))}
      <div className="pilot-inline-actions">
        {offset > 0 && (
          <Button variant="ghost" onClick={() => setOffset(0)}>
            {t("common.backToStart")}
          </Button>
        )}
        {queue.data?.length === 20 && (
          <Button variant="secondary" onClick={() => setOffset(offset + 20)}>
            {t("common.nextPage")}
          </Button>
        )}
      </div>
      {review && (
        <RequestDialog
          kind={review.kind}
          review={review}
          onClose={() => setReview(undefined)}
          onSaved={() => {
            setReview(undefined);
            setOffset(0);
            queue.retry();
          }}
        />
      )}
    </section>
  );
}
