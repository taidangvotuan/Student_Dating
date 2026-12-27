import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, RotateCcw } from "lucide-react";
import { useDemo } from "../app/DemoProvider";
import { useI18n } from "../i18n";
import { createInitialState } from "../mocks/data";
import { Button, Modal } from "./ui";

export default function DemoControls() {
  const { t } = useI18n();
  const { update } = useDemo();
  const navigate = useNavigate();
  const [reset, setReset] = useState(false);

  return (
    <section
      className="mobile-demo-controls"
      aria-label={t("demo.controlsAria")}
    >
      <p>{t("demo.controlsDesc")}</p>
      <div className="demo-control-buttons">
        <Button variant="secondary" onClick={() => setReset(true)}>
          <RotateCcw size={15} aria-hidden="true" />
          {t("nav.resetDemo")}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            update((s) => ({ ...s, session: false }));
            navigate("/login");
          }}
        >
          <LogOut size={15} aria-hidden="true" />
          {t("nav.exitDemo")}
        </Button>
      </div>
      {reset && (
        <Modal
          title={t("demo.resetModalTitle")}
          onClose={() => setReset(false)}
        >
          <p>{t("demo.resetModalDesc")}</p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setReset(false)}>
              {t("demo.keepProgress")}
            </Button>
            <Button
              onClick={() => {
                update(() => ({ ...createInitialState(), session: true }));
                navigate("/discover");
              }}
            >
              {t("nav.resetDemo")}
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
