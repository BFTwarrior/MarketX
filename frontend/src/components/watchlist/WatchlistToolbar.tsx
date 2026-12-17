"use client";
import { Smile } from "lucide-react";
import { getWatchlistDisplayName, isSymbolEditingLocked } from "@/store/watchlistStore";
import { translate } from "@/i18n/localization";
import { cn } from "@/utils/cn";
import { AddSymbol, HeaderCell } from "./watchlistRows";
import { WatchlistTitleMenu } from "./WatchlistTitleMenu";
import { WatchlistSettingsMenu } from "./WatchlistSettingsMenu";
import { getNextWatchlistHeaderSort } from "./watchlistView";
import { type WatchlistView } from "./useWatchlistView";

export function WatchlistToolbar({ view, advancedOpen, onToggleAdvanced }: {
  view: WatchlistView;
  advancedOpen: boolean;
  onToggleAdvanced: () => void;
}) {
  const { language, copy, activeList, activeListId, lists, symbols, activeSymbol, sections } = view.list;
  const { renaming, startRename, openCreateWatchlistDialog } = view.editing;
  const { selectWatchlist } = view.viewport;
  const { removeWatchlist, addSection, clearWatchlist, copyWatchlist, add } = view.actions;
  const { tableView, groupBy, columns, symbolDisplay, setTableView,
    setGroupBy, toggleColumn, toggleDisplay } = view.display;
  return (
    <div className="flex h-12 shrink-0 items-center justify-between px-2">
      {renaming ? (
        <ListNameInput editing={view.editing} />
      ) : (
        <WatchlistTitleMenu
          activeId={activeListId}
          lists={lists}
          language={language}
          name={getWatchlistDisplayName(activeList, language)}
          symbolCount={symbols.length}
          readOnly={Boolean(activeList.builtIn)}
          shared={activeList.shared}
          onSelectList={selectWatchlist}
          onRemoveList={removeWatchlist}
          onRename={startRename}
          onAddSection={() => {
            const activeIndex = symbols.indexOf(activeSymbol);
            addSection({
              title: `SECTION ${sections.length + 1}`,
              index: activeIndex >= 0 ? activeIndex : symbols.length,
            });
          }}
          onClear={clearWatchlist}
          onCopy={copyWatchlist}
          onCreate={openCreateWatchlistDialog}
        />
      )}

      <div className="flex items-center gap-0">
        <AddSymbol
          language={language}
          onAdd={add}
          existing={symbols}
          readOnly={isSymbolEditingLocked(activeList)}
        />
        <button
          type="button"
          aria-label={copy.advancedView}
          aria-expanded={advancedOpen}
          title={copy.advancedView}
          onClick={onToggleAdvanced}
          className="flex h-[38px] w-[38px] shrink-0 items-center justify-center text-ink hover:bg-terminal-hover focus-ring"
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path
              fill="currentColor"
              d="M7 18.5A2.5 2.5 0 0 0 9.5 21H12v1H9.5A3.5 3.5 0 0 1 6 18.5V16h1zm15 0a3.5 3.5 0 0 1-3.5 3.5H16v-1h2.5a2.5 2.5 0 0 0 2.5-2.5V16h1zM12 7H9.5A2.5 2.5 0 0 0 7 9.5V12H6V9.5A3.5 3.5 0 0 1 9.5 6H12zm6.5-1A3.5 3.5 0 0 1 22 9.5V12h-1V9.5A2.5 2.5 0 0 0 18.5 7H16V6z"
            />
          </svg>
        </button>
        <WatchlistSettingsMenu
          language={language}
          tableView={tableView}
          groupBy={groupBy}
          columns={columns}
          display={symbolDisplay}
          onTableViewChange={setTableView}
          onGroupByChange={setGroupBy}
          onColumnToggle={toggleColumn}
          onDisplayToggle={toggleDisplay}
        />
      </div>
    </div>
  );
}

export function WatchlistHeader({ view }: { view: WatchlistView }) {
  const { language, sortKey, sortDir } = view.list;
  const { tableView, visibleColumns, gridTemplate, headerColumns } = view.display;
  const { dragState } = view.drag;
  const { setSort } = view.actions;
  return (
    <>
      {tableView && (
        <div
          className={cn(
            "grid h-[30px] shrink-0 items-center gap-x-1 border-b border-terminal-border bg-transparent px-2",
            dragState?.active && "bg-terminal-panel/95",
          )}
          style={{ gridTemplateColumns: gridTemplate }}
          data-watchlist-drop="unsectioned"
        >
          <HeaderCell
            label={translate(language, "watchlist.col.symbol")}
            k="symbol"
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={(key) => setSort(getNextWatchlistHeaderSort(key, sortKey, sortDir))}
          />
          {visibleColumns.map((column) => {
            const header = headerColumns[column];
            return (
              <HeaderCell
                key={column}
                label={header.label}
                k={header.sortKey}
                sortKey={sortKey}
                sortDir={sortDir}
                onSort={(key) => setSort(getNextWatchlistHeaderSort(key, sortKey, sortDir))}
                right
              />
            );
          })}
        </div>
      )}
    </>
  );
}

function ListNameInput({ editing }: Pick<WatchlistView, "editing">) {
  const { renameInputRef, renameDraft, setRenameDraft, skipRenameBlurRef,
    commitRename, cancelRename } = editing;
  return (
    <div className="mr-2 flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-terminal-border-strong bg-toolbar-hover px-2">
      <Smile size={15} className="shrink-0 text-ink-muted" />
      <input
        ref={renameInputRef}
        value={renameDraft}
        onChange={(e) => setRenameDraft(e.target.value)}
        onBlur={() => {
          if (skipRenameBlurRef.current) {
            skipRenameBlurRef.current = false;
            return;
          }
          commitRename();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") commitRename();
          if (e.key === "Escape") cancelRename();
        }}
        className="min-w-0 flex-1 bg-transparent text-[14px] font-semibold text-ink outline-hidden selection:bg-brand selection:text-white"
        aria-label="Rename watchlist"
      />
    </div>
  );
}
