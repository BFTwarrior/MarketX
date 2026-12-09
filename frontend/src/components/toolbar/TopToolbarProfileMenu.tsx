"use client";

import { useState, type ReactNode } from "react";
import { ChevronRight, Globe, Moon, PanelLeft } from "lucide-react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { MarketXMark } from "@/components/brand/MarketXMark";
import { RuntimeLogsMenuItem } from "@/components/layout/RuntimeLogsMenuItem";
import { Dropdown } from "@/components/ui/Dropdown";
import { useI18n } from "@/hooks/useI18n";
import { APP_LANGUAGE_LABELS, type AppLanguage } from "@/i18n/localization";
import { setAppLanguageAtom } from "@/store/localeStore";
import { desktopDrawingPanelVisibleAtom, themeAtom, toggleThemeAtom } from "@/store/uiStore";
import { cn } from "@/utils/cn";

const rowClass = "flex h-10 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-ink hover:bg-toolbar-hover focus-visible:bg-toolbar-hover focus-visible:outline-none";
const surfaceClass = "rounded-md border border-terminal-border bg-white shadow-[0_2px_8px_#00000014] dark:bg-[#1e1e1e]";
const languages = Object.keys(APP_LANGUAGE_LABELS) as AppLanguage[];
const profileLanguageLabel = (language: AppLanguage) => language === "zh" ? "简体中文" : APP_LANGUAGE_LABELS[language];
const drawingLabels: Record<AppLanguage, string> = {
  en: "Drawing panel", zh: "绘图面板", "zh-TW": "繪圖面板", ja: "描画パネル", vi: "Bảng công cụ vẽ",
};

export function TopToolbarProfileMenu({ width, gap }: { width: number; gap: number }) {
  return (
    <div className="shrink-0" style={{ width, marginRight: gap }}>
      <Dropdown
        placement="beside"
        width={260}
        panelClassName={cn(surfaceClass, "overflow-visible p-0")}
        trigger={(open) => (
          <button
            type="button"
            id="marketx.agent.profile-menu-button"
            data-marketx-automation-id="marketx.agent.profile-menu-button"
            aria-label="Market X"
            aria-haspopup="menu"
            aria-expanded={open}
            className="flex h-[38px] w-full items-center justify-center focus-ring"
          >
            <MarketXMark size={28} />
          </button>
        )}
      >
        {(close) => <ProfileMenuBody close={close} />}
      </Dropdown>
    </div>
  );
}

