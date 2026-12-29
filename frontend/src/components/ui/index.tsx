import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { CalendarDays, Heart, X, Compass } from "lucide-react";
import { formatDay, maskDay, parseDay } from "../../services/dates";
import { useI18n } from "../../i18n";

export function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark">
        <Heart
          size={16}
          strokeWidth={2.2}
          fill="currentColor"
          aria-hidden="true"
        />
      </span>
      <span>
        student<span className="brand-light">dating</span>
        <span className="brand-dot">.</span>
      </span>
    </span>
  );
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  return (
    <button
      type="button"
      className={`button button-${variant} ${className}`}
      {...props}
    />
  );
}

export function Field({
  label,
  error,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        aria-invalid={!!error}
        aria-describedby={error || hint ? `${id}-help` : undefined}
        {...props}
      />
      {(error || hint) && (
        <small className={error ? "error" : "muted"} id={`${id}-help`}>
          {error || hint}
        </small>
      )}
    </div>
  );
}

/** Browsers that can open their calendar from a button, beside the typed date. */
const canOpenCalendar =
  typeof HTMLInputElement !== "undefined" &&
  "showPicker" in HTMLInputElement.prototype;

/**
 * A date typed as dd/mm/yyyy whatever the browser's language: `<input type="date">` shows
 * mm/dd/yyyy in an English browser. `value` and `onChange` use yyyy-mm-dd; text that is not a
 * whole, real day yet is passed on as typed, so a validator reports it as invalid.
 */
export function DateField({
  label,
  value,
  onChange,
  error,
  hint,
  min,
  max,
  required,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  /** Limits for the calendar (yyyy-mm-dd); the form still checks typed dates. */
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  const calendar = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(() => formatDay(value));
  const [shownValue, setShownValue] = useState(value);
  // Follow a value set from outside (a loaded profile, a reset form), not one this field sent.
  if (value !== shownValue) {
    setShownValue(value);
    if ((parseDay(text) ?? text) !== value) setText(formatDay(value));
  }
  const day = parseDay(text);
  // The calendar input sits in the form, so a day outside its limits would block submit
  // without a message; it opens empty then, and the form reports the typed date.
  const calendarDay =
    day && (!min || day >= min) && (!max || day <= max) ? day : "";
  const describedBy = [error || hint ? `${id}-help` : "", `${id}-format`]
    .filter(Boolean)
    .join(" ");

  function change(next: string) {
    setText(next);
    const sent = parseDay(next) ?? next;
    setShownValue(sent);
    onChange(sent);
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="date-field-control">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="dd/mm/yyyy"
          maxLength={10}
          value={text}
          required={required}
          disabled={disabled}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          style={canOpenCalendar ? { paddingRight: 46 } : undefined}
          onChange={(event) => change(maskDay(event.target.value))}
          onBlur={() => {
            if (day && formatDay(day) !== text) setText(formatDay(day));
          }}
        />
        {canOpenCalendar && (
          <>
            <button
              type="button"
              className="date-field-calendar"
              aria-label={t("common.openCalendar", { label })}
              disabled={disabled}
              onClick={() => {
                try {
                  calendar.current?.showPicker();
                } catch {
                  // Typing the date still works when the browser refuses to open it.
                }
              }}
            >
              <CalendarDays size={18} aria-hidden="true" />
            </button>
            <input
              ref={calendar}
              type="date"
              tabIndex={-1}
              aria-hidden="true"
              value={calendarDay}
              min={min}
              max={max}
              disabled={disabled}
              // Inline, so no form stylesheet can make this helper input show.
              style={{
                position: "absolute",
                right: 0,
                bottom: 0,
                width: 1,
                height: 1,
                minHeight: 0,
                margin: 0,
                padding: 0,
                border: 0,
                opacity: 0,
                pointerEvents: "none",
              }}
              onChange={(event) => {
                if (!event.target.value) return;
                change(formatDay(event.target.value));
              }}
            />
          </>
        )}
      </div>
      {(error || hint) && (
        <small className={error ? "error" : "muted"} id={`${id}-help`}>
          {error || hint}
        </small>
      )}
      <span className="sr-only" id={`${id}-format`}>
        {t("common.dateFormatHint")}
      </span>
    </div>
  );
}

export function SelectField({
  label,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} {...props}>
        {children}
      </select>
    </div>
  );
}

export function Modal({
  title,
  children,
  onClose,
  className = "",
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      className={`modal ${className}`}
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header className="modal-header">
        <h2 id={id}>{title}</h2>
        <Button
          variant="ghost"
          aria-label={t("common.closeDialog")}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </Button>
      </header>
      {children}
    </dialog>
  );
}

export function EmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon" aria-hidden="true">
        <Compass size={22} strokeWidth={1.5} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}

export function Tags({ items }: { items: string[] }) {
  return (
    <div className="tags">
      {items.map((item) => (
        <span className="tag" key={item}>
          {item}
        </span>
      ))}
    </div>
  );
}
