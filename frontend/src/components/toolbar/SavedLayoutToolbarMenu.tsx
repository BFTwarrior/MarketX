"use client";

import { ChevronDown, Smile, X } from "lucide-react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDialogLifecycle, usePlatformDialog } from "@/components/ui/PlatformDialog";
import promptStyles from "@/components/ui/LayoutNamePrompt.module.css";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import { useI18n } from "@/hooks/useI18n";
import { backendSessionAtom } from "@/store/authStore";
import { activeLayoutIdAtom, createCurrentLayoutAtom, layoutsAtom, loadLayoutAtom, overwriteActiveLayoutAtom, renameCloudLayoutAtom } from "@/store/layoutStore";
import { activeLocalLayoutAtom, localLayoutDirtyAtom, localLayoutsAtom, openLocalLayoutAtom, renameLocalLayoutAtom, saveLocalLayoutAtom } from "@/store/localLayoutStore";
import { pushToastAtom } from "@/store/toastStore";
import type { BackendLayout } from "@/services/api/resources/layoutsApi";
import { atomWithStorage } from "jotai/utils";
import { savedLayoutFavoritesAtom, savedLayoutShortcutInitial, selectFavoriteLayouts, toggleSavedLayoutFavorite } from "./savedLayoutFavorites";
import { ChartDataExportDialog } from "./ChartDataExportDialog";
import { SavedLayoutListDialog } from "./SavedLayoutListDialog";
import { formatSavedLayoutMetadata, type LayoutSortMode } from "./savedLayoutList";
import { ToolbarButton } from "./ToolbarButton";
import { EmojiPickerPopover } from "./EmojiPickerPopover";
import { normalizeEmojiRecents, pushEmojiRecent, type EmojiPickerSelection } from "@/types/emojiCatalog";
import type { LayoutMenuActionRunner } from "./TopToolbarLayoutMenu";

const MAX_RECENT_LAYOUTS = 3;
const autosaveAtom = atomWithStorage("marketlens.saved-layout-autosave", false);
const sortAtom = atomWithStorage<LayoutSortMode>("marketlens.saved-layout-list-sort", "modifiedDesc");
const layoutEmojiRecentsAtom = atomWithStorage<EmojiPickerSelection[]>("marketlens.layout-name-emoji-recents", []);

