"use client";

import { lazy, type ComponentProps } from "react";
import { useAtomValue } from "jotai";
import { chartSettingsDialogOpenAtom } from "@/store/chartSettingsStore";
import { OnDemand } from "@/components/ui/OnDemand";

const ChartSettingsDialog = lazy(async () => ({
  default: (await import("./ChartSettingsDialog")).ChartSettingsDialog,
}));

export function ChartSettingsLauncher(props: ComponentProps<typeof ChartSettingsDialog>) {
  const open = useAtomValue(chartSettingsDialogOpenAtom);
  return (
    <OnDemand active={open}>
      <ChartSettingsDialog {...props} />
    </OnDemand>
  );
}
