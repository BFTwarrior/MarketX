"use client";

import { Languages } from "lucide-react";
import { useAtomValue, useSetAtom } from "jotai";
import { Dropdown, MenuItem } from "@/components/ui/Dropdown";
import {
  APP_LANGUAGE_LABELS,
  type AppLanguage,
} from "@/i18n/localization";
import { useI18n } from "@/hooks/useI18n";
import {
  appLanguageAtom,
  setAppLanguageAtom,
} from "@/store/localeStore";
import { cn } from "@/utils/cn";
import { ToolbarButton } from "@/components/toolbar/ToolbarButton";

export function LanguageMenu({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const language = useAtomValue(appLanguageAtom);
  const setLanguage = useSetAtom(setAppLanguageAtom);
  const { t } = useI18n();

  return (
    <Dropdown
      align="right"
      width={190}
      trigger={(open) =>
        // The compact variant lives in the top toolbar, so it uses the shared
        // chrome shell (square body + inset 34×34 state layer). The roomy
        // variant is used outside the strip and keeps its own pill styling.
        compact ? (
          <ToolbarButton
            size="plain"
            active={open}
            aria-label={t("language.change")}
            aria-haspopup="menu"
            aria-expanded={open}
            title={t("language.label")}
            className={cn("min-w-[52px] gap-1.5 px-1.5 text-[12px] font-normal text-ink-muted hover:text-toolbar-ink", className)}
          >
            <Languages size={18} strokeWidth={1.4} aria-hidden="true" />
            <span>{language.toUpperCase()}</span>
          </ToolbarButton>
        ) : (
        <button
          type="button"
          aria-label={t("language.change")}
          aria-haspopup="menu"
          aria-expanded={open}
          title={t("language.label")}
          className={cn(
            "flex items-center gap-1.5 rounded-md font-normal text-ink-muted transition-colors hover:bg-terminal-hover hover:text-ink focus-ring",
            "h-9 px-2 text-xs font-semibold",
            open && "bg-terminal-hover text-ink",
            className,
          )}
        >
          <Languages size={15} strokeWidth={1.4} aria-hidden="true" />
          <span>{APP_LANGUAGE_LABELS[language]}</span>
        </button>
        )
      }
    >
      {(close) => (
        <div role="menu" aria-label={t("language.label")}>
          <div className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-ink-faint">
            {t("language.label")}
          </div>
          {(Object.keys(APP_LANGUAGE_LABELS) as AppLanguage[]).map((option) => (
            <MenuItem
              key={option}
              active={language === option}
              role="menuitemradio"
              aria-checked={language === option}
              onClick={() => {
                setLanguage(option);
                close();
              }}
            >
              <span className="flex-1">{APP_LANGUAGE_LABELS[option]}</span>
              <span className="text-xs uppercase text-ink-faint">{option}</span>
            </MenuItem>
          ))}
        </div>
      )}
    </Dropdown>
  );
}
