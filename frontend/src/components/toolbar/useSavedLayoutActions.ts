"use client";

import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePlatformDialog } from "@/components/ui/PlatformDialog";
import { useI18n } from "@/hooks/useI18n";
import { backendSessionAtom } from "@/store/authStore";
import {
  activeLayoutIdAtom,
  createCurrentLayoutAtom,
  layoutsAtom,
  loadLayoutAtom,
  overwriteActiveLayoutAtom,
  renameCloudLayoutAtom,
} from "@/store/layoutStore";
import {
  activeLocalLayoutAtom,
  localLayoutDirtyAtom,
  localLayoutsAtom,
  openLocalLayoutAtom,
  renameLocalLayoutAtom,
  saveLocalLayoutAtom,
} from "@/store/localLayoutStore";
import { pushToastAtom } from "@/store/toastStore";
import type { BackendLayout } from "@/services/api/resources/layoutsApi";
import { atomWithStorage } from "jotai/utils";
import { savedLayoutFavoritesAtom, toggleSavedLayoutFavorite } from "./savedLayoutFavorites";
import { type LayoutSortMode } from "./savedLayoutList";
import type { LayoutMenuActionRunner } from "./TopToolbarLayoutMenu";
import { layoutPreferenceKey } from "./layoutPreferenceKey";

const autosaveAtom = atomWithStorage(layoutPreferenceKey("saved-layout-autosave"), false);
const sortAtom = atomWithStorage<LayoutSortMode>(
  layoutPreferenceKey("saved-layout-list-sort"),
  "modifiedDesc",
);

export type LayoutActionProps = {
  saveCloudAs: () => void;
  runCloudAction: LayoutMenuActionRunner;
};

function useLayoutRename(cloud: boolean) {
  const { t } = useI18n();
  const toast = useSetAtom(pushToastAtom);
  const renameLocal = useSetAtom(renameLocalLayoutAtom);
  const renameCloud = useSetAtom(renameCloudLayoutAtom);
  const [renameTarget, setRenameTarget] = useState<BackendLayout | null>(null);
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

  return { renameTarget, setRenameTarget, rename };
}

export function useSavedLayoutActions({ saveCloudAs, runCloudAction }: LayoutActionProps) {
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
  const createCloud = useSetAtom(createCurrentLayoutAtom);
  const [panel, setPanel] = useState<"open" | "export" | null>(null);
  const [sort, setSort] = useAtom(sortAtom);
  const renaming = useLayoutRename(cloud);
  const { renameTarget } = renaming;
  const toggleFavorite = (id: string) => setFavorites((ids) => toggleSavedLayoutFavorite(ids, id));
  const rows = cloud ? cloudLayouts : localLayouts;
  const active = cloud ? cloudLayouts.find((row) => row.id === cloudId) : localActive;
  const title = active?.name ?? t("savedLayout.untitled");
  const save = useCallback(
    async (asNew = false) => {
      if (cloud) {
        if (!active || asNew) saveCloudAs();
        else await runCloudAction(overwriteCloud, `${t("savedLayout.saved")}：${active.name}`);
        return;
      }
      if (prompting.current) return;
      const existing = asNew ? undefined : active;
      try {
        prompting.current = true;
        const name =
          existing?.name ??
          (
            await requestPrompt({
              title: t("savedLayout.save"),
              label: t("savedLayout.name"),
              appearance: "layout-name",
              closeLabel: t("common.close"),
              defaultValue: title,
              confirmLabel: t("savedLayout.save"),
              cancelLabel: t("common.cancel"),
            })
          )?.trim();
        if (!name) return;
        saveLocal({ id: existing?.id, name });
        toast({ variant: "success", title: t("savedLayout.saved"), message: name });
      } catch {
        toast({ variant: "error", title: t("savedLayout.saveFailed") });
      } finally {
        prompting.current = false;
      }
    },
    [active, cloud, overwriteCloud, requestPrompt, runCloudAction, saveCloudAs, saveLocal, t, title, toast],
  );

  useSavedLayoutShortcut(cloud, save);
  const open = (layout: BackendLayout) =>
    openSavedLayout(layout, cloud, openCloud, openLocal, () => {
      toast({ variant: "error", title: t("savedLayout.openFailed") });
    });

  useLocalLayoutAutosave({
    cloud,
    autosave,
    localDirty,
    localActive,
    prompting,
    renameTarget,
    saveLocal,
    setAutosave,
    t,
    toast,
  });
  const edit = (kind: "copy" | "new") =>
    editSavedLayout(kind, prompting, title, requestPrompt, cloud, createCloud, saveLocal, toast, t);

  return {
    t,
    title,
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
    panel,
    sort,
    setSort,
    dialog,
    ...renaming,
  };
}

