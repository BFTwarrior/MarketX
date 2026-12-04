'use client';
/**
 * ConnectionBadge (Phase 1, Step 14).
 *
 * Realtime feed status chip for the TopToolbar. Reads the aggregated
 * `marketDataStore.connectionStatus` via `useConnectionMeta()` and renders a
 * 🟢/🟡/🔴 dot + label using `CONNECTION_STATUS_META` (label / colour). The dot
 * pulses while connecting/reconnecting so a transient state reads as "in motion"
 * rather than stuck. Pure read — no sockets, no side effects.
 */
import { useConnectionMeta } from '@/hooks/useConnectionStatus';
import { cn } from '@/utils/cn';
import { useI18n } from '@/hooks/useI18n';
import { connectionBadgeLabel } from './connectionBadgeModel';

export function ConnectionBadge() {
  const { status, label, color } = useConnectionMeta();
  const { language } = useI18n();
  const displayedLabel = connectionBadgeLabel(status, label, language);
  const pulsing = status === 'connecting' || status === 'reconnecting';

  return (
    <div
      data-no-translate
      className="flex h-[38px] shrink-0 items-center gap-1.5 px-1.5 text-2xs text-ink-muted"
      title={`${language.startsWith('zh') ? '市场数据' : 'Market data'}: ${displayedLabel}`}
      aria-label={`${language.startsWith('zh') ? '市场数据' : 'Market data'} ${displayedLabel}`}
    >
      <span
        className={cn('h-[7px] w-[7px] shrink-0 rounded-full ring-2 ring-terminal-bg', pulsing && 'animate-pulse')}
        style={{ backgroundColor: color }}
      />
      <span key={`${status}-${language}`} className="hidden whitespace-nowrap font-normal min-[1720px]:inline">{displayedLabel}</span>
    </div>
  );
}