function ProfileMenuBody({ close }: { close: () => void }) {
  const { t, language } = useI18n();
  const dark = useAtomValue(themeAtom) === "dark";
  const toggleTheme = useSetAtom(toggleThemeAtom);
  const [drawingVisible, setDrawingVisible] = useAtom(desktopDrawingPanelVisibleAtom);
  const setLanguage = useSetAtom(setAppLanguageAtom);
  const [languageOpen, setLanguageOpen] = useState(false);
  const iconClass = "size-5 shrink-0";

  return (
    <div role="menu" aria-label="Market X" className="p-1.5">
      <div className="flex h-10 items-center gap-2 border-b border-terminal-border px-2 pb-1">
        <MarketXMark size={22} idSuffix="-profile" />
        <MarketXWordmark />
      </div>
      <div className="pt-1.5">
        <ProfileSwitch id="marketx.agent.theme-toggle" checked={dark} onClick={toggleTheme} icon={<Moon className={iconClass} strokeWidth={1.2} />}>
          {language === "zh" ? "暗色主题" : t("toolbar.theme.dark")}
        </ProfileSwitch>
        <ProfileSwitch checked={drawingVisible} onClick={() => setDrawingVisible(!drawingVisible)} icon={<PanelLeft className={iconClass} strokeWidth={1.2} />}>
          {drawingLabels[language]}
        </ProfileSwitch>
        <div className="relative">
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={languageOpen}
            className={cn(rowClass, languageOpen && "bg-toolbar-hover")}
            onClick={() => setLanguageOpen(!languageOpen)}
          >
            <Globe className={iconClass} strokeWidth={1.2} />
            <span>{t("language.label")}</span>
            <span className="ml-auto text-ink-muted">{profileLanguageLabel(language)}</span>
            <ChevronRight size={13} className="text-ink-muted" />
          </button>
          {languageOpen && (
            <div role="menu" aria-label={t("language.label")} className={cn(surfaceClass, "absolute left-full top-0 z-10 min-w-40 p-1.5")}>
              {languages.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="menuitemradio"
                  aria-checked={language === option}
                  className={cn(rowClass, language === option && "bg-toolbar-active font-semibold")}
                  onClick={() => { setLanguage(option); close(); }}
                >
                  {profileLanguageLabel(option)}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="mt-1.5 border-t border-terminal-border pt-1.5">
          <RuntimeLogsMenuItem className={rowClass} close={close} />
        </div>
      </div>
    </div>
  );
}

function MarketXWordmark() {
  return (
    <svg role="img" aria-label="Market X" width="94" height="20" viewBox="0 0 94 20" className="text-ink">
      <path fill="currentColor" fillRule="evenodd" d="M0 18V2h3.6l4.5 7.6L12.6 2h3.6v16h-3.4V7.7l-4.6 7.1H8L3.4 7.7V18H0Zm23.7.3c-3.4 0-5.7-2.6-5.7-6.2s2.3-6.2 5.7-6.2c1.4 0 2.6.5 3.4 1.5V6.2h3.2V18h-3.2v-1.2c-.8 1-2 1.5-3.4 1.5Zm.6-3c1.7 0 2.9-1.3 2.9-3.2s-1.2-3.2-2.9-3.2-2.9 1.3-2.9 3.2 1.2 3.2 2.9 3.2ZM33 18V6.2h3.2v1.7a4 4 0 0 1 3.8-2v3.4c-2.4-.2-3.7.9-3.7 3.4V18H33Zm9 0V1h3.4v9.7l4-4.5h4.1l-4.9 5.1 5.2 6.7h-4.2l-3.3-4.4-.9.9V18H42Zm17.7.3c-3.8 0-6.3-2.5-6.3-6.2s2.5-6.2 6-6.2c3.6 0 5.8 2.5 5.8 6.5v.8h-8.5c.4 1.5 1.5 2.3 3.2 2.3 1.2 0 2.2-.4 3.2-1.3l1.8 2.1a7 7 0 0 1-5.2 2Zm-3-7.4h5.2c-.3-1.5-1.2-2.3-2.6-2.3s-2.3.8-2.6 2.3Zm15.1 7.4c-2.5 0-3.8-1.3-3.8-3.9V9h-1.8V6.2H68V3h3.4v3.2h3V9h-3v4.9c0 1 .4 1.4 1.2 1.4.5 0 1.1-.2 1.6-.4v2.8c-.7.4-1.5.6-2.4.6ZM77 18l7-8.4L80.6 2h4l2.1 5 4-5H94l-6 7.6 3.7 8.4h-4l-2.4-5.7-4.5 5.7H77Z" />
    </svg>
  );
}

function ProfileSwitch({ id, checked, onClick, icon, children }: {
  id?: string;
  checked: boolean;
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      id={id}
      data-marketx-automation-id={id}
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      onClick={onClick}
      className={rowClass}
    >
      {icon}
      {children}
      <span aria-hidden="true" className={cn(
        "relative ml-auto h-5 w-[38px] shrink-0 rounded-full transition-colors",
        checked ? "bg-[#222] dark:bg-[#f2f2f2]" : "bg-[#9e9e9e] dark:bg-[#545454]",
      )}>
        <span className={cn(
          "absolute left-[3px] top-[3px] size-3.5 rounded-full bg-white transition-transform",
          checked && "translate-x-[18px] dark:bg-[#222]",
        )} />
      </span>
    </button>
  );
}
