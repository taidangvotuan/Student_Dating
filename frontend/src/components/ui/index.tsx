import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ClipboardEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import {
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Heart,
  Minus,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";

export type BrandProps = {
  label?: string;
  className?: string;
};

export function Brand({ label = "CampusDate", className = "" }: BrandProps) {
  return (
    <span className={`brand ${className}`.trim()}>
      <span className="brand-mark" aria-hidden="true">
        <Heart size={16} fill="currentColor" />
      </span>
      <span>{label}</span>
    </span>
  );
}

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "adminPrimary";

export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
};

const BUTTON_VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: "button-primary",
  secondary: "button-secondary",
  ghost: "button-ghost",
  danger: "button-danger",
  adminPrimary: "button-admin-primary",
};

export function Button({
  variant = "primary",
  size = "md",
  leftIcon,
  rightIcon,
  fullWidth = false,
  className = "",
  children,
  ...props
}: ButtonProps) {
  const classes = [
    "button",
    BUTTON_VARIANT_CLASS[variant],
    `button-${size}`,
    fullWidth ? "full-width" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button type="button" className={classes} {...props}>
      {leftIcon && (
        <span className="button-icon" aria-hidden="true">
          {leftIcon}
        </span>
      )}
      {children}
      {rightIcon && (
        <span className="button-icon" aria-hidden="true">
          {rightIcon}
        </span>
      )}
    </button>
  );
}

export type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
  showPasswordToggle?: boolean;
};

export function Field({
  label,
  error,
  hint,
  showPasswordToggle = false,
  type,
  className = "",
  ...props
}: FieldProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const canToggle = showPasswordToggle && type === "password";
  const resolvedType = canToggle ? (revealed ? "text" : "password") : type;
  return (
    <div className={`field ${className}`.trim()}>
      <label htmlFor={id}>{label}</label>
      <div
        className={`field-control ${canToggle ? "field-has-toggle" : ""}`.trim()}
      >
        <input
          id={id}
          type={resolvedType}
          aria-invalid={!!error}
          aria-describedby={error || hint ? `${id}-help` : undefined}
          {...props}
        />
        {canToggle && (
          <Button
            variant="ghost"
            size="sm"
            className="field-password-toggle"
            aria-label={revealed ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            onClick={() => setRevealed((prev) => !prev)}
          >
            {revealed ? <EyeOff size={18} /> : <Eye size={18} />}
          </Button>
        )}
      </div>
      {(error || hint) && (
        <small className={error ? "error" : "muted"} id={`${id}-help`}>
          {error || hint}
        </small>
      )}
    </div>
  );
}

export type SelectFieldProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
};

export function SelectField({
  label,
  error,
  hint,
  className = "",
  children,
  ...props
}: SelectFieldProps) {
  const id = useId();
  return (
    <div className={`field ${className}`.trim()}>
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        aria-invalid={!!error}
        aria-describedby={error || hint ? `${id}-help` : undefined}
        {...props}
      >
        {children}
      </select>
      {(error || hint) && (
        <small className={error ? "error" : "muted"} id={`${id}-help`}>
          {error || hint}
        </small>
      )}
    </div>
  );
}

export type ModalSize = "sm" | "md" | "lg";

export type ModalProps = {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
  description?: string;
  icon?: ReactNode;
  size?: ModalSize;
};

export function Modal({
  title,
  children,
  onClose,
  className = "",
  description,
  icon,
  size = "md",
}: ModalProps) {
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
      className={`modal modal-${size} ${className}`.trim()}
      ref={ref}
      aria-labelledby={id}
      aria-describedby={description ? `${id}-desc` : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header className="modal-header">
        <div className="modal-title-wrap">
          {icon && (
            <span className="modal-icon" aria-hidden="true">
              {icon}
            </span>
          )}
          <h2 id={id}>{title}</h2>
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Đóng hộp thoại"
          onClick={onClose}
        >
          <X size={20} />
        </Button>
      </header>
      {description && (
        <p className="modal-description" id={`${id}-desc`}>
          {description}
        </p>
      )}
      {children}
    </dialog>
  );
}

export type EmptyStateProps = {
  title: string;
  description: string;
  icon?: ReactNode;
  children?: ReactNode;
  className?: string;
};

