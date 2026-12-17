"use client";

import { useEffect, useRef, useState } from "react";
import { Dropdown } from "@/components/ui/Dropdown";
import { translate, type AppLanguage } from "@/i18n/localization";
import { getWatchlistDisplayName, type WatchlistList } from "@/store/watchlistStore";
import { cn } from "@/utils/cn";
import { WatchlistListMenuRow, WatchlistMenuRow } from "./watchlistRows";
import {
  AddSectionIcon,
  AlertListIcon,
  BackIcon,
  ClearListIcon,
  CopyListIcon,
  CreateListIcon,
  OpenListIcon,
  RenameListIcon,
  UploadListIcon,
} from "./watchlistMenuIcons";
import { WATCHLIST_COPY } from "./watchlistDetailsCopy";
import { matchesOpenListShortcut } from "./watchlistView";

interface TitleMenuProps {
  activeId: string;
  lists: WatchlistList[];
  language: AppLanguage;
  name: string;
  symbolCount: number;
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
      width={210}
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
            data-watchlist-title-trigger
            className={cn(
              "flex h-[34px] max-w-[155px] shrink-0 items-center justify-between gap-1 rounded-sm py-0 pl-2 pr-px text-[14px] font-semibold text-ink hover:bg-terminal-hover focus-ring",
              open && "bg-terminal-hover",
            )}
          >
            <span className="truncate">{name}</span>
            {/* Same caret as the top-toolbar dropdowns: 8x4 TradingView glyph
                with the inertial spring spin. The rotation follows the
                trigger's aria-expanded state. */}
            <span className="top-toolbar-caret-hover flex h-[34px] w-[24px] shrink-0 items-center justify-center">
              <svg
                width="8"
                height="4"
                viewBox="0 0 16 8"
                fill="currentColor"
                aria-hidden="true"
                className="shrink-0 top-toolbar-caret-icon text-ink-muted"
              >
                <path d="M0 1.475l7.396 6.04.596.485.593-.49L16 1.39 14.807 0 7.393 6.122 8.58 6.12 1.186.08z" />
              </svg>
            </span>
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
  language, shared, readOnly, symbolCount, onCopy, onRename,
  onAddSection, onClear, onCreate, close, openPicker,
}: ListActionsProps) {
  const copy = WATCHLIST_COPY[language];
  return (
    <>
      <SharingActions language={language} shared={shared} />
      <WatchlistMenuRow
        icon={<CopyListIcon />}
        label={copy.makeCopy}
        onClick={() => {
          onCopy();
          close();
        }}
      />
      <WatchlistMenuRow
        icon={<RenameListIcon />}
        label={translate(language, "watchlist.menu.rename")}
        disabled={readOnly}
        onClick={() => {
          close();
          onRename();
        }}
      />
      <WatchlistMenuRow
        icon={<AddSectionIcon />}
        label={translate(language, "watchlist.menu.addSection")}
        disabled={readOnly}
        onClick={() => {
          onAddSection();
          close();
        }}
      />
      <WatchlistMenuRow
        icon={<ClearListIcon />}
        label={translate(language, "watchlist.menu.clearList")}
        disabled={readOnly || symbolCount === 0}
        onClick={() => {
          onClear();
          close();
        }}
      />
      <WatchlistMenuRow
        icon={<CreateListIcon />}
        label={translate(language, "watchlist.menu.createNew")}
        onClick={() => {
          close();
          onCreate();
        }}
      />
      <WatchlistMenuRow
        icon={<UploadListIcon />}
        label={copy.uploadList}
        disabled
        onClick={() => undefined}
      />
      <WatchlistMenuRow
        icon={<OpenListIcon />}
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
          icon={<BackIcon />}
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
        icon={null}
        label={shared ? copy.stopSharing : copy.shareList}
        disabled
        onClick={() => undefined}
      >
        <span
          aria-hidden="true"
          className="ml-auto flex h-[20px] w-[38px] items-center rounded-full bg-[#a3a6af] px-[3px] dark:bg-[#707070]"
        >
          <span className="h-[14px] w-[14px] rounded-full bg-white" />
        </span>
      </WatchlistMenuRow>
      <WatchlistMenuRow
        icon={<AlertListIcon />}
        label={copy.alertList}
        disabled
        onClick={() => undefined}
      />
    </>
  );
}
