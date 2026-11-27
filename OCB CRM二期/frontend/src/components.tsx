import { ReactNode, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide = false
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="modal-layer" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true">
        <header className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </section>
    </div>
  );
}

export function MultiFilter({
  label,
  options,
  selected,
  onChange
}: {
  label: string;
  options: { value: string; count?: number }[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggle = (value: string) => {
    onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]);
  };
  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);
  return (
    <div className="multi-filter" ref={rootRef}>
      <button className={`filter-trigger ${selected.length ? "has-value" : ""}`} onClick={() => setOpen(!open)}>
        <span>{label}{selected.length ? ` · ${selected.length}` : ""}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="filter-menu">
          {options.map((option) => (
            <button key={option.value} className="filter-option" onClick={() => toggle(option.value)}>
              <span className={`mini-check ${selected.includes(option.value) ? "checked" : ""}`}>
                {selected.includes(option.value) && <Check size={11} />}
              </span>
              <span>{option.value}</span>
              {option.count !== undefined && <small>{option.count}</small>}
            </button>
          ))}
          {!options.length && <span className="muted filter-empty">暂无可选值</span>}
        </div>
      )}
    </div>
  );
}

export function TagChip({ name, tone = "teal" }: { name: string; tone?: "teal" | "amber" | "muted" | "red" }) {
  return <span className={`tag-chip ${tone}`}>{name}</span>;
}

export function EmptyState({
  title,
  description,
  action
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-mark">M</span>
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function PageHeader({
  kicker,
  title,
  description,
  actions
}: {
  kicker: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <div className="page-kicker">{kicker}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Spinner({ label = "正在读取数据" }: { label?: string }) {
  return (
    <div className="loading-state">
      <span className="spinner" />
      <span>{label}</span>
    </div>
  );
}
