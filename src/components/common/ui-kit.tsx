// Shared M1 UI primitives for the paper Workshop and warm-ink world HUD.
//
// The token layer lives in src/index.css: palette/scale custom properties, the
// `.surface-paper` / `.surface-ink` semantic surfaces, and the `.ui-*` utility classes.
// Every component below reads the semantic vars (--bg, --bg-2, --fg, --fg-muted, --line,
// --accent, --good, --bad, ...), so the same primitive works on either surface. Legacy
// `src/components/common/ui.tsx` stays untouched for the screens that are not restyled
// until M7.
//
// Exports: Button, IconButton, Switch, Chip, Card, Tip, StatBar, ProgressBar, TextInput,
// KeyCap, SectionLabel, Divider, Scrim, ModalShell, Row.
import {
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { cn } from '../../utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  active?: boolean;
}

/** The one button. Only one `primary` should appear per context. */
export function Button({ variant = 'secondary', size = 'md', active = false, className, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn('ui-btn', `ui-btn-${variant}`, `ui-btn-${size}`, active && 'is-active', className)}
      {...rest}
    />
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Accessible name; also becomes the tooltip when no `title` is supplied. */
  label: string;
  size?: 'sm' | 'md';
  variant?: 'ghost' | 'secondary' | 'primary';
}

/** Square icon-only button. Icons must be readable without color or a label. */
export function IconButton({ label, size = 'md', variant = 'ghost', className, type = 'button', title, children, ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={title ?? label}
      className={cn(
        'ui-icon-btn',
        size === 'md' && 'ui-icon-btn-lg',
        variant === 'secondary' && 'ui-btn-secondary',
        variant === 'primary' && 'ui-btn-primary',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'onClick' | 'children'> {
  checked: boolean;
  onChange?: (next: boolean) => void;
  onClick?: () => void;
  label?: ReactNode;
}

/** Compact role="switch" control for HUD/VehiclePanel options. */
export function Switch({ checked, onChange, onClick, label, title, className, disabled, ...rest }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      title={title}
      onClick={() => { onClick?.(); onChange?.(!checked); }}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] px-1 py-0.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55',
        checked ? 'text-[color:var(--fg)]' : 'text-[color:var(--fg-muted)]',
        className,
      )}
      {...rest}
    >
      <span
        aria-hidden="true"
        className="relative inline-flex h-[18px] w-[32px] items-center rounded-full border border-[color:var(--line)] transition-colors"
        style={{ background: checked ? 'var(--accent)' : 'var(--bg-2)' }}
      >
        <span
          className="inline-block h-[12px] w-[12px] rounded-full transition-transform"
          style={{
            background: checked ? 'var(--on-accent)' : 'var(--fg-muted)',
            transform: checked ? 'translateX(16px)' : 'translateX(2px)',
          }}
        />
      </span>
      {label ? <span>{label}</span> : null}
    </button>
  );
}

export type ChipTone = 'neutral' | 'good' | 'bad' | 'hot' | 'cold' | 'info' | 'amber';

export function Chip({ children, tone = 'neutral', title, className }: { children: ReactNode; tone?: ChipTone; title?: string; className?: string }) {
  return <span title={title} className={cn('ui-chip', `ui-chip-${tone}`, className)}>{children}</span>;
}

export interface CardProps extends HTMLAttributes<HTMLElement> {
  children?: ReactNode;
  flat?: boolean;
  as?: 'div' | 'section' | 'aside' | 'article';
}

/** Tonal raised surface; works on paper (warm card) and ink (dark card). */
export function Card({ children, className, flat = false, as = 'div', ...rest }: CardProps) {
  const Tag = as;
  return <Tag className={cn('ui-card', flat && 'ui-card-flat', className)} {...rest}>{children}</Tag>;
}

