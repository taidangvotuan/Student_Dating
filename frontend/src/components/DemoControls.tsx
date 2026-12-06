import { ShieldCheck, UserCog, UserRound } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useDemo } from "../app/DemoProvider";
import "./DemoControls.css";

export type DemoControlsProps = {
  variant?: "header" | "sidebar" | "compact";
  className?: string;
};

type RoleKey = "student" | "moderator" | "admin";

export default function DemoControls({
  variant = "header",
  className = "",
}: DemoControlsProps) {
  const { state, update } = useDemo();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const currentRole: RoleKey = pathname.startsWith("/admin")
    ? "admin"
    : pathname.startsWith("/moderator")
      ? "moderator"
      : "student";

  const handleSelectRole = (role: RoleKey) => {
    if (role === "student") {
      if (!state.session) {
        update((prev) => ({ ...prev, session: true }));
      }
      navigate("/discover");
      return;
    }
    if (role === "moderator") {
      navigate("/moderator/verify");
      return;
    }
    navigate("/admin/dashboard");
  };

  const roles: ReadonlyArray<{
    key: RoleKey;
    label: string;
    shortLabel: string;
    Icon: typeof UserRound;
  }> = [
    { key: "student", label: "Sinh viên", shortLabel: "SV", Icon: UserRound },
    {
      key: "moderator",
      label: "Kiểm duyệt viên",
      shortLabel: "Mod",
      Icon: ShieldCheck,
    },
    {
      key: "admin",
      label: "Quản trị viên",
      shortLabel: "Admin",
      Icon: UserCog,
    },
  ];

  return (
    <div
      className={`demo-controls demo-controls-${variant} ${className}`.trim()}
    >
      {variant === "sidebar" && (
        <span className="demo-controls-title">Vai trò nhanh</span>
      )}
      <div
        className="demo-controls-track"
        role="group"
        aria-label="Chuyển nhanh vai trò"
      >
        {roles.map(({ key, label, shortLabel, Icon }) => {
          const isActive = currentRole === key;
          const activeClass = isActive
            ? key === "student"
              ? "active-student"
              : "active-staff"
            : "";
          return (
            <button
              key={key}
              type="button"
              aria-pressed={isActive}
              aria-label={label}
              className={`demo-role-btn ${activeClass}`.trim()}
              onClick={() => handleSelectRole(key)}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{variant === "compact" ? shortLabel : label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
