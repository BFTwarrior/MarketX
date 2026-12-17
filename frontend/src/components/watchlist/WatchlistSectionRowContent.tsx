import type { RefObject } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import { cn } from "@/utils/cn";
import type { WatchlistSection } from "@/store/watchlistStore";
import type { SectionDropEdge } from "./watchlistModel";

export interface SectionRowProps {
  section: WatchlistSection;
  collapsed: boolean;
  editing: boolean;
  draft: string;
  dragging: boolean;
  dropPlacement: SectionDropEdge | "inside" | null;
  unavailable?: boolean;
  onToggle: () => void;
  onDraftChange: (value: string) => void;
  onStartRename: () => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  shouldSkipBlur: () => boolean;
  onRemove: () => void;
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  consumeSuppressedClick: () => boolean;
}

interface SectionRowContentProps extends SectionRowProps {
  copy: Record<string, string>;
  inputRef: RefObject<HTMLInputElement | null>;
}

export function WatchlistSectionRowContent(props: SectionRowContentProps) {
  const {
    section,
    collapsed,
    editing,
    draft,
    dragging,
    dropPlacement,
    unavailable,
    onToggle,
    onDraftChange,
    onStartRename,
    onCommitRename,
    onCancelRename,
    shouldSkipBlur,
    onRemove,
    onPointerDown,
    consumeSuppressedClick,
    copy,
    inputRef,
  } = props;
  return (
    <div
      onPointerDown={onPointerDown}
      className={cn(
        "group relative flex h-[30px] w-full cursor-grab select-none items-center gap-1.5 px-4 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-muted transition-colors duration-100 hover:bg-terminal-hover active:cursor-grabbing",
        dropPlacement && "bg-toolbar-active",
        dragging && "opacity-45",
      )}
      data-watchlist-section-id={section.id}
    >
      <span
        className={cn(
          "pointer-events-none absolute left-3 right-3 z-20 h-[2px] rounded-full bg-brand shadow-accent transition-opacity duration-75",
          dropPlacement === "before" && "top-0 -translate-y-1/2 opacity-100",
          (dropPlacement === "after" || dropPlacement === "inside") &&
            "-bottom-px opacity-100",
          !dropPlacement && "-bottom-px opacity-0",
        )}
      />
      <button
        type="button"
        onClick={() => onSectionToggle(consumeSuppressedClick, onToggle)}
        data-watchlist-no-drag
        className="flex h-full shrink-0 items-center justify-center"
        aria-label={collapsed ? copy.expandSection : copy.collapseSection}
      >
        <ChevronDown
          size={13}
          className={cn(
            "shrink-0 text-ink-muted tv-chevron-spring",
            collapsed && "-rotate-90",
          )}
        />
      </button>
      {editing ? (
        <input
          ref={inputRef}
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          data-watchlist-no-drag
          onBlur={() => {
            if (!shouldSkipBlur()) onCommitRename();
          }}
          onKeyDown={(event) => handleRenameKey(event.key, onCommitRename, onCancelRename)}
          className="h-6 min-w-0 flex-1 rounded-md border border-brand bg-terminal-panel px-1.5 text-xs font-semibold uppercase tracking-wide text-ink outline-hidden selection:bg-brand"
          aria-label={copy.renameSection.replace("{name}", () => section.title)}
        />
      ) : (
        <button
          type="button"
          onClick={() => onSectionToggle(consumeSuppressedClick, onToggle)}
          onDoubleClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onStartRename();
          }}
          className="min-w-0 flex-1 truncate text-left uppercase"
          title={copy.renameHint}
        >
          <span className="truncate">{section.title}</span>
        </button>
      )}
      {unavailable && (
        <span
          className="shrink-0 truncate text-[11px] font-normal normal-case tracking-normal text-ink-faint"
          title={copy.exchangeUnavailable}
        >
          {copy.exchangeUnavailable}
        </span>
      )}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
        data-watchlist-no-drag
        className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-faint opacity-0 transition-opacity hover:bg-bear/10 hover:text-bear focus-visible:opacity-100 group-hover:opacity-100"
        aria-label={copy.deleteNamedSection.replace("{name}", () => section.title)}
        title={copy.deleteSection}
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
}

function onSectionToggle(consumeClick: () => boolean, onToggle: () => void) {
  if (!consumeClick()) onToggle();
}

function handleRenameKey(
  key: string,
  onCommit: () => void,
  onCancel: () => void,
) {
  if (key === "Enter") onCommit();
  if (key === "Escape") onCancel();
}
