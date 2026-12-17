import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { useAtomValue } from "jotai";
import { editingDrawingIdAtom, editingIndicatorIdAtom } from "@/store/chartStore";
import { integrationSettingsOpenAtom } from "@/store/integrationSettingsStore";
import { alertCenterOpenAtom, createAlertDialogOpenAtom } from "@/store/uiStore";
import { editingAlertIdAtom } from "@/store/alertStore";
import { drawingAlertDrawingIdAtom } from "@/components/chart/drawing/alerts/drawingAlertUiState";

const AlertCenter = lazy(async () => ({
  default: (await import("@/components/alerts/AlertCenter")).AlertCenter,
}));
const AlertEditDialog = lazy(async () => ({
  default: (await import("@/components/alerts/AlertEditDialog")).AlertEditDialog,
}));
const IndicatorSettingsDialog = lazy(async () => ({
  default: (await import("@/components/toolbar/IndicatorSettingsDialog")).IndicatorSettingsDialog,
}));
const PositionSettingsDialog = lazy(async () => ({
  default: (await import("@/components/chart/PositionSettingsDialog")).PositionSettingsDialog,
}));
const ObjectSettingsDialog = lazy(async () => ({
  default: (await import("@/components/chart/ObjectSettingsDialog")).ObjectSettingsDialog,
}));
const AppSettingsDialog = lazy(async () => ({
  default: (await import("@/components/settings/AppSettingsDialog")).AppSettingsDialog,
}));
const DrawingAlertDialog = lazy(async () => ({
  default: (await import("@/components/chart/drawing/alerts/DrawingAlertDialog")).DrawingAlertDialog,
}));

/** Preserve each panel's close effects and local state after the first interaction. */
function OnDemand({ active, children }: { active: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(active);
  useEffect(() => {
    if (active) setMounted(true);
  }, [active]);
  return active || mounted ? <Suspense fallback={null}>{children}</Suspense> : null;
}

export function TerminalDialogs() {
  const panelOpen = useAtomValue(alertCenterOpenAtom);
  const creating = useAtomValue(createAlertDialogOpenAtom);
  const editingAlert = useAtomValue(editingAlertIdAtom);
  const drawing = useAtomValue(editingDrawingIdAtom);
  const drawingAlert = useAtomValue(drawingAlertDrawingIdAtom);
  const preferences = useAtomValue(integrationSettingsOpenAtom);
  const indicator = useAtomValue(editingIndicatorIdAtom);
  return (
    <>
      <OnDemand active={Boolean(panelOpen || creating)}><AlertCenter /></OnDemand>
      <OnDemand active={Boolean(editingAlert)}><AlertEditDialog /></OnDemand>
      <OnDemand active={Boolean(indicator)}><IndicatorSettingsDialog /></OnDemand>
      <OnDemand active={Boolean(drawing)}><PositionSettingsDialog /></OnDemand>
      <OnDemand active={Boolean(drawing)}><ObjectSettingsDialog /></OnDemand>
      <OnDemand active={Boolean(preferences)}><AppSettingsDialog /></OnDemand>
      <OnDemand active={Boolean(drawingAlert)}><DrawingAlertDialog /></OnDemand>
    </>
  );
}
