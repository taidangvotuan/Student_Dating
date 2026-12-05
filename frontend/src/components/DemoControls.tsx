import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, RotateCcw } from "lucide-react";
import { useDemo } from "../app/DemoProvider";
import { createInitialState } from "../mocks/data";
import { Button, Modal } from "./ui";

export default function DemoControls() {
  const { update } = useDemo();
  const navigate = useNavigate();
  const [reset, setReset] = useState(false);

  return (
    <section className="mobile-demo-controls" aria-label="Phiên dùng thử">
      <p>Dữ liệu dùng thử chỉ lưu trên trình duyệt này.</p>
      <div className="demo-control-buttons">
        <Button variant="secondary" onClick={() => setReset(true)}>
          <RotateCcw size={15} aria-hidden="true" />
          Đặt lại demo
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            update((s) => ({ ...s, session: false }));
            navigate("/login");
          }}
        >
          <LogOut size={15} aria-hidden="true" />
          Thoát trải nghiệm
        </Button>
      </div>
      {reset && (
        <Modal title="Bắt đầu lại trải nghiệm?" onClose={() => setReset(false)}>
          <p>
            Hồ sơ, tin nhắn và lượt tương tác thử nghiệm sẽ quay về mặc định.
          </p>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setReset(false)}>
              Giữ tiến độ
            </Button>
            <Button
              onClick={() => {
                update(() => ({ ...createInitialState(), session: true }));
                navigate("/discover");
              }}
            >
              Đặt lại demo
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