export function EmptyState({
  title,
  description,
  icon,
  children,
  className = "",
}: EmptyStateProps) {
  return (
    <div className={`empty-state ${className}`.trim()}>
      <span className="empty-icon" aria-hidden="true">
        {icon || <Sparkles size={28} />}
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}

export type TagsProps = {
  items: string[];
  variant?: "readonly" | "selectable" | "removable";
  selected?: string[];
  onToggle?: (item: string) => void;
  onRemove?: (item: string) => void;
  className?: string;
};

export function Tags({
  items,
  variant = "readonly",
  selected = [],
  onToggle,
  onRemove,
  className = "",
}: TagsProps) {
  return (
    <div className={`tags ${className}`.trim()}>
      {items.map((item) => {
        if (variant === "selectable") {
          const isSelected = selected.includes(item);
          return (
            <button
              key={item}
              type="button"
              aria-pressed={isSelected}
              className={`tag tag-selectable ${isSelected ? "selected" : ""}`.trim()}
              onClick={() => onToggle?.(item)}
            >
              {item}
            </button>
          );
        }
        if (variant === "removable") {
          return (
            <span className="tag tag-removable" key={item}>
              <span>{item}</span>
              <button
                type="button"
                className="tag-remove"
                aria-label={`Xóa ${item}`}
                onClick={() => onRemove?.(item)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </span>
          );
        }
        return (
          <span className="tag tag-readonly" key={item}>
            {item}
          </span>
        );
      })}
    </div>
  );
}

export type StatusBadgeVariant = "active" | "pending" | "danger" | "muted";

export type StatusBadgeProps = {
  status: StatusBadgeVariant;
  label: string;
  showDot?: boolean;
  className?: string;
};

export function StatusBadge({
  status,
  label,
  showDot = true,
  className = "",
}: StatusBadgeProps) {
  return (
    <span className={`status-badge status-badge-${status} ${className}`.trim()}>
      {showDot && <span className="status-badge-dot" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}

export type OTPInputProps = {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean;
  error?: string;
  label?: string;
  autoFocus?: boolean;
  className?: string;
};

export function OTPInput({
  value,
  onChange,
  length = 6,
  disabled = false,
  error,
  label = "Mã xác thực OTP",
  autoFocus = false,
  className = "",
}: OTPInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const id = useId();
  const normalized = value.replace(/\D/g, "").slice(0, length);
  const digits = Array.from({ length }, (_, idx) => normalized[idx] ?? "");

  const focusIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(length - 1, idx));
    inputsRef.current[clamped]?.focus();
  };

  const commitDigits = (nextDigits: string[]) => {
    onChange(nextDigits.join("").slice(0, length));
  };

  const handleDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[idx] = "";
      commitDigits(next);
      return;
    }
    const next = [...digits];
    if (clean.length === 1) {
      next[idx] = clean;
      commitDigits(next);
      if (idx < length - 1) focusIndex(idx + 1);
      return;
    }
    for (let i = 0; i < clean.length && idx + i < length; i++) {
      next[idx + i] = clean[i];
    }
    commitDigits(next);
    focusIndex(Math.min(idx + clean.length, length - 1));
  };

  const handleKeyDown = (idx: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      if (digits[idx]) {
        const next = [...digits];
        next[idx] = "";
        commitDigits(next);
      } else if (idx > 0) {
        const next = [...digits];
        next[idx - 1] = "";
        commitDigits(next);
        focusIndex(idx - 1);
      }
      event.preventDefault();
    } else if (event.key === "ArrowLeft" && idx > 0) {
      event.preventDefault();
      focusIndex(idx - 1);
    } else if (event.key === "ArrowRight" && idx < length - 1) {
      event.preventDefault();
      focusIndex(idx + 1);
    }
  };

  const handlePaste = (idx: number, event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    event.preventDefault();
    const next = [...digits];
    for (let i = 0; i < pasted.length && idx + i < length; i++) {
      next[idx + i] = pasted[i];
    }
    commitDigits(next);
    focusIndex(Math.min(idx + pasted.length, length - 1));
  };

  return (
    <div className={`otp-field ${className}`.trim()}>
      {label && (
        <span className="otp-label" id={`${id}-label`}>
          {label}
        </span>
      )}
      <div
        className="otp-group"
        role="group"
        aria-labelledby={label ? `${id}-label` : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      >
        {digits.map((digit, idx) => (
          <input
            key={idx}
            ref={(el) => {
              inputsRef.current[idx] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={idx === 0 ? "one-time-code" : "off"}
            maxLength={1}
            value={digit}
            disabled={disabled}
            autoFocus={autoFocus && idx === 0}
            aria-label={`${label} - chữ số ${idx + 1}`}
            aria-invalid={!!error}
            className={`otp-box ${error ? "otp-box-error" : ""}`.trim()}
            onChange={(event) => handleDigitChange(idx, event.target.value)}
            onKeyDown={(event) => handleKeyDown(idx, event)}
            onPaste={(event) => handlePaste(idx, event)}
          />
        ))}
      </div>
      {error && (
        <small className="error" id={`${id}-error`}>
          {error}
        </small>
      )}
    </div>
  );
}

export type ToggleSwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  hideLabel?: boolean;
  tone?: "default" | "admin";
  disabled?: boolean;
  id?: string;
  className?: string;
};

export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  hideLabel = false,
  tone = "default",
  disabled = false,
  id,
  className = "",
}: ToggleSwitchProps) {
  const generatedId = useId();
  const controlId = id || generatedId;
  return (
    <button
      id={controlId}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={`toggle-switch ${tone === "admin" ? "toggle-switch-admin" : ""} ${checked ? "toggle-switch-checked" : ""} ${hideLabel ? "toggle-switch-compact" : ""} ${className}`.trim()}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb" />
      </span>
      {hideLabel ? (
        <span className="sr-only">{label}</span>
      ) : (
        <span className="toggle-copy">
          <span className="toggle-label">{label}</span>
          {description && (
            <span className="toggle-description">{description}</span>
          )}
        </span>
      )}
    </button>
  );
}

