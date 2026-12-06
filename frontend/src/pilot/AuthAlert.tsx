import { CircleAlert } from "lucide-react";

export function AuthAlert({
  message,
  title,
  id,
}: {
  message: string;
  title?: string;
  id?: string;
}) {
  return (
    <div id={id} role="alert" className="pilot-auth-alert">
      <CircleAlert size={16} aria-hidden="true" />
      <div>
        {title && <strong>{title}</strong>}
        <p>{message}</p>
      </div>
    </div>
  );
}
