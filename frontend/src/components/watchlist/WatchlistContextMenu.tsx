'use client';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Bell } from 'lucide-react';
import type { AppLanguage } from '@/i18n/localization';
import { WATCHLIST_COPY } from './watchlistDetailsCopy';
import { useFloatingSurface } from '@/hooks/useFloatingSurface';

export interface WatchlistMenuState {
  ticker: string;
  x: number;
  y: number;
}

interface Props {
  language: AppLanguage;
  state: WatchlistMenuState;
  onClose: () => void;
  onRemove: (ticker: string) => void;
  onCreateAlert: (ticker: string) => void;
  disableAlertCreation?: boolean;
  disableSymbolRemoval?: boolean;
}

/** Right-click context menu for a watchlist row. */
export function WatchlistContextMenu({
  language,
  state,
  onClose,
  onRemove,
  onCreateAlert,
  disableAlertCreation,
  disableSymbolRemoval,
}: Props) {
  const copy = WATCHLIST_COPY[language];
  const { surfaceRef: ref, layout } = useFloatingSurface({
    x: state.x,
    y: state.y,
  });

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, ref]);

  if (typeof document === 'undefined') return null;

  const act = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const items = [
    {
      icon: <Bell size={18} aria-hidden="true" />,
      label: copy.createSymbolAlert.replace("{symbol}", () => state.ticker),
      onClick: act(() => onCreateAlert(state.ticker)),
      disabled: disableAlertCreation,
    },
    {
      icon: <X size={18} aria-hidden="true" />,
      label: copy.removeSymbol,
      onClick: act(() => onRemove(state.ticker)),
      disabled: disableSymbolRemoval,
    },
  ];

  return createPortal(
    <div
      ref={ref}
      className="context-menu-pop fixed z-120 min-w-[200px] rounded-md bg-terminal-panel py-1.5 shadow-md"
      style={{
        left: layout.x,
        top: layout.y,
        maxWidth: layout.maxWidth || undefined,
        maxHeight: layout.maxHeight || undefined,
      }}
      role="menu"
    >
      <div className="px-3 py-1 text-2xs font-semibold text-ink-faint">{state.ticker}</div>
      <div className="my-1 h-px bg-terminal-border" />
      {items.map((it, i) => (
        <button
          key={i}
          role="menuitem"
          disabled={it.disabled}
          onClick={it.onClick}
          className="flex h-8 w-full items-center gap-2.5 pl-3 pr-5 text-left text-sm font-normal leading-5 text-ink enabled:hover:bg-terminal-hover focus-visible:bg-terminal-hover disabled:cursor-default disabled:text-ink-faint"
        >
          {it.icon}
          {it.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}
