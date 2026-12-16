"use client";

import { useEffect, useRef, useState } from "react";
import {
  BellPlus,
  ChevronDown,
  ChevronLeft,
  Copy,
  Eraser,
  FolderOpen,
  Pencil,
  Plus,
  Share2,
  Upload,
} from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { translate, type AppLanguage } from "@/i18n/localization";
import { getWatchlistDisplayName, type WatchlistList } from "@/store/watchlistStore";
import { cn } from "@/utils/cn";
import { WatchlistListMenuRow, WatchlistMenuRow } from "./watchlistRows";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import { matchesOpenListShortcut } from "./watchlistView";

interface TitleMenuProps {
  activeId: string;
  lists: WatchlistList[];
  language: AppLanguage;
  name: string;
  symbolCount: number;
  sectionCount: number;
  readOnly: boolean;
  shared: boolean;
  onSelectList: (listId: string) => void;
  onRemoveList: (listId: string) => void;
  onRename: () => void;
  onAddSection: () => void;
  onClear: () => void;
  onCopy: () => void;
  onCreate: () => void;
}

export function WatchlistTitleMenu(props: TitleMenuProps) {
  const { language, name } = props;
  const copy = WATCHLIST_COPY[language];
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuOpenRef = useRef(false);
  const [showListPicker, setShowListPicker] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!matchesOpenListShortcut(event)) return;
      event.preventDefault();
      setShowListPicker(true);
      if (!menuOpenRef.current) triggerRef.current?.click();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <Dropdown
      width={264}
      panelClassName="rounded-lg"
      trigger={(open) => {
        menuOpenRef.current = open;
        return (
          <button
            ref={triggerRef}
            type="button"
            aria-label={name}
            title={copy.openList}
            aria-expanded={open}
            className={cn(
              "flex h-[34px] max-w-[155px] shrink-0 items-center justify-between gap-1 rounded-sm px-1.5 text-[14px] font-normal text-ink hover:bg-terminal-hover focus-ring",
              open && "bg-terminal-hover",
            )}
          >
            <span className="truncate">{name}</span>
            <ChevronDown
              size={12}
              aria-hidden="true"
              className={cn("shrink-0 text-ink-muted tv-chevron-spring", open && "rotate-180")}
            />
          </button>
        );
      }}
    >
      {(close) => (
        <div className="py-1">
          {showListPicker ? (
            <ListPicker
              {...props}
              close={close}
              back={() => setShowListPicker(false)}
            />
          ) : (
            <ListActions
              {...props}
              close={close}
              openPicker={() => setShowListPicker(true)}
            />
          )}
        </div>
      )}
    </Dropdown>
  );
}

interface ListActionsProps extends TitleMenuProps {
  close: () => void;
  openPicker: () => void;
}

function ListActions({
  language, shared, readOnly, symbolCount, sectionCount, onCopy, onRename,
  onAddSection, onClear, onCreate, close, openPicker,
}: ListActionsProps) {
  const copy = WATCHLIST_COPY[language];
  return (
    <>
      <SharingActions language={language} shared={shared} />
      <WatchlistMenuRow
        icon={<Copy size={15} />}
        label={copy.makeCopy}
        onClick={() => {
          onCopy();
          close();
        }}
      />
      {!readOnly && (
        <>
          <WatchlistMenuRow
            icon={<Pencil size={15} />}
            label={translate(language, "watchlist.menu.rename")}
            onClick={() => {
              close();
              onRename();
            }}
          />
          <WatchlistMenuRow
            icon={<Plus size={15} />}
            label={translate(language, "watchlist.menu.addSection")}
            onClick={() => {
              onAddSection();
              close();
            }}
          >
            <span className="ml-auto text-2xs text-ink-faint">
              {sectionCount + 1}
            </span>
          </WatchlistMenuRow>
          <WatchlistMenuRow
            icon={<Eraser size={15} />}
            label={translate(language, "watchlist.menu.clearList")}
            disabled={symbolCount === 0}
            onClick={() => {
              onClear();
              close();
            }}
          />
        </>
      )}
      <WatchlistMenuRow
        icon={<Plus size={15} />}
        label={translate(language, "watchlist.menu.createNew")}
        onClick={() => {
          close();
          onCreate();
        }}
      />
      <WatchlistMenuRow
        icon={<Upload size={15} />}
        label={copy.uploadList}
        disabled
        onClick={() => undefined}
      />
      <WatchlistMenuRow
        icon={<FolderOpen size={15} />}
        label={copy.openList}
        onClick={openPicker}
      >
        <span className="ml-auto text-2xs text-ink-faint">{copy.openListShortcut}</span>
      </WatchlistMenuRow>
    </>
  );
}

function ListPicker({
  language, lists, activeId, onSelectList, onRemoveList, close, back,
}: TitleMenuProps & { close: () => void; back: () => void }) {
  const copy = WATCHLIST_COPY[language];
  return (
    <>
      <div className="flex h-8 items-center px-1">
        <WatchlistMenuRow
          icon={<ChevronLeft size={15} />}
          label={copy.back}
          onClick={back}
        />
        <span className="ml-auto pr-3 text-2xs text-ink-faint">{copy.openListShortcut}</span>
      </div>
      <div className="max-h-72 overflow-y-auto py-1">
        {lists.map((list) => (
          <WatchlistListMenuRow
            key={list.id}
            active={list.id === activeId}
            canRemove={!list.builtIn && lists.length > 1}
            list={list}
            displayName={getWatchlistDisplayName(list, language)}
            removeLabel={copy.removeList.replace("{name}", getWatchlistDisplayName(list, language))}
            onSelect={() => {
              onSelectList(list.id);
              back();
              close();
            }}
            onRemove={() => onRemoveList(list.id)}
          />
        ))}
      </div>
    </>
  );
}

function SharingActions({ language, shared }: Pick<TitleMenuProps, "language" | "shared">) {
  const copy = WATCHLIST_COPY[language];
  return (
    <>
      <WatchlistMenuRow
        icon={<Share2 size={15} />}
        label={shared ? copy.stopSharing : copy.shareList}
        disabled
        onClick={() => undefined}
      />
      <WatchlistMenuRow
        icon={<BellPlus size={15} />}
        label={copy.alertList}
        disabled
        onClick={() => undefined}
      />
    </>
  );
}
