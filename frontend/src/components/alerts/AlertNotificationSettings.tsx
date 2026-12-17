"use client";

import { useEffect, useState } from "react";
import { Bell, Hash, Monitor, Send, Smartphone, Volume2 } from "lucide-react";
import { useAtomValue } from "jotai";
import { getBrowserPermission, requestBrowserPermission, type BrowserPermission } from "@/services/notifications/browser";
import { getExternalNotificationCapabilities, type ExternalNotificationCapabilities } from "@/services/notifications/external";
import { cn } from "@/utils/cn";
import { backendSessionAtom } from "@/store/authStore";
import type { AlertPanelState } from "./useAlertPanelState";

function SettingRow({
  label,
  icon,
  on,
  onToggle,
  disabled = false,
}: {
  label: string;
  icon: React.ReactNode;
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      aria-pressed={on}
      className={cn(
        "flex h-[32px] w-full items-center gap-2 rounded-md px-2 text-left text-[14px]",
        disabled
          ? "cursor-default text-ink-faint opacity-60"
          : "text-ink hover:bg-terminal-hover",
      )}
    >
      <span className={cn("shrink-0", on ? "text-[#2962ff]" : "text-ink-faint")}>
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span
        className={cn(
          "flex h-[18px] w-8 items-center rounded-full border px-[2px]",
          on
            ? "border-[#2962ff] bg-[#2962ff]"
            : "border-terminal-border-strong bg-terminal-panel-2",
        )}
      >
        <span
          className={cn(
            "h-3 w-3 rounded-full bg-white shadow-sm transition-transform",
            on ? "translate-x-[13px]" : "translate-x-0",
          )}
        />
      </span>
    </button>
  );
}

function useNotificationSettings(panel: AlertPanelState) {
  const { open, settings, setSettings, push } = panel;
  const [perm, setPerm] = useState<BrowserPermission>("unsupported");
  const [externalCaps, setExternalCaps] =
    useState<ExternalNotificationCapabilities | null>(null);

  const backend = useAtomValue(backendSessionAtom);
  const { refresh: refreshPush } = push;
  useEffect(() => {
    if (open) setPerm(getBrowserPermission());
  }, [open, backend]);

  useEffect(() => {
    if (open && backend) void refreshPush();
  }, [open, refreshPush, backend]);

  useEffect(() => {
    if (!open || !backend) { setExternalCaps(null); return; }
    let cancelled = false;
    getExternalNotificationCapabilities()
      .then((caps) => {
        if (!cancelled) setExternalCaps(caps);
      })
      .catch(() => {
        if (!cancelled) setExternalCaps(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, backend]);

  const enableBrowser = async () => {
    if (!settings.browser) {
      if (perm === "denied") return;
      const result = await requestBrowserPermission();
      setPerm(result);
      setSettings({ browser: result === "granted" });
    } else {
      setSettings({ browser: false });
    }
  };

  const togglePush = async () => {
    if (settings.push) {
      await push.disable();
      setSettings({ push: false });
      return;
    }
    if (push.registration) {
      setSettings({ push: true });
      return;
    }
    try {
      await push.enable();
      setSettings({ push: true });
    } catch {
      setSettings({ push: false });
    }
  };
  return { perm, externalCaps, backend, enableBrowser, togglePush };
}

export function AlertNotificationSettings({ panel }: { panel: AlertPanelState }) {
  const { perm, externalCaps, backend, enableBrowser, togglePush } = useNotificationSettings(panel);
  const { settings, setSettings, push, panelCopy } = panel;
  return (
    <div data-testid="alert-notification-settings" className="p-2">
      <SettingRow
        label={panelCopy("appPopup")}
        icon={<Bell size={14} />}
        on={settings.toast}
        onToggle={() => setSettings({ toast: !settings.toast })}
      />
      <SettingRow
        label={panelCopy("sound")}
        icon={<Volume2 size={14} />}
        on={settings.sound}
        onToggle={() => setSettings({ sound: !settings.sound })}
      />
      <SettingRow
        label={panelCopy("browser")}
        icon={<Monitor size={14} />}
        on={settings.browser && perm === "granted"}
        disabled={perm === "unsupported" || perm === "denied"}
        onToggle={() => void enableBrowser()}
      />
      <SettingRow
        label={panelCopy("push")}
        icon={<Smartphone size={14} />}
        on={settings.push && push.status === "enabled"}
        disabled={
          !backend || push.status === "registering" ||
          push.status === "unsupported" ||
          push.status === "unconfigured" ||
          push.status === "denied"
        }
        onToggle={() => void togglePush()}
      />
      <SettingRow
        label={panelCopy("telegram")}
        icon={<Send size={14} />}
        on={settings.telegram && Boolean(externalCaps?.telegram.enabled)}
        disabled={!backend || !externalCaps?.telegram.enabled}
        onToggle={() => setSettings({ telegram: !settings.telegram })}
      />
      <SettingRow
        label={panelCopy("discord")}
        icon={<Hash size={14} />}
        on={settings.discord && Boolean(externalCaps?.discord.enabled)}
        disabled={!backend || !externalCaps?.discord.enabled}
        onToggle={() => setSettings({ discord: !settings.discord })}
      />
    </div>
  );

}
