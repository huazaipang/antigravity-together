import { useEffect, useRef, useState, type ReactNode } from 'react';

export type TileMotif = 'arc' | 'grid' | 'diagonal' | 'rings' | 'none';

interface MetroTileProps {
  bg?: string;
  muted?: boolean;
  accentLeft?: string;
  selected?: boolean;
  motif?: TileMotif;
  liveFaces?: ReactNode[];
  onClick?: () => void;
  className?: string;
  children?: ReactNode;
  ariaLabel?: string;
  asButton?: boolean;
}

function TileMotifArt({ motif }: { motif: TileMotif }) {
  if (motif === 'none') return null;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 120"
      className="pointer-events-none absolute -right-3 -top-3 w-28 h-28 opacity-[0.055] select-none"
      fill="none"
    >
      {motif === 'arc' && (
        <>
          <circle cx="96" cy="24" r="56" stroke="currentColor" strokeWidth="14" />
          <circle cx="96" cy="24" r="26" fill="currentColor" />
        </>
      )}
      {motif === 'grid' && (
        <>
          <rect x="44" y="8" width="28" height="28" fill="currentColor" />
          <rect x="80" y="8" width="28" height="28" stroke="currentColor" strokeWidth="4" />
          <rect x="44" y="44" width="28" height="28" stroke="currentColor" strokeWidth="4" />
          <rect x="80" y="44" width="28" height="28" fill="currentColor" />
        </>
      )}
      {motif === 'diagonal' && (
        <>
          <line x1="20" y1="110" x2="115" y2="15" stroke="currentColor" strokeWidth="12" />
          <line x1="56" y1="115" x2="118" y2="53" stroke="currentColor" strokeWidth="6" />
        </>
      )}
      {motif === 'rings' && (
        <>
          <circle cx="88" cy="34" r="40" stroke="currentColor" strokeWidth="3" />
          <circle cx="88" cy="34" r="24" stroke="currentColor" strokeWidth="3" />
          <circle cx="88" cy="34" r="9" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

export function MetroTile({
  bg,
  muted = false,
  accentLeft,
  selected = false,
  motif = 'none',
  liveFaces,
  onClick,
  className = '',
  children,
  ariaLabel,
  asButton = false,
}: MetroTileProps) {
  const tileRef = useRef<HTMLDivElement | null>(null);
  const [faceIndex, setFaceIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const faceCount = liveFaces?.length || 0;

  useEffect(() => {
    if (faceCount <= 1 || paused) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setFaceIndex((idx) => (idx + 1) % faceCount);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [faceCount, paused]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = tileRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  const resolvedBg = muted ? 'var(--tile-muted-bg)' : bg || 'var(--tile-plugins)';
  const resolvedFg = muted ? 'var(--tile-muted-fg)' : 'var(--tile-fg)';

  const interactiveClass = onClick ? 'cursor-pointer' : '';
  const stateClasses = [
    'metro-tile',
    muted ? 'metro-tile--muted' : '',
    selected ? 'metro-tile--selected' : '',
    interactiveClass,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={tileRef}
      role={asButton || onClick ? 'button' : undefined}
      tabIndex={asButton || onClick ? 0 : undefined}
      aria-label={ariaLabel}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      style={{
        backgroundColor: resolvedBg,
        color: resolvedFg,
        borderLeft: accentLeft ? `var(--tile-accent-w, 3px) solid ${accentLeft}` : undefined,
      }}
      className={stateClasses}
    >
      <TileMotifArt motif={motif} />
      <div className="relative z-[2] h-full w-full flex flex-col justify-between">
        {faceCount > 0 && liveFaces ? (
          <>
            <div key={faceIndex} className="metro-live-face h-full flex flex-col justify-between">
              {liveFaces[faceIndex % faceCount]}
            </div>
            {faceCount > 1 && (
              <div className="pointer-events-none absolute right-0 bottom-0 flex items-center gap-1">
                {liveFaces.map((_, idx) => (
                  <span
                    key={idx}
                    className={`w-1.5 h-1.5 ${
                      idx === faceIndex % faceCount ? 'bg-current opacity-85' : 'bg-current opacity-25'
                    }`}
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
