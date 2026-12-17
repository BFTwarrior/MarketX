"use client";

import { ChevronDown } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { useI18n } from "@/hooks/useI18n";
import type { BackendLayout } from "@/services/api/resources/layoutsApi";
import { savedLayoutShortcutInitial, selectFavoriteLayouts } from "./savedLayoutFavorites";
import { ChartDataExportDialog } from "./ChartDataExportDialog";
import { SavedLayoutListDialog } from "./SavedLayoutListDialog";
import { formatSavedLayoutMetadata } from "./savedLayoutList";
import { ToolbarButton } from "./ToolbarButton";
import { useSavedLayoutActions, type LayoutActionProps } from "./useSavedLayoutActions";
import { LayoutRenameDialog } from "./LayoutRenameDialog";
import { LayoutItem, LayoutSwitch, Rule, SavedLayoutIcon } from "./SavedLayoutMenuItems";

const MAX_RECENT_LAYOUTS = 3;

type LayoutControls = ReturnType<typeof useSavedLayoutActions>;

export function SavedLayoutToolbarMenu(props: LayoutActionProps) {
  const controls = useSavedLayoutActions(props);
  const {
    t,
    title,
    active,
    favorites,
    rows,
    save,
    toggleFavorite,
    open,
    setPanel,
    panel,
    sort,
    setSort,
    renameTarget,
    setRenameTarget,
    rename,
    dialog,
  } = controls;
  return (
    <div className="flex shrink-0 items-center" data-saved-layout-toolbar>
      <ToolbarButton
        size="chip"
        className="max-w-32 px-2 text-sm"
        data-toolbar-control="save-layout"
        onClick={() => void save()}
        title={t("savedLayout.save")}
        aria-label={`${t("savedLayout.save")}: ${title}`}
      >
        <span className="truncate">
          {active?.state.layoutNameEmoji && `${active.state.layoutNameEmoji} `}
          {title}
        </span>
      </ToolbarButton>
      <Dropdown
        width={170}
        panelStyle={{ transform: "translateY(2px)" }}
        panelClassName="tv-toolbar-menu !rounded-md"
        trigger={(expanded) => (
          <ToolbarButton
            size="plain"
            className="w-6"
            active={expanded}
            data-toolbar-control="saved-layout-menu"
            aria-label={t("savedLayout.menu")}
            aria-haspopup="menu"
            aria-expanded={expanded}
          >
            <ChevronDown size={12} className={expanded ? "rotate-180" : undefined} aria-hidden="true" />
          </ToolbarButton>
        )}
      >
        {(close) => <LayoutMenuContent controls={controls} close={close} />}
      </Dropdown>
      <FavoriteLayoutQuickLinks rows={rows} favorites={favorites} activeId={active?.id} open={open} />
      {panel === "export" && <ChartDataExportDialog onClose={() => setPanel(null)} />}
      {panel === "open" && (
        <SavedLayoutListDialog
          rows={rows}
          activeId={active?.id}
          favorites={favorites}
          sort={sort}
          onSort={setSort}
          onFavorite={toggleFavorite}
          onClose={() => setPanel(null)}
          onOpen={(row) => {
            setPanel(null);
            open(row);
          }}
        />
      )}
      {renameTarget && (
        <LayoutRenameDialog
          key={renameTarget.id}
          layout={renameTarget}
          onCancel={() => setRenameTarget(null)}
          onRename={(name, emoji) => rename(renameTarget, name, emoji)}
        />
      )}
      {dialog}
    </div>
  );
}

