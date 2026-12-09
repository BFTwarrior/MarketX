import { useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { DesktopTerminal } from "@/components/desktop/DesktopTerminal";
import { IndicatorSettingsDialog } from "@/components/toolbar/IndicatorSettingsDialog";
import { PositionSettingsDialog } from "@/components/chart/PositionSettingsDialog";
import { ObjectSettingsDialog } from "@/components/chart/ObjectSettingsDialog";
import { Toaster } from "@/components/notifications/Toaster";
import { AlertCenter } from "@/components/alerts/AlertCenter";
import { AlertEditDialog } from "@/components/alerts/AlertEditDialog";
import { useStoreHydration } from "@/hooks/useStoreHydration";
import { useHotkeys } from "@/hooks/useHotkeys";
import { AppSettingsDialog } from "@/components/settings/AppSettingsDialog";
import { DrawingAlertDialog } from "@/components/chart/drawing/alerts/DrawingAlertDialog";
import { TradeSecurityDialog } from "@/components/security/TradeSecurityDialog";
import { Splash } from "@/components/layout/Splash";
import { appLanguageAtom, hydrateAppLanguageAtom } from "@/store/localeStore";
import { useDocumentLocalization } from "@/i18n/documentLocalization";
import { ViteBinancePreview } from "./ViteBinancePreview";

export function ViteTerminal() {
  const hydrated = useStoreHydration();
  const language = useAtomValue(appLanguageAtom);
  const hydrateLanguage = useSetAtom(hydrateAppLanguageAtom);
  useHotkeys();
  useDocumentLocalization(language);

  useEffect(() => {
    hydrateLanguage();
  }, [hydrateLanguage]);

  if (!hydrated) return <Splash />;

  return (
    <>
      <ViteBinancePreview />
      <DesktopTerminal />
      <AlertCenter />
      <AlertEditDialog />
      <IndicatorSettingsDialog />
      <PositionSettingsDialog />
      <ObjectSettingsDialog />
      <AppSettingsDialog />
      <DrawingAlertDialog />
      <TradeSecurityDialog />
      <Toaster />
    </>
  );
}