export type VerifiedBadgeProps = {
  showTooltip?: boolean;
  tooltipText?: string;
  size?: "sm" | "md";
  className?: string;
};

export function VerifiedBadge({
  showTooltip = false,
  tooltipText = "Sinh viên đã xác thực",
  size = "md",
  className = "",
}: VerifiedBadgeProps) {
  return (
    <span
      className={`verified-badge verified-badge-${size} ${className}`.trim()}
      title={tooltipText}
    >
      <span
        className="verified-icon"
        role="img"
        aria-label={tooltipText}
      >
        <Check size={size === "sm" ? 11 : 13} strokeWidth={3} aria-hidden="true" />
      </span>
      {showTooltip && <span className="verified-tooltip">{tooltipText}</span>}
    </span>
  );
}

export type KPICardProps = {
  label: string;
  value: string | number;
  icon?: ReactNode;
  trendText?: string;
  trendDirection?: "up" | "down" | "neutral";
  trendTone?: "positive" | "negative" | "neutral";
  className?: string;
};

export function KPICard({
  label,
  value,
  icon,
  trendText,
  trendDirection = "up",
  trendTone,
  className = "",
}: KPICardProps) {
  const TrendIcon =
    trendDirection === "down"
      ? TrendingDown
      : trendDirection === "neutral"
        ? Minus
        : TrendingUp;
  const resolvedTone =
    trendTone ??
    (trendDirection === "down"
      ? "negative"
      : trendDirection === "neutral"
        ? "neutral"
        : "positive");
  return (
    <article className={`kpi-card ${className}`.trim()}>
      <div className="kpi-header">
        {icon && (
          <span className="kpi-icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <span className="kpi-label">{label}</span>
      </div>
      <strong className="kpi-value">{value}</strong>
      {trendText && (
        <div className={`kpi-trend kpi-trend-${resolvedTone}`.trim()}>
          <TrendIcon size={16} aria-hidden="true" />
          <span>{trendText}</span>
        </div>
      )}
    </article>
  );
}

export type StepperStep = {
  label: string;
};

export const DEFAULT_ONBOARDING_STEPS: readonly StepperStep[] = [
  { label: "Tạo tài khoản" },
  { label: "Xác thực email" },
  { label: "Xác thực SV & Hồ sơ" },
];

export type StepperProps = {
  currentStep: number;
  steps?: readonly StepperStep[];
  onStepClick?: (step: number) => void;
  ariaLabel?: string;
  className?: string;
};

export function Stepper({
  currentStep,
  steps = DEFAULT_ONBOARDING_STEPS,
  onStepClick,
  ariaLabel = "Tiến trình đăng ký",
  className = "",
}: StepperProps) {
  return (
    <nav aria-label={ariaLabel} className={`stepper ${className}`.trim()}>
      <ol className="stepper-list">
        {steps.map((step, index) => {
          const stepNumber = index + 1;
          const isCompleted = stepNumber < currentStep;
          const isCurrent = stepNumber === currentStep;
          const stateClass = isCurrent
            ? "stepper-item-current"
            : isCompleted
              ? "stepper-item-done"
              : "stepper-item-upcoming";
          const statusLabel = isCurrent
            ? "Đang thực hiện"
            : isCompleted
              ? "Hoàn tất"
              : "Tiếp theo";

          const content = (
            <>
              <span className="stepper-badge" aria-hidden="true">
                {stepNumber}/{steps.length}
              </span>
              <span className="stepper-copy">
                <span className="stepper-title">{step.label}</span>
                <span className="stepper-status">{statusLabel}</span>
              </span>
            </>
          );

          return (
            <li
              key={step.label}
              className={`stepper-item ${stateClass}`.trim()}
              aria-current={!onStepClick && isCurrent ? "step" : undefined}
            >
              {onStepClick ? (
                <button
                  type="button"
                  className="stepper-trigger"
                  aria-current={isCurrent ? "step" : undefined}
                  onClick={() => onStepClick(stepNumber)}
                >
                  {content}
                </button>
              ) : (
                <div className="stepper-item-inner">{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export type SegmentedOption<T extends string = string> = {
  value: T;
  label: string;
  disabled?: boolean;
};

export type SegmentedControlProps<T extends string = string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  ariaLabel?: string;
  className?: string;
};

export function SegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  label,
  ariaLabel,
  className = "",
}: SegmentedControlProps<T>) {
  const labelId = useId();
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const firstEnabledIndex = options.findIndex((item) => !item.disabled);
  const hasSelected = options.some((item) => item.value === value && !item.disabled);

  const handleKeyDown = (
    index: number,
    event: KeyboardEvent<HTMLButtonElement>,
  ) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const count = options.length;
    for (let offset = 1; offset <= count; offset++) {
      const nextIndex = (index + direction * offset + count) % count;
      const candidate = options[nextIndex];
      if (candidate && !candidate.disabled) {
        event.preventDefault();
        onChange(candidate.value);
        optionRefs.current[nextIndex]?.focus();
        break;
      }
    }
  };

  return (
    <div className={`segmented-control ${className}`.trim()}>
      {label && (
        <span className="segmented-label" id={labelId}>
          {label}
        </span>
      )}
      <div
        className="segmented-track"
        role="radiogroup"
        aria-labelledby={label ? labelId : undefined}
        aria-label={!label ? ariaLabel : undefined}
      >
        {options.map((option, index) => {
          const isSelected = option.value === value;
          const isTabbable =
            isSelected || (!hasSelected && index === firstEnabledIndex);
          return (
            <button
              key={option.value}
              ref={(el) => {
                optionRefs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={option.disabled}
              tabIndex={isTabbable ? 0 : -1}
              className={`segmented-option ${isSelected ? "selected" : ""}`.trim()}
              onClick={() => onChange(option.value)}
              onKeyDown={(event) => handleKeyDown(index, event)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export type MessageDeliveryStatus = "sent" | "read" | "error";

export type MessageBubbleProps = {
  sender: "me" | "other";
  body: string;
  timestamp: string;
  dateTime?: string;
  delivery?: MessageDeliveryStatus;
  showMetadata?: boolean;
  className?: string;
};

export function MessageBubble({
  sender,
  body,
  timestamp,
  dateTime,
  delivery,
  showMetadata = true,
  className = "",
}: MessageBubbleProps) {
  return (
    <div
      className={`message-bubble-wrap message-bubble-${sender} ${className}`.trim()}
    >
      <div className="message-bubble">{body}</div>
      {showMetadata && (
        <div className="message-bubble-meta">
          <time dateTime={dateTime}>{timestamp}</time>
          {sender === "me" && delivery === "sent" && (
            <span className="message-delivery-status">
              <CheckCheck size={14} aria-hidden="true" /> Đã gửi
            </span>
          )}
          {sender === "me" && delivery === "read" && (
            <span className="message-delivery-status message-delivery-read">
              <CheckCheck size={14} aria-hidden="true" /> Đã đọc
            </span>
          )}
          {sender === "me" && delivery === "error" && (
            <span className="message-delivery-error">Chưa gửi được</span>
          )}
        </div>
      )}
    </div>
  );
}

export type PaginationProps = {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  itemLabel?: string;
  onPageChange: (page: number) => void;
  className?: string;
};

export function Pagination({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  itemLabel = "mục",
  onPageChange,
  className = "",
}: PaginationProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, currentPage), safeTotalPages);
  const startItem = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem =
    totalItems === 0 ? 0 : Math.min(totalItems, safePage * pageSize);

  const pages = Array.from({ length: safeTotalPages }, (_, idx) => idx + 1);

  return (
    <nav
      className={`pagination ${className}`.trim()}
      aria-label="Phân trang"
    >
      <p className="pagination-summary">
        {totalItems === 0
          ? `Hiển thị 0 trong 0 ${itemLabel}`
          : `Hiển thị ${startItem}–${endItem} trong ${totalItems.toLocaleString("vi-VN")} ${itemLabel}`}
      </p>
      <div className="pagination-controls">
        <button
          type="button"
          className="pagination-btn"
          disabled={safePage <= 1}
          aria-label="Trang trước"
          onClick={() => onPageChange(safePage - 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
          <span>Trước</span>
        </button>
        {pages.map((page) => {
          const isCurrent = page === safePage;
          return (
            <button
              key={page}
              type="button"
              className={`pagination-page ${isCurrent ? "active" : ""}`.trim()}
              aria-current={isCurrent ? "page" : undefined}
              aria-label={`Trang ${page}`}
              onClick={() => onPageChange(page)}
            >
              {page}
            </button>
          );
        })}
        <button
          type="button"
          className="pagination-btn"
          disabled={safePage >= safeTotalPages}
          aria-label="Trang sau"
          onClick={() => onPageChange(safePage + 1)}
        >
          <span>Sau</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