export function SavedLayoutToolbarMenu({ saveCloudAs, runCloudAction }: {
  saveCloudAs: () => void;
  runCloudAction: LayoutMenuActionRunner;
}) {
  const { t } = useI18n();
  const cloud = Boolean(useAtomValue(backendSessionAtom));
  const cloudLayouts = useAtomValue(layoutsAtom);
  const cloudId = useAtomValue(activeLayoutIdAtom);
  const localLayouts = useAtomValue(localLayoutsAtom);
  const localActive = useAtomValue(activeLocalLayoutAtom);
  const saveLocal = useSetAtom(saveLocalLayoutAtom);
  const openLocal = useSetAtom(openLocalLayoutAtom);
  const openCloud = useSetAtom(loadLayoutAtom);
  const overwriteCloud = useSetAtom(overwriteActiveLayoutAtom);
  const toast = useSetAtom(pushToastAtom);
  const { requestPrompt, dialog } = usePlatformDialog();
  const prompting = useRef(false);
  const [autosave, setAutosave] = useAtom(autosaveAtom);
  const [favorites, setFavorites] = useAtom(savedLayoutFavoritesAtom);
  const localDirty = useAtomValue(localLayoutDirtyAtom);
  const renameLocal = useSetAtom(renameLocalLayoutAtom);
  const renameCloud = useSetAtom(renameCloudLayoutAtom);
  const createCloud = useSetAtom(createCurrentLayoutAtom);
  const [panel, setPanel] = useState<"open" | "export" | null>(null);
  const [sort, setSort] = useAtom(sortAtom);
  const [renameTarget, setRenameTarget] = useState<BackendLayout | null>(null);
  const toggleFavorite = (id: string) => setFavorites((ids) => toggleSavedLayoutFavorite(ids, id));
  const rows = cloud ? cloudLayouts : localLayouts;
  const active = cloud ? cloudLayouts.find((row) => row.id === cloudId) : localActive;
  const title = active?.name ?? t("savedLayout.untitled");
  const save = useCallback(async (asNew = false) => {
    if (cloud) {
      if (!active || asNew) saveCloudAs();
      else await runCloudAction(overwriteCloud, `${t("savedLayout.saved")}：${active.name}`);
      return;
    }
    if (prompting.current) return;
    const existing = asNew ? undefined : active;
    try {
      prompting.current = true;
      const name = existing?.name ?? (await requestPrompt({
        title: t("savedLayout.save"),
        label: t("savedLayout.name"),
        appearance: "layout-name",
        closeLabel: t("common.close"),
        defaultValue: title,
        confirmLabel: t("savedLayout.save"),
        cancelLabel: t("common.cancel"),
      }))?.trim();
      if (!name) return;
      saveLocal({ id: existing?.id, name });
      toast({ variant: "success", title: t("savedLayout.saved"), message: name });
    } catch {
      toast({ variant: "error", title: t("savedLayout.saveFailed") });
    } finally {
      prompting.current = false;
    }
  }, [active, cloud, overwriteCloud, requestPrompt, runCloudAction, saveCloudAs, saveLocal, t, title, toast]);

  useEffect(() => {
    if (cloud) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || !event.ctrlKey || event.shiftKey || event.altKey ||
        event.key.toLowerCase() !== "s" || (event.target instanceof HTMLElement &&
        event.target.closest("input, textarea, select, [contenteditable], [role='dialog']"))) return;
      event.preventDefault();
      void save();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cloud, save]);
  const open = (layout: BackendLayout) => {
    try {
      if (cloud) openCloud(layout);
      else openLocal(layout);
    } catch {
      toast({ variant: "error", title: t("savedLayout.openFailed") });
    }
  };

  useEffect(() => {
    if (cloud || !autosave || !localDirty || !localActive || prompting.current || renameTarget) return;
    const timer = window.setTimeout(() => {
      try { saveLocal({ id: localActive.id, name: localActive.name }); }
      catch { setAutosave(false); toast({ variant: "error", title: t("savedLayout.saveFailed") }); }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [cloud, autosave, localDirty, localActive, renameTarget, saveLocal, setAutosave, t, toast]);
  const rename = async (target: BackendLayout, name: string, emoji?: string) => {
    const payload = { id: target.id, name, emoji };
    try {
      if (cloud) await renameCloud(payload);
      else renameLocal(payload);
      setRenameTarget(null);
      toast({ variant: "success", title: t("savedLayout.saved"), message: name });
    } catch {
      toast({ variant: "error", title: t("savedLayout.saveFailed") });
    }
  };
  const edit = async (kind: "copy" | "new") => {
    if (prompting.current) return;
    const heading = t(kind === "copy" ? "savedLayout.copy" : "savedLayout.new");
    prompting.current = true;
    try {
      const name = (await requestPrompt({
        title: heading,
        appearance: "layout-name",
        label: t("savedLayout.name"),
        defaultValue: kind === "new" ? t("savedLayout.untitled") : title,
        confirmLabel: t("savedLayout.save"),
        cancelLabel: t("common.cancel"),
        closeLabel: t("common.close"),
      }))?.trim();
      if (!name) return;
      if (cloud) await createCloud({ name, blank: kind === "new" });
      else saveLocal({ name, blank: kind === "new" });
      toast({ variant: "success", title: t("savedLayout.saved"), message: name });
    } catch {
      toast({ variant: "error", title: t("savedLayout.saveFailed") });
    } finally { prompting.current = false; }
  };

  return (
    <div className="flex shrink-0 items-center" data-saved-layout-toolbar>
      <ToolbarButton size="chip" className="max-w-32 px-2 text-sm" data-toolbar-control="save-layout" onClick={() => void save()}
        title={t("savedLayout.save")} aria-label={`${t("savedLayout.save")}: ${title}`}>
        <span className="truncate">{active?.state.layoutNameEmoji && `${active.state.layoutNameEmoji} `}{title}</span>
      </ToolbarButton>
      <Dropdown width={170} panelStyle={{ transform: "translateY(2px)" }} panelClassName="tv-toolbar-menu !rounded-md" trigger={(expanded) => (
        <ToolbarButton size="plain" className="w-6" active={expanded} data-toolbar-control="saved-layout-menu"
          aria-label={t("savedLayout.menu")} aria-haspopup="menu" aria-expanded={expanded}>
          <ChevronDown size={12} className={expanded ? "rotate-180" : undefined} aria-hidden="true" />
        </ToolbarButton>
      )}>
        {(close) => <div role="menu" aria-label={t("savedLayout.menu")} data-saved-layout-menu>
          <LayoutItem onClick={() => { close(); void save(); }}><span className="flex-1">{t("savedLayout.save")}</span><span className="saved-layout-hotkey">Ctrl + S</span></LayoutItem>
          <LayoutSwitch label={t("savedLayout.autosave")} enabled={!cloud && autosave} disabled={cloud} onClick={() => setAutosave(!autosave)} />
          <LayoutSwitch label={t("savedLayout.share")} enabled={false} disabled />
          <LayoutItem onClick={() => { close(); void edit("copy"); }} icon={<SavedLayoutIcon kind="copy" />}>{t("savedLayout.copy")}</LayoutItem>
          <LayoutItem disabled={!active} onClick={() => { close(); if (active) setRenameTarget(active); }} icon={<SavedLayoutIcon kind="rename" />}>{t("savedLayout.rename")}</LayoutItem>
          <LayoutItem onClick={() => { close(); setPanel("export"); }} icon={<SavedLayoutIcon kind="download" />}>{t("savedLayout.export")}</LayoutItem>
          <Rule />
          <LayoutItem onClick={() => { close(); void edit("new"); }} icon={<SavedLayoutIcon kind="new" />}>{t("savedLayout.new")}</LayoutItem>
          <Rule />
          <RecentLayouts rows={rows} activeId={active?.id} cloud={cloud} favorites={favorites}
            onFavorite={toggleFavorite} onOpen={(row) => { close(); open(row); }} />
          <Rule />
          <LayoutItem onClick={() => { close(); setPanel("open"); }} icon={<SavedLayoutIcon kind="open" />}><span className="flex-1">{t("savedLayout.open")}</span><span className="saved-layout-hotkey">Dot</span></LayoutItem>
        </div>}
      </Dropdown>
      <FavoriteLayoutQuickLinks rows={rows} favorites={favorites} activeId={active?.id} open={open} />
      {panel === "export" && <ChartDataExportDialog onClose={() => setPanel(null)} />}
      {panel === "open" && <SavedLayoutListDialog rows={rows} activeId={active?.id} favorites={favorites}
        sort={sort} onSort={setSort} onFavorite={toggleFavorite} onClose={() => setPanel(null)}
        onOpen={(row) => { setPanel(null); open(row); }} />}
      {renameTarget && <LayoutRenameDialog key={renameTarget.id} layout={renameTarget} onCancel={() => setRenameTarget(null)}
        onRename={(name, emoji) => rename(renameTarget, name, emoji)} />}
      {dialog}
    </div>
  );
}

function FavoriteLayoutQuickLinks({ rows, favorites, activeId, open }: {
  rows: readonly BackendLayout[];
  favorites: readonly string[];
  activeId?: string;
  open: (layout: BackendLayout) => void;
}) {
  // Keep the shortcut slot fixed while the active saved layout fills its measured ring.
  return <>{selectFavoriteLayouts(rows, favorites).map((row) => (
    <button key={row.id} type="button" className="flex h-[38px] w-7 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
      data-saved-layout-favorite-link data-active={row.id === activeId || undefined} title={row.name}
      aria-label={row.name} aria-current={row.id === activeId ? "page" : undefined} onClick={() => open(row)}>
      <span aria-hidden="true" className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border border-[#222] text-[10px] font-medium leading-none ${
        row.id === activeId ? "bg-[#222] text-white" : "bg-transparent text-[#222]"
      }`}>
        {savedLayoutShortcutInitial(row.name)}
      </span>
    </button>
  ))}</>;
}

function LayoutRenameDialog({ layout, onCancel, onRename }: {
  layout: BackendLayout;
  onCancel: () => void;
  onRename: (name: string, emoji?: string) => Promise<void>;
}) {
  const { language, t } = useI18n();
  const titleId = useId();
  const inputId = useId();
  const pickerId = useId();
  const dialogRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(layout.name);
  const [emoji, setEmoji] = useState(layout.state.layoutNameEmoji);
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recents, setRecents] = useAtom(layoutEmojiRecentsAtom);
  const closePicker = () => { setPicker(false); triggerRef.current?.focus(); };
  const applyEmoji = (value?: string) => {
    setEmoji(value);
    setPicker(false);
    inputRef.current?.focus();
  };
  useDialogLifecycle(() => {
    if (picker) closePicker();
    else if (!saving) onCancel();
  }, inputRef, dialogRef);

  return createPortal(<div className={promptStyles.renameOverlay} data-chart-ui data-platform-dialog role="presentation"
    onPointerDown={(event) => { if (event.target === event.currentTarget && !saving) onCancel(); }}>
    <form ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId}
      className={`${promptStyles.dialog} ${promptStyles.renameDialog}`}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (picker && !emojiRef.current?.contains(event.target as Node)) setPicker(false);
      }} onKeyDown={(event) => event.stopPropagation()}
      onSubmit={async (event) => {
        event.preventDefault();
        const trimmedName = name.trim();
        if (!trimmedName || saving) return;
        setSaving(true);
        try { await onRename(trimmedName, emoji); } finally { setSaving(false); }
      }}>
      <header className={promptStyles.header}><h2 id={titleId} className={promptStyles.title}>{t("savedLayout.renameTitle")}</h2></header>
      <button type="button" aria-label={t("common.close")} className={promptStyles.close} disabled={saving} onClick={onCancel}>
        <X size={26} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <label htmlFor={inputId} className={promptStyles.label}>{t("savedLayout.newName")}</label>
      <div className={promptStyles.emojiInput}>
        <div ref={emojiRef} className={promptStyles.emojiAnchor}>
          <button type="button" ref={triggerRef} className={promptStyles.emojiTrigger} aria-expanded={picker}
            aria-controls={picker ? pickerId : undefined} aria-label={t(emoji ? "savedLayout.changeEmoji" : "savedLayout.addEmoji")}
            onClick={() => setPicker((value) => !value)} disabled={saving}>
            {emoji || <Smile size={18} strokeWidth={1.5} aria-hidden="true" />}
          </button>
          {picker && <div id={pickerId} className={promptStyles.emojiPicker}>
            <EmojiPickerPopover language={language} selection={{ kind: "emoji", value: emoji ?? "" }}
              recents={normalizeEmojiRecents(recents)}
              layoutMode={{ clearLabel: t("savedLayout.removeEmoji"), onClear: () => applyEmoji() }}
              onSelect={(item) => {
                applyEmoji(item.value);
                setRecents((items) => pushEmojiRecent(normalizeEmojiRecents(items), item));
              }} />
          </div>}
        </div>
        <input id={inputId} ref={inputRef} value={name} onChange={(event) => setName(event.target.value)} disabled={saving} />
      </div>
      <footer className={promptStyles.footer}>
        <button type="button" onClick={onCancel} disabled={saving}>{t("common.cancel")}</button>
        <button type="submit" className={promptStyles.primary} disabled={!name.trim() || saving}>{t("savedLayout.renameConfirm")}</button>
      </footer>
    </form>
  </div>, document.body);
}


function RecentLayouts({ rows, activeId, cloud, favorites, onFavorite, onOpen }: {
  rows: readonly BackendLayout[];
  activeId?: string;
  cloud: boolean;
  favorites: readonly string[];
  onFavorite: (id: string) => void;
  onOpen: (row: BackendLayout) => void;
}) {
  const { t } = useI18n();
  return <>
    <div className="saved-layout-recent-heading" title={t(cloud ? "savedLayout.cloud" : "savedLayout.local")}>{t("savedLayout.recent")}</div>
    {rows.length === 0 && <div className="px-3 py-1 text-xs text-ink-muted">{t("savedLayout.empty")}</div>}
    {rows.slice(0, MAX_RECENT_LAYOUTS).map((row) => <div key={row.id} data-layout-active={row.id === activeId} className="saved-layout-recent-row">
      <button type="button" role="menuitemradio" aria-checked={row.id === activeId} className="saved-layout-recent-label" onClick={() => onOpen(row)}>
        <span className="block truncate text-sm leading-[18px]">{row.state.layoutNameEmoji && `${row.state.layoutNameEmoji} `}{row.name}</span><span className="mt-0.5 block truncate text-xs leading-4">{formatSavedLayoutMetadata(row)}</span>
      </button>
      <button type="button" aria-pressed={favorites.includes(row.id)} aria-label={t("savedLayout.favorite")}
        className="saved-layout-favorite" onClick={() => onFavorite(row.id)}>
        <SavedLayoutIcon kind="star" filled={favorites.includes(row.id)} />
      </button>
    </div>)}
  </>;
}

function Rule() { return <div role="separator" className="mx-1.5 my-1.5 border-t border-terminal-border" />; }

function LayoutItem({ onClick, children, disabled, icon }: {
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
  icon?: React.ReactNode;
}) {
  return <MenuItem role="menuitem" disabled={disabled} onClick={onClick}
    className={`mx-1.5 min-h-8 w-[calc(100%_-_12px)] rounded-md py-0 text-sm leading-[18px] font-normal text-ink ${icon ? "gap-1 px-1" : "gap-2 px-2"}`}>
    {icon && <span className="flex size-7 shrink-0 items-center justify-center" aria-hidden="true">{icon}</span>}
    {children}
  </MenuItem>;
}

function LayoutSwitch({ label, enabled, disabled, onClick }: { label: string; enabled: boolean; disabled?: boolean; onClick?: () => void }) {
  return <button type="button" role="menuitemcheckbox" aria-checked={enabled} disabled={disabled} onClick={onClick}
    className="saved-layout-switch">
    {label}<span aria-hidden="true" className={`flex h-5 w-[38px] items-center rounded-full px-[3px] ${enabled ? "justify-end bg-[#222]" : "bg-[#9c9c9c]"}`}><span className="size-3.5 rounded-full bg-terminal-panel" /></span>
  </button>;
}

// Icon geometry measured from the visible TradingView layout menu.
function SavedLayoutIcon({ kind, filled = false }: { kind: "copy" | "rename" | "download" | "new" | "open" | "star"; filled?: boolean }) {
  const icons = {
    copy: <svg aria-hidden="true" width="28" height="28" fill="none"><path stroke="currentColor" d="M8 9.5H6.5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V20m-8-1.5h11a1 1 0 0 0 1-1v-11a1 1 0 0 0-1-1h-11a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1z"></path></svg>,
    rename: <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28"><path fill="currentColor" d="M16.73 6.56a2.5 2.5 0 0 1 3.54 0l1.17 1.17a2.5 2.5 0 0 1 0 3.54l-.59.58-9 9-1 1-.14.15H6v-4.7l.15-.15 1-1 9-9 .58-.59Zm2.83.7a1.5 1.5 0 0 0-2.12 0l-.23.24 3.29 3.3.23-.24a1.5 1.5 0 0 0 0-2.12l-1.17-1.17Zm.23 4.24L16.5 8.2l-8.3 8.3 3.3 3.3 8.3-8.3Zm-9 9L7.5 17.2l-.5.5V21h3.3l.5-.5Z"></path></svg>,
    download: <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28" fill="none"><path fill="currentColor" d="M7 17v4.5a.5.5 0 0 0 .5.5h14a.5.5 0 0 0 .5-.5V17h1v4.5a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 6 21.5V17zm8-11v11.293l3.146-3.146.707.707-4.353 4.353-4.353-4.353.707-.707L14 17.293V6z"></path></svg>,
    new: <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28" fill="none"><path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M13.9 14.1V22h1.2v-7.9H23v-1.2h-7.9V5h-1.2v7.9H6v1.2h7.9z"></path></svg>,
    open: <svg aria-hidden="true" viewBox="0 0 28 28" width="28" height="28"><path fill="currentColor" d="M5 7.5C5 6.67 5.67 6 6.5 6h4.2l2 2h8.8c.83 0 1.5.67 1.5 1.5v10c0 .83-.67 1.5-1.5 1.5h-15A1.5 1.5 0 0 1 5 19.5v-12ZM6.5 7a.5.5 0 0 0-.5.5V11h16V9.5a.5.5 0 0 0-.5-.5h-9.2l-2-2H6.5ZM22 12H6v7.5c0 .28.22.5.5.5h15a.5.5 0 0 0 .5-.5V12Z"></path></svg>,
    star: <svg aria-hidden="true" viewBox="0 0 18 18" width="18" height="18" fill={filled ? "currentColor" : "none"}><path stroke="currentColor" d="M9 2.13l1.903 3.855.116.236.26.038 4.255.618-3.079 3.001-.188.184.044.259.727 4.237-3.805-2L9 12.434l-.233.122-3.805 2.001.727-4.237.044-.26-.188-.183-3.079-3.001 4.255-.618.26-.038.116-.236L9 2.13z"></path></svg>,
  };
  return <span style={{ display: "contents", ...(filled ? { fill: "currentColor" } : {}) }}>{icons[kind]}</span>;
}
