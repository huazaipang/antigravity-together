import type { ReactNode } from 'react';
import { X } from 'lucide-react';

interface DrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  accentColor?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  widthClass?: string;
}

export function Drawer({
  open,
  title,
  subtitle,
  badge,
  accentColor = 'var(--accent-primary)',
  onClose,
  children,
  footer,
  widthClass = 'w-[420px]',
}: DrawerProps) {
  if (!open) return null;

  return (
    <aside
      style={{ borderTop: `3px solid ${accentColor}` }}
      className={`${widthClass} shrink-0 border-l border-[var(--border-subtle)] bg-[var(--panel-bg)] flex flex-col h-full rounded-none`}
    >
      <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-light tracking-tight text-[var(--text-primary)] truncate">
              {title}
            </h2>
            {badge}
          </div>
          {subtitle && (
            <p className="mt-1 text-xs font-mono text-[var(--text-muted)] truncate" title={subtitle}>
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-none text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--panel-elevated)] transition-colors"
          aria-label="关闭详情面板"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

      {footer && (
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--panel-subtle)] flex items-center justify-between gap-2">
          {footer}
        </div>
      )}
    </aside>
  );
}
