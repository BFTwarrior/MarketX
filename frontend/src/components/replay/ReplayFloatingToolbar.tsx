"use client";

import {
  Gauge,
  LoaderCircle,
  Pause,
  Play,
  StepBack,
  StepForward,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { themeAtom } from "@/store/uiStore";
import { ChartPopupSurface } from "@/components/chart/ChartPopupSurface";
import { Dropdown } from "@/components/ui/Dropdown";
import { useReplayClientProjection } from "@/store/replayClientStore";
import {
  exitReplaySession,
  runReplayCommand,
  setActiveReplayPlaying,
  setActiveReplaySpeed,
  stepActiveReplay,
} from "@/services/replay/replaySocket";
import { cn } from "@/utils/cn";
import { isLocalBarReplaySession } from "@/services/replay/localBarReplay";
import { ReplayLiveTrackWarning } from "./ReplayLiveTrackWarning";
import { ReplayTimingMenu } from "./ReplayTimingMenu";
import { ReplayTransportIcon } from "./ReplayTransportIcon";
import type { Candle } from "@/types";
import {
  cancelReplaySelectionAtom,
  REPLAY_SPEEDS,
  replayIntervalChoiceAtom,
  replayIntervalLabel,
  replayIntervalWireValue,
  replaySelectionModeAtom,
  replayToolbarOpenAtom,
  requestReplayWorkspaceAtom,
  replaySpeedDescription,
  replaySpeedLabel,
  type ReplayIntervalChoice,
} from "./replayUiState";

const REPLAY_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif';
const REPLAY_MENU_DARK_PANEL =
  "rounded-[4px] border-[#303030] bg-[#1e1e1e] py-0 text-[#d1d4dc] shadow-[0_4px_14px_rgba(0,0,0,.28)] backdrop-blur-none";
const REPLAY_MENU_LIGHT_PANEL =
  "rounded-[4px] border-[#d1d4dc] bg-white py-0 text-[#0f0f0f] shadow-[0_2px_4px_rgba(0,0,0,.2)] backdrop-blur-none";

function fire(command: Promise<void>): void {
  void command.catch(() => undefined);
}

/**
 * The Replay transport bar, laid out like TradingView's:
 *
 *   [ Select bar ▾ ] [ ⏮ ⏪ ▶ ⏩ ] [ speed ▾ ] [ interval ▾ ]   …   [ ⟩⟩ exit ] [ ✕ ]
 *
 * Everything it needs already existed on the backend (`step_replay` accepts a
 * negative count, `restart` moves to the session start, `set_replay_interval`
 * takes an explicit duration); this file is the presentation layer for it.
 * The visual order deliberately follows TradingView top-to-bottom so muscle
 * memory transfers.
 */
export function ReplayFloatingToolbar({
  candles = [],
}: { candles?: Candle[] } = {}) {
  const projection = useReplayClientProjection();
  const selection = useAtomValue(replaySelectionModeAtom);
  const toolbarOpen = useAtomValue(replayToolbarOpenAtom);
  const setToolbarOpen = useSetAtom(replayToolbarOpenAtom);
  const cancelSelection = useSetAtom(cancelReplaySelectionAtom);
  const snapshot = projection.snapshot;
  const visible = toolbarOpen || Boolean(snapshot) || selection !== "idle" ||
    projection.connection === "connecting" || projection.connection === "recovering" ||
    projection.connection === "error";
  if (!visible) return null;


  const playing = snapshot?.status === "playing";
  const atEnd = snapshot?.status === "completed";
  const replaceable = Boolean(snapshot) && snapshot?.status !== "closed" && snapshot?.status !== "failed";

  return (
    <div data-chart-ui data-replay-toolbar className="replay-transport-row relative z-40 flex h-12 shrink-0 items-center justify-center border-y border-terminal-border bg-terminal px-2 text-ink" style={{ fontFamily: REPLAY_FONT_STACK }}>
      <div data-chart-ui className="pointer-events-auto absolute left-1/2 flex h-[38px] w-[343px] -translate-x-1/2 items-center gap-0 whitespace-nowrap">
        <ReplayTimingMenu compact candles={candles} />
        <span data-replay-transport-divider aria-hidden className="flex h-full w-[17px] shrink-0 items-center justify-center"><span className="h-5 w-px bg-terminal-border" /></span>

        <BarButton label={playing ? "暂停（Shift + ↓）" : "播放（Shift + ↓）"} disabled={!snapshot || atEnd} active={playing} onClick={() => fire(setActiveReplayPlaying(!playing))}>
          <ReplayTransportIcon kind={playing ? "pause" : "play"} />
        </BarButton>
        <BarButton label="下一根K线（Shift + →）" disabled={!snapshot || atEnd} onClick={() => fire(stepActiveReplay(1))}>
          <ReplayTransportIcon kind="next" />
        </BarButton>

        <SpeedMenu current={snapshot?.speed ?? 1} disabled={!replaceable} />
        <IntervalMenu
          current={snapshot?.replayIntervalSeconds ?? 60}
          disabled={!replaceable}
          localBarReplay={isLocalBarReplaySession(snapshot?.id)}
        />

        <span data-replay-transport-divider aria-hidden className="flex h-full w-[17px] shrink-0 items-center justify-center"><span className="h-5 w-px bg-terminal-border" /></span>
        <BarButton label="跳转到实时图表" disabled={!replaceable} onClick={() => fire(exitReplaySession())}>
          <ReplayTransportIcon kind="live" />
        </BarButton>
      </div>
      {(snapshot || projection.connection === "connecting" || projection.connection === "recovering" || projection.error) && (
        <div className="pointer-events-auto absolute left-[calc(50%+184px)] flex h-full items-center gap-2">
          {snapshot && <ReplayLiveTrackWarning />}
          {projection.connection === "connecting" || projection.connection === "recovering" ? (
            <span role="status" aria-label="正在准备回放" className="flex h-6 w-6 items-center justify-center text-[#2962ff]"><LoaderCircle size={15} className="animate-spin" /></span>
          ) : projection.error ? (
            <span role="alert" title={`回放失败：${projection.error}`} className="h-2 w-2 rounded-full bg-[#f23645]" />
          ) : null}
        </div>
      )}
      <button type="button" aria-label="退出回放" title="退出回放" onClick={() => { cancelSelection(); setToolbarOpen(false); fire(exitReplaySession()); }} className="absolute right-4 flex h-[38px] w-[38px] items-center justify-center rounded-[3px] text-ink hover:bg-terminal-hover">
        <X size={20} strokeWidth={1.5} />
      </button>
      {projection.error && <span role="status" className="sr-only">回放失败：{projection.error}</span>}
    </div>
  );
}

/** TradingView lists the speed ladder with its cadence, fastest at the top. */
function SpeedMenu({ current, disabled }: { current: number; disabled?: boolean }) {
  const theme = useAtomValue(themeAtom);
  const light = theme === "light";
  return (
    <Dropdown
      align="left"
      width={196}
      panelClassName={light ? REPLAY_MENU_LIGHT_PANEL : REPLAY_MENU_DARK_PANEL}
      panelStyle={{ fontFamily: REPLAY_FONT_STACK, ...(light ? { boxShadow: "0 2px 4px rgba(0, 0, 0, 0.2)" } : {}) }}
      trigger={(open) => (
        <button
          type="button"
          disabled={disabled}
          title="回放速度"
          className={cn(
            "flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[3px] text-[14px] font-normal tabular text-ink transition-colors",
            open ? "bg-terminal-hover" : "hover:bg-terminal-hover",
            disabled && "pointer-events-none opacity-55",
          )}
        >
          {replaySpeedLabel(current)}
        </button>
      )}
    >
      {(close) => (
        <div className="py-0">
          {REPLAY_SPEEDS.map((speed) => (
            <button
              key={speed}
              type="button"
              onClick={() => {
                fire(setActiveReplaySpeed(speed));
                close();
              }}
              className={cn(
                "flex h-[32px] w-full items-center justify-between px-3 text-left text-[14px] transition-colors",
                light
                  ? speed === current
                    ? "bg-[#2e2e2e] font-semibold text-white"
                    : "text-[#0f0f0f] hover:bg-[#2e2e2e] hover:text-white"
                  : speed === current
                    ? "bg-[#e6e6e6] font-semibold text-[#131722]"
                    : "text-[#d1d4dc] hover:bg-[#333333]",
              )}
            >
              <span className="tabular">{replaySpeedLabel(speed)}</span>
              <span className={cn("text-[12px]", light && speed === current ? "text-white" : "text-[#a6a6a6]")}>{replaySpeedDescription(speed)}</span>
            </button>
          ))}
        </div>
      )}
    </Dropdown>
  );
}

/** TradingView's "update interval": 1 tick / 1 sec / 1 min, plus follow-chart (auto). */
function IntervalMenu({
  current,
  disabled,
  localBarReplay = false,
}: { current: number; disabled?: boolean; localBarReplay?: boolean }) {
  const theme = useAtomValue(themeAtom);
  const light = theme === "light";
  const choice = useAtomValue(replayIntervalChoiceAtom);
  const setChoice = useSetAtom(replayIntervalChoiceAtom);
  // Show an actual interval, the way TradingView does ("1 min" rather than "Auto").
  // When following the chart we surface the interval the backend derived.
  const shown = choice === "auto" ? intervalText(current) : replayIntervalLabel(choice);
  const effectiveChoice = choice === "auto"
    ? current === 60 ? "1m" : current === 1 ? "1s" : null
    : choice;

  const apply = (next: ReplayIntervalChoice) => {
    setChoice(next);
    fire(runReplayCommand("set_replay_interval", { replayInterval: replayIntervalWireValue(next) }));
  };

  return (
    <Dropdown
      align="left"
      width={196}
      panelClassName={light ? REPLAY_MENU_LIGHT_PANEL : REPLAY_MENU_DARK_PANEL}
      panelStyle={{ fontFamily: REPLAY_FONT_STACK, ...(light ? { boxShadow: "0 2px 4px rgba(0, 0, 0, 0.2)" } : {}) }}
      trigger={(open) => (
        <button
          type="button"
          disabled={disabled || localBarReplay}
          title={localBarReplay
            ? "本地 OHLC 回放按图表 K 线周期推进，不支持逐笔或秒级间隔"
            : "更新周期"}
          className={cn(
            "flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[3px] text-[14px] font-normal text-ink transition-colors",
            open ? "bg-terminal-hover" : "hover:bg-terminal-hover",
            disabled && "pointer-events-none opacity-55",
          )}
        >
          <span className="tabular">{shown}</span>
        </button>
      )}
    >
      {(close) => (
        <div className="py-0">
          <div className={cn("flex h-[32px] items-center px-3 text-[12px] font-medium", light ? "text-[#6a6a6a]" : "text-[#a6a6a6]")}>
            更新周期
          </div>
          {(["tick", "1s", "1m"] as ReplayIntervalChoice[]).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                apply(option);
                close();
              }}
              className={cn(
                "flex h-[32px] w-full items-center justify-between px-3 text-left text-[14px] transition-colors",
                light
                  ? effectiveChoice === option
                    ? "bg-[#2e2e2e] font-semibold text-white"
                    : "text-[#0f0f0f] hover:bg-[#2e2e2e] hover:text-white"
                  : choice === option
                    ? "bg-[#e6e6e6] font-semibold text-[#131722]"
                    : "text-[#d1d4dc] hover:bg-[#333333]",
              )}
            >
              <span>{replayIntervalLabel(option)}</span>
              {choice === option && <span className="text-xs">✓</span>}
            </button>
          ))}
          <div className={cn("my-1 h-px", light ? "bg-[#e0e0e0]" : "bg-[#3a3a3a]")} />
          <button
            type="button"
            onClick={() => {
              apply("auto");
              close();
            }}
            className={cn(
              "flex h-[44px] w-full items-center justify-between px-3 text-left text-[14px] transition-colors",
              light
                ? "text-[#0f0f0f] hover:bg-[#2e2e2e] hover:text-white"
                : choice === "auto"
                  ? "bg-[#e6e6e6] font-semibold text-[#131722]"
                  : "text-[#d1d4dc] hover:bg-[#333333]",
            )}
          >
            <span>自动选择周期</span>
            <span aria-hidden className={cn("relative h-[18px] w-[32px] rounded-full transition-colors", choice === "auto" ? light ? "bg-[#2e2e2e]" : "bg-[#2962ff]" : "bg-[#5d606b]")}>
              <span className={cn("absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white transition-transform", choice === "auto" ? "translate-x-[16px]" : "translate-x-[2px]")} />
            </span>
          </button>
        </div>
      )}
    </Dropdown>
  );
}

/** "60" -> "1 min", "3600" -> "1 hour", "5" -> "5 sec". Matches TradingView wording. */
function intervalText(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "Auto";
  if (seconds < 60) return `${seconds}秒`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}分`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}小时`;
  return `${Math.round(seconds / 86400)}天`;
}

function BarButton({
  label,
  active,
  danger,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active || undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[3px] text-[14px] text-ink transition-colors",
        "hover:bg-terminal-hover disabled:pointer-events-none disabled:opacity-40",
        active && "bg-terminal-hover text-ink",
        danger && "hover:text-[#f23645]",
      )}
    >
      {children}
    </button>
  );
}