function useSavedLayoutShortcut(cloud: boolean, save: () => Promise<void>) {
  useEffect(() => {
    if (cloud) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        !event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.key.toLowerCase() !== "s" ||
        (event.target instanceof HTMLElement &&
          event.target.closest("input, textarea, select, [contenteditable], [role='dialog']"))
      )
        return;
      event.preventDefault();
      void save();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cloud, save]);
}

function useLocalLayoutAutosave<
  TLayout extends { id: string; name: string },
  TToast extends (payload: { variant: "error"; title: string }) => void,
>({
  cloud,
  autosave,
  localDirty,
  localActive,
  prompting,
  renameTarget,
  saveLocal,
  setAutosave,
  t,
  toast,
}: {
  cloud: boolean;
  autosave: boolean;
  localDirty: boolean;
  localActive: TLayout | null | undefined;
  prompting: { current: boolean };
  renameTarget: unknown;
  saveLocal: (input: { id: string; name: string }) => unknown;
  setAutosave: (enabled: boolean) => void;
  t: ReturnType<typeof useI18n>["t"];
  toast: TToast;
}) {
  useEffect(() => {
    if (cloud || !autosave || !localDirty || !localActive || prompting.current || renameTarget) return;
    const timer = window.setTimeout(() => {
      try {
        saveLocal({ id: localActive.id, name: localActive.name });
      } catch {
        setAutosave(false);
        toast({ variant: "error", title: t("savedLayout.saveFailed") });
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [cloud, autosave, localDirty, localActive, renameTarget, saveLocal, setAutosave, t, toast]);
}

function openSavedLayout(
  layout: BackendLayout,
  cloud: boolean,
  openCloud: (layout: BackendLayout) => void,
  openLocal: (layout: BackendLayout) => void,
  onError: () => void,
) {
  try {
    if (cloud) openCloud(layout);
    else openLocal(layout);
  } catch {
    onError();
  }
}

async function editSavedLayout<
  TCreate extends (input: { name: string; blank: boolean }) => unknown,
  TSave extends (input: { name: string; blank: boolean }) => unknown,
  TToast extends (payload: { variant: "success" | "error"; title: string; message?: string }) => void,
>(
  kind: "copy" | "new",
  prompting: { current: boolean },
  title: string,
  requestPrompt: ReturnType<typeof usePlatformDialog>["requestPrompt"],
  cloud: boolean,
  createCloud: TCreate,
  saveLocal: TSave,
  toast: TToast,
  t: ReturnType<typeof useI18n>["t"],
) {
  if (prompting.current) return;
  const heading = t(kind === "copy" ? "savedLayout.copy" : "savedLayout.new");
  prompting.current = true;
  try {
    const name = (
      await requestPrompt({
        title: heading,
        appearance: "layout-name",
        label: t("savedLayout.name"),
        defaultValue: kind === "new" ? t("savedLayout.untitled") : title,
        confirmLabel: t("savedLayout.save"),
        cancelLabel: t("common.cancel"),
        closeLabel: t("common.close"),
      })
    )?.trim();
    if (!name) return;
    if (cloud) await createCloud({ name, blank: kind === "new" });
    else saveLocal({ name, blank: kind === "new" });
    toast({ variant: "success", title: t("savedLayout.saved"), message: name });
  } catch {
    toast({ variant: "error", title: t("savedLayout.saveFailed") });
  } finally {
    prompting.current = false;
  }
}
