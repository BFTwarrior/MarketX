import { TerminalDialogs } from "./TerminalDialogs";
import { useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { DesktopTerminal } from "@/components/desktop/DesktopTerminal";
import { Toaster } from "@/components/notifications/Toaster";
import { hydrateAtom as hydrateAlertsAtom } from "@/store/alertStore";
import { useStoreHydration } from "@/hooks/useStoreHydration";
import { useHotkeys } from "@/hooks/useHotkeys";
import { TradeSecurityDialog } from "@/components/security/TradeSecurityDialog";
import { Splash } from "@/components/layout/Splash";
import { appLanguageAtom, hydrateAppLanguageAtom } from "@/store/localeStore";
import { useDocumentLocalization } from "@/i18n/documentLocalization";
import { ViteBinancePreview } from "./ViteBinancePreview";
import { ViteMarketCatalog } from "./ViteMarketCatalog";
import { ViteMarketRuntime } from "./ViteMarketRuntime";

export function ViteTerminal() {
  const hydrated = useStoreHydration();
  const language = useAtomValue(appLanguageAtom);
  const hydrateAlerts = useSetAtom(hydrateAlertsAtom);
  const hydrateLanguage = useSetAtom(hydrateAppLanguageAtom);
  useHotkeys();
  useDocumentLocalization(language);

  useEffect(() => {
    hydrateLanguage();
    hydrateAlerts();
  }, [hydrateLanguage, hydrateAlerts]);

  if (!hydrated) return <Splash />;

  return (
    <>
      <ViteBinancePreview />
      <ViteMarketCatalog />
      <ViteMarketRuntime />
      <DesktopTerminal />
      <TerminalDialogs />
      <TradeSecurityDialog />
      <Toaster />
    </>
  );
}