function LayoutMenuContent({ controls, close }: { controls: LayoutControls; close: () => void }) {
  const {
    t,
    active,
    favorites,
    rows,
    save,
    edit,
    cloud,
    autosave,
    setAutosave,
    toggleFavorite,
    open,
    setPanel,
    setRenameTarget,
  } = controls;
  return (
    <div role="menu" aria-label={t("savedLayout.menu")} data-saved-layout-menu>
      <LayoutItem
        onClick={() => {
          close();
          void save();
        }}
      >
        <span className="flex-1">{t("savedLayout.save")}</span>
        <span className="saved-layout-hotkey">Ctrl + S</span>
      </LayoutItem>
      <LayoutSwitch
        label={t("savedLayout.autosave")}
        enabled={!cloud && autosave}
        disabled={cloud}
        onClick={() => setAutosave(!autosave)}
      />
      <LayoutSwitch label={t("savedLayout.share")} enabled={false} disabled />
      <LayoutItem
        onClick={() => {
          close();
          void edit("copy");
        }}
        icon={<SavedLayoutIcon kind="copy" />}
      >
        {t("savedLayout.copy")}
      </LayoutItem>
      <LayoutItem
        disabled={!active}
        onClick={() => {
          close();
          if (active) setRenameTarget(active);
        }}
        icon={<SavedLayoutIcon kind="rename" />}
      >
        {t("savedLayout.rename")}
      </LayoutItem>
      <LayoutItem
        onClick={() => {
          close();
          setPanel("export");
        }}
        icon={<SavedLayoutIcon kind="download" />}
      >
        {t("savedLayout.export")}
      </LayoutItem>
      <Rule />
      <LayoutItem
        onClick={() => {
          close();
          void edit("new");
        }}
        icon={<SavedLayoutIcon kind="new" />}
      >
        {t("savedLayout.new")}
      </LayoutItem>
      <Rule />
      <RecentLayouts
        rows={rows}
        activeId={active?.id}
        cloud={cloud}
        favorites={favorites}
        onFavorite={toggleFavorite}
        onOpen={(row) => {
          close();
          open(row);
        }}
      />
      <Rule />
      <LayoutItem
        onClick={() => {
          close();
          setPanel("open");
        }}
        icon={<SavedLayoutIcon kind="open" />}
      >
        <span className="flex-1">{t("savedLayout.open")}</span>
        <span className="saved-layout-hotkey">Dot</span>
      </LayoutItem>
    </div>
  );
}

function FavoriteLayoutQuickLinks({
  rows,
  favorites,
  activeId,
  open,
}: {
  rows: readonly BackendLayout[];
  favorites: readonly string[];
  activeId?: string;
  open: (layout: BackendLayout) => void;
}) {
  // Keep the shortcut slot fixed while the active saved layout fills its measured ring.
  return (
    <>
      {selectFavoriteLayouts(rows, favorites).map((row) => (
        <button
          key={row.id}
          type="button"
          className="flex h-[38px] w-7 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
          data-saved-layout-favorite-link
          data-active={row.id === activeId || undefined}
          title={row.name}
          aria-label={row.name}
          aria-current={row.id === activeId ? "page" : undefined}
          onClick={() => open(row)}
        >
          <span
            aria-hidden="true"
            className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border border-[#222] text-[10px] font-medium leading-none ${
              row.id === activeId ? "bg-[#222] text-white" : "bg-transparent text-[#222]"
            }`}
          >
            {savedLayoutShortcutInitial(row.name)}
          </span>
        </button>
      ))}
    </>
  );
}

function RecentLayouts({
  rows,
  activeId,
  cloud,
  favorites,
  onFavorite,
  onOpen,
}: {
  rows: readonly BackendLayout[];
  activeId?: string;
  cloud: boolean;
  favorites: readonly string[];
  onFavorite: (id: string) => void;
  onOpen: (row: BackendLayout) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <div
        className="saved-layout-recent-heading"
        title={t(cloud ? "savedLayout.cloud" : "savedLayout.local")}
      >
        {t("savedLayout.recent")}
      </div>
      {rows.length === 0 && (
        <div className="px-3 py-1 text-xs text-ink-muted">{t("savedLayout.empty")}</div>
      )}
      {rows.slice(0, MAX_RECENT_LAYOUTS).map((row) => (
        <div key={row.id} data-layout-active={row.id === activeId} className="saved-layout-recent-row">
          <button
            type="button"
            role="menuitemradio"
            aria-checked={row.id === activeId}
            className="saved-layout-recent-label"
            onClick={() => onOpen(row)}
          >
            <span className="block truncate text-sm leading-[18px]">
              {row.state.layoutNameEmoji && `${row.state.layoutNameEmoji} `}
              {row.name}
            </span>
            <span className="mt-0.5 block truncate text-xs leading-4">
              {formatSavedLayoutMetadata(row)}
            </span>
          </button>
          <button
            type="button"
            aria-pressed={favorites.includes(row.id)}
            aria-label={t("savedLayout.favorite")}
            className="saved-layout-favorite"
            onClick={() => onFavorite(row.id)}
          >
            <SavedLayoutIcon kind="star" filled={favorites.includes(row.id)} />
          </button>
        </div>
      ))}
    </>
  );
}
