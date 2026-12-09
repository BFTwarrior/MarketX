import { atom } from "jotai";
import type { BackendLayout } from "@/services/api/resources/layoutsApi";
import { uid } from "@/utils/id";
import { backendSessionAtom, workspaceReadyAtom } from "./authStore";
import { captureBlankLayoutWrite, captureLayoutWrite, loadLayoutAtom, withLayoutNameEmoji } from "./layoutStore";

export const LOCAL_LAYOUTS_STORAGE_KEY = "marketlens.local-saved-layouts.v1";
const ACTIVE_LOCAL_LAYOUT_STORAGE_KEY = "marketlens.active-local-saved-layout.v1";

function readLayouts(): BackendLayout[] {
  const raw = window.localStorage.getItem(LOCAL_LAYOUTS_STORAGE_KEY);
  if (raw === null) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows) || rows.some((row) =>
    typeof row?.id !== "string" || typeof row?.name !== "string" ||
    typeof row?.symbol !== "string" || typeof row?.timeframe !== "string" ||
    row?.state?.version !== 1 || !Array.isArray(row.state.drawings) ||
    !Array.isArray(row.state.indicators) || !row.state.panels?.sizes
  )) throw new Error("Invalid saved local layouts");
  return rows;
}

const localLayoutsStateAtom = atom<BackendLayout[]>([]);
localLayoutsStateAtom.onMount = (set) => {
  const refresh = () => {
    try { set(readLayouts()); } catch { set([]); }
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === LOCAL_LAYOUTS_STORAGE_KEY || event.key === null) refresh();
  };
  refresh();
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
};
export const localLayoutsAtom = atom((get) => get(localLayoutsStateAtom));
const activeLocalLayoutIdAtom = atom<string | null>(null);
export const activeLocalLayoutAtom = atom((get) =>
  get(localLayoutsAtom).find((row) => row.id === get(activeLocalLayoutIdAtom)),
);

const selectLocalLayoutAtom = atom(null, (_get, set, id: string) => {
  set(activeLocalLayoutIdAtom, id);
  try {
    window.localStorage.setItem(ACTIVE_LOCAL_LAYOUT_STORAGE_KEY, id);
  } catch {
    // A storage restriction must not prevent opening an available layout in memory.
  }
});

export const restoreLocalLayoutAtom = atom(null, (get, set) => {
  if (get(backendSessionAtom) || !get(workspaceReadyAtom) || get(activeLocalLayoutIdAtom)) return;
  try {
    const id = window.localStorage.getItem(ACTIVE_LOCAL_LAYOUT_STORAGE_KEY);
    if (!id) return;
    const rows = readLayouts();
    const layout = rows.find((row) => row.id === id);
    if (!layout) return;
    set(loadLayoutAtom, { layout, persistSymbol: false, selectCloudLayout: false });
    set(localLayoutsStateAtom, rows);
    set(activeLocalLayoutIdAtom, id);
  } catch {
    // Blocked or corrupt storage must not stop workspace startup.
  }
});

export const saveLocalLayoutAtom = atom(null, (get, set, input: { id?: string; name: string; blank?: boolean }) => {
  const name = input.name.trim();
  if (!name) return;
  const rows = readLayouts();
  const existing = rows.find((row) => row.id === input.id);
  if (input.id && !existing) throw new Error("Local layout not found");
  const id = existing?.id ?? uid("local-layout");
  const now = new Date().toISOString();
  const payload = (input.blank ? captureBlankLayoutWrite : captureLayoutWrite)(get, name, false, existing?.state.drawingContextId ?? id);
  const row: BackendLayout = {
    ...payload, state: withLayoutNameEmoji(payload.state, existing?.state.layoutNameEmoji),
    id, createdAt: existing?.createdAt ?? now, updatedAt: now,
  };
  const next = [row, ...rows.filter((saved) => saved.id !== id)];
  window.localStorage.setItem(LOCAL_LAYOUTS_STORAGE_KEY, JSON.stringify(next));
  set(localLayoutsStateAtom, next);
  if (input.blank) set(loadLayoutAtom, { layout: row, persistSymbol: false, selectCloudLayout: false });
  set(selectLocalLayoutAtom, id);
});

export const openLocalLayoutAtom = atom(null, (_get, set, layout: BackendLayout) => {
  set(loadLayoutAtom, { layout, persistSymbol: false, selectCloudLayout: false });
  set(selectLocalLayoutAtom, layout.id);
});

export const renameLocalLayoutAtom = atom(null, (_get, set, input: { id: string; name: string; emoji?: string }) => {
  const rows = readLayouts();
  if (!rows.some((row) => row.id === input.id)) throw new Error("Local layout not found");
  const next = rows.map((row) => row.id === input.id ? {
    ...row, name: input.name, state: withLayoutNameEmoji(row.state, input.emoji), updatedAt: new Date().toISOString(),
  } : row);
  window.localStorage.setItem(LOCAL_LAYOUTS_STORAGE_KEY, JSON.stringify(next));
  set(localLayoutsStateAtom, next);
});

export const localLayoutDirtyAtom = atom((get) => {
  const active = get(activeLocalLayoutAtom);
  if (!active) return false;
  const current = captureLayoutWrite(get, active.name, false, active.state.drawingContextId ?? active.id);
  return JSON.stringify(current.state) !== JSON.stringify(withLayoutNameEmoji(active.state, undefined)) || current.symbol !== active.symbol || current.timeframe !== active.timeframe;
});