/** Lightweight hover/focus tooltip; the label is also exposed to assistive tech via title. */
export function Tip({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <span data-tip={label} title={label} className={cn('ui-tip inline-flex', className)}>{children}</span>;
}

export interface StatBarProps {
  label: string;
  value: number;
  max: number;
  next?: number;
  invert?: boolean;
  format?: (n: number) => string;
  compact?: boolean;
  className?: string;
}

/** Compact labelled bar with an optional preview delta (M1 bottom strip / details). */
export function StatBar({ label, value, max, next, invert = false, format = (n) => n.toFixed(0), compact = false, className }: StatBarProps) {
  const d = next !== undefined ? next - value : 0;
  const good = invert ? d < 0 : d > 0;
  const pct = Math.max(0, Math.min(100, (Math.max(0, value) / Math.max(1, max)) * 100));
  const nextPct = next !== undefined ? Math.max(0, Math.min(100, (Math.max(0, next) / Math.max(1, max)) * 100)) : pct;
  return (
    <div className={cn('flex min-w-0 items-center gap-2', compact ? 'text-[11px]' : 'text-xs', className)}>
      <span className="w-14 shrink-0 text-[color:var(--fg-muted)]">{label}</span>
      <span className="ui-stat-bar relative min-w-8 flex-1">
        <span className="ui-stat-bar-fill" style={{ width: `${pct}%`, background: 'var(--accent)' }} />
        {next !== undefined && Math.abs(d) > 0.001 ? (
          <span className="absolute inset-y-0 left-0 block rounded-full opacity-60" style={{ width: `${nextPct}%`, background: good ? 'var(--good)' : 'var(--bad)' }} />
        ) : null}
      </span>
      <span className="shrink-0 text-right font-semibold tabular-nums text-[color:var(--fg)]">
        {format(next ?? value)}
        {next !== undefined && Math.abs(d) > 0.001 ? (
          <b className="ml-1 font-bold" style={{ color: good ? 'var(--good)' : 'var(--bad)' }}>{d > 0 ? '+' : ''}{format(d)}</b>
        ) : null}
      </span>
    </div>
  );
}

export function ProgressBar({ value, max, tone = 'accent', className }: { value: number; max: number; tone?: 'accent' | 'good' | 'bad' | 'hot' | 'cold'; className?: string }) {
  const pct = Math.max(0, Math.min(100, (Math.max(0, value) / Math.max(1, max)) * 100));
  const bg = tone === 'accent' ? 'var(--accent)' : `var(--${tone})`;
  return (
    <div className={cn('ui-progress-bar', className)}>
      <span className="ui-progress-bar-fill" style={{ width: `${pct}%`, background: bg }} />
    </div>
  );
}

/** Text input styled for either surface; all native input props pass through. */
export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function TextInput({ className, ...rest }, ref) {
  return <input ref={ref} className={cn('ui-input', className)} {...rest} />;
});

export function KeyCap({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cn('ui-kbd', className)}>{children}</kbd>;
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]', className)}>{children}</div>;
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn('h-px w-full bg-[color:var(--line)]', className)} />;
}

export function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex items-center gap-2', className)}>{children}</div>;
}

/** Dim scrim. Clicking the scrim can dismiss the surrounding sheet. */
export function Scrim({ children, onClose, className }: { children?: ReactNode; onClose?: () => void; className?: string }) {
  return (
    <div className={cn('fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm', className)} onMouseDown={onClose}>
      {children}
    </div>
  );
}

/** Paper card modal shell for future screens; not used by the M1 Workshop (full-window). */
export function ModalShell({ title, onClose, children, className }: { title?: ReactNode; onClose?: () => void; children: ReactNode; className?: string }) {
  return (
    <Scrim onClose={onClose}>
      <div
        className={cn('ui-card surface-paper flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-[var(--radius-lg)] shadow-[var(--shadow-2)]', className)}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {title ? (
          <div className="flex items-center justify-between border-b border-[color:var(--line)] px-5 py-3">
            <h2 className="text-[length:var(--type-lg)] font-black tracking-wide text-[color:var(--fg)]">{title}</h2>
            {onClose ? (
              <button type="button" onClick={onClose} aria-label="Close" title="Close" className="ui-icon-btn">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg>
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="overflow-y-auto p-4 text-[color:var(--fg)] sm:p-5">{children}</div>
      </div>
    </Scrim>
  );
}
