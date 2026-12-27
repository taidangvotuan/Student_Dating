import { useEffect, useState } from "react";
import { Button } from "../components/ui";
import { useI18n } from "../i18n";

export function useOtpCooldown() {
  const [deadline, setDeadline] = useState(0);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (remaining === 0) window.clearInterval(timer);
    };
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [deadline]);
  return {
    seconds,
    isCoolingDown: () => Date.now() < deadline,
    start: () => {
      setDeadline(Date.now() + 60_000);
      setSeconds(60);
    },
  };
}

export function OtpResendButton({
  seconds,
  busy,
  onClick,
}: {
  seconds: number;
  busy: boolean;
  onClick: () => void;
}) {
  const { t } = useI18n();
  return (
    <Button
      variant="secondary"
      className={`pilot-otp-resend${seconds > 0 ? " is-cooling" : ""}`}
      disabled={busy || seconds > 0}
      onClick={onClick}
    >
      {seconds > 0
        ? t("auth.resendAfter", { seconds })
        : t("auth.resendCode")}
    </Button>
  );
}
