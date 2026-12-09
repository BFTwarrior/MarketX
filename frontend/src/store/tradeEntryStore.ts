import { atom } from "jotai";
import { setExecutionModeAtom } from "./mt5Store";
import { replayToolbarOpenAtom } from "./replayUiState";
import { setDesktopWorkspaceAtom } from "./uiStore";

export type TradeEntryChoice = "simulator" | "replay" | "workbench";

export const chooseTradeEntryAtom = atom(null, (_get, set, choice: TradeEntryChoice) => {
  if (choice === "replay") {
    set(replayToolbarOpenAtom, true);
    return;
  }

  if (choice === "simulator") set(setExecutionModeAtom, "simulator");
  set(setDesktopWorkspaceAtom, "trade");
});
