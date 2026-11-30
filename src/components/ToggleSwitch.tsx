interface ToggleSwitchProps {
  checked: boolean;
  disabled?: boolean;
  loading?: boolean;
  onChange: (next: boolean) => void;
  title?: string;
  onColoredTile?: boolean;
}

export function ToggleSwitch({
  checked,
  disabled = false,
  loading = false,
  onChange,
  title,
  onColoredTile = false,
}: ToggleSwitchProps) {
  const trackStyle = onColoredTile
    ? checked
      ? {
          backgroundColor: 'var(--tile-toggle-on-bg)',
          borderColor: 'var(--tile-toggle-on-border)',
        }
      : {
          backgroundColor: 'var(--tile-toggle-off-bg)',
          borderColor: 'var(--tile-toggle-off-border)',
        }
    : checked
    ? {
        backgroundColor: 'var(--accent-primary)',
        borderColor: 'var(--accent-primary)',
      }
    : {
        backgroundColor: 'transparent',
        borderColor: 'var(--border-strong)',
      };

  const thumbBg = onColoredTile
    ? checked
      ? 'var(--tile-toggle-on-thumb)'
      : 'var(--tile-toggle-off-thumb)'
    : checked
    ? '#FFFFFF'
    : 'var(--text-secondary)';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      title={title}
      disabled={disabled || loading}
      style={trackStyle}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled && !loading) onChange(!checked);
      }}
      className={`relative inline-flex h-[22px] w-[42px] shrink-0 cursor-pointer items-center rounded-none border-[1.5px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] ${
        disabled || loading ? 'cursor-not-allowed opacity-45' : ''
      }`}
    >
      <span
        style={{ backgroundColor: thumbBg }}
        className={`pointer-events-none inline-block h-3 w-3 transform rounded-none transition-transform duration-150 ${
          checked ? 'translate-x-[23px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}
