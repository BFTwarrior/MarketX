"use client";

import { createPortal } from "react-dom";
import { AlertTriangle, ChevronDown, Trash2 } from "lucide-react";
import { ALERT_CHANNELS, MAX_ALERT_MESSAGE_LENGTH, type AlertChannel } from "@/store/alertModel";
import { Dropdown } from "@/components/ui/Dropdown";
import { cn } from "@/utils/cn";
import { AlertFormHeader } from "./AlertFormHeader";
import { AlertFormCondition } from "./AlertFormCondition";
import { useAlertForm, newRow, type AlertFormDialogProps, type AlertForm } from "./useAlertForm";
import { TriggerAndExpiry } from "./AlertTimingFields";

const CHANNEL_LABEL: Record<AlertChannel, string> = {
  popup: "App",
  sound: "Sound",
  email: "Email",
  emailPlain: "Plain-text email",
  webhook: "Webhook",
  browser: "Popup",
  push: "Push",
  telegram: "Telegram",
  discord: "Discord",
};

/**
 * TradingView-style centered alert composer.
 *
 * Geometry follows the TradingView desktop/web dialog captured on 2026-10-25:
 * 480px card, 70px header (20px title + ghost symbol pill + pop-out/close), a
 * 131px label column beside a 305px control column, 34px controls with 8px
 * gaps, 30px text-button rows for trigger/expiry/message/notifications, and a
 * 67px footer with a secondary cancel button and a solid primary action.
 *
 * Presentation-only: it writes through the existing alert store
 * (`createAlert` / `updateAlert`), so the Phase 1 data model and the alert
 * engine are untouched. `AlertEditDialog` reuses the same component with
 * `mode="edit"` so creation and editing share one layout.
 */
export type { AlertFormDialogProps } from "./useAlertForm";

/**
 * One centered modal for both creation and editing. It intentionally only
 * handles price alerts; drawing alerts still enter through their drawing
 * context menu and keep their immutable technical target read-only here.
 */
export function AlertFormDialog(props: AlertFormDialogProps) {
  const form = useAlertForm(props);
  const {
    copy, symbol, setSymbol, rows, setRows, priceEditedRef, error, ctaColor, livePrice,
    precision, sortedSymbols, geometryLocked, channelLocked, isDrawingTarget, canAddCondition,
    open, mode, onClose, stepPrice, updateRow, addRow, removeRow,
  } = form;
  if (typeof document === "undefined" || !open) return null;

  return createPortal(
    <div
      data-chart-ui
      className="platform-dialog-overlay fixed inset-0 z-1350 flex items-center justify-center bg-(--scrim) p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        data-testid="create-alert-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={mode === "create" ? "Create alert" : "Edit alert"}
        style={{ ["--alert-cta" as string]: ctaColor } as React.CSSProperties}
        className="platform-dialog flex max-h-[min(88vh,640px)] w-full max-w-[480px] flex-col overflow-hidden rounded-md border border-terminal-border-strong bg-terminal-panel shadow-floating"
        onClick={(event) => event.stopPropagation()}
      >
        <AlertFormHeader
          mode={mode}
          symbol={symbol}
          sortedSymbols={sortedSymbols}
          copy={copy}
          onSymbolChange={(nextSymbol) => {
            setSymbol(nextSymbol);
            priceEditedRef.current = false;
            setRows([newRow()]);
          }}
          onClose={onClose}
        />

        <div data-dialog-body className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-4">
          <AlertFormCondition
            copy={copy}
            rows={rows}
            isDrawingTarget={isDrawingTarget}
            channelLocked={channelLocked}
            geometryLocked={geometryLocked}
            canAddCondition={canAddCondition}
            priceEditedRef={priceEditedRef}
            precision={precision}
            livePrice={livePrice}
            updateRow={updateRow}
            stepPrice={stepPrice}
            removeRow={removeRow}
            addRow={addRow}
          />

          <TriggerAndExpiry form={form} />
          <AlertMessage form={form} />
          <AlertNotifications form={form} />

          {error && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-bear/30 bg-bear/10 px-2.5 py-2 text-xs leading-4 text-bear">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}
        </div>

        <AlertFooter form={form} />
      </div>
    </div>,
    document.body,
  );
}

function AlertMessage({ form }: { form: AlertForm }) {
  const {
    copy, message, setMessage, setMessageCustom, messageExpanded, setMessageExpanded, alert,
  } = form;
  return (
    <>
      {/* Message */}
      <div className={cn("flex items-start", messageExpanded ? "pt-1" : "h-[30px] items-center")}>
        <span className="w-[131px] shrink-0 text-sm text-ink-muted">{copy("Message")}</span>
        <div className="relative min-w-0 flex-1">
          {messageExpanded ? (
            <textarea
              aria-label="Alert message"
              data-testid="alert-message-input"
              value={message}
              maxLength={MAX_ALERT_MESSAGE_LENGTH}
              rows={3}
              onChange={(event) => {
                setMessageCustom(true);
                setMessage(event.target.value);
              }}
              className="w-full resize-none rounded-lg border border-terminal-border bg-terminal-panel-2 px-2 py-2 pr-8 text-sm text-ink outline-hidden focus:border-[#2962ff] focus:ring-2 focus:ring-[#2962ff]/15"
            />
          ) : (
            <button
              type="button"
              aria-label="Alert message"
              data-testid="alert-message-input"
              onClick={() => setMessageExpanded(true)}
              className="flex h-[30px] max-w-full items-center gap-1 text-left text-sm text-ink"
            >
              <span className={cn("truncate", !message && "text-ink-faint")}>
                {message || copy("Generated from the condition")}
              </span>
              <ChevronRightIcon />
            </button>
          )}
          {messageExpanded && (
            <button
              type="button"
              data-testid="alert-message-expand"
              aria-label="Collapse message"
              onClick={() => setMessageExpanded(false)}
              className="absolute right-0 top-0 flex h-[30px] w-6 items-center justify-center text-ink-faint hover:text-ink"
            >
              <ChevronDown size={14} />
            </button>
          )}
        </div>
      </div>
    </>
  );
}

function AlertNotifications({ form }: { form: AlertForm }) {
  const { copy, channels, setChannels, backend } = form;
  const available = (channel: AlertChannel) =>
    ["popup", "sound", "browser"].includes(channel)
    || (backend && ["push", "discord", "telegram"].includes(channel));
  const enabled = channels.filter(available);
  const notificationSummary = enabled.length
    ? enabled.map(channel => copy(CHANNEL_LABEL[channel])).join(", ")
    : copy("None");

  return (
    <>
      {/* Notifications */}
      <div className="flex h-[30px] items-center">
        <span className="w-[131px] shrink-0 text-sm text-ink-muted">
          {copy("Notifications")}
        </span>
        <Dropdown
          align="left"
          width={300}
          panelStyle={{ zIndex: 1400 }}
          panelClassName="rounded-[8px] border border-terminal-border-strong bg-terminal-raised p-2 shadow-popover"
          trigger={(isOpen) => (
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={isOpen}
              data-testid="alert-notifications-trigger"
              className="inline-flex h-[30px] max-w-full items-center gap-1 text-left text-sm text-ink outline-hidden"
            >
              <span className="min-w-0 truncate">{notificationSummary}</span>
              <ChevronRightIcon />
            </button>
          )}
        >
          {() => (
            <div role="listbox" aria-label="Notification channels" data-testid="alert-notifications-menu">
              {ALERT_CHANNELS.map((channel) => {
                const disabled = !available(channel);
                const selected = enabled.includes(channel);
                return (
                  <label
                    key={channel}
                    className={cn("flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                      disabled ? "cursor-default text-ink-faint" : "cursor-pointer text-ink hover:bg-terminal-hover")}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={selected}
                      onChange={() =>
                        setChannels((current) =>
                          current.includes(channel)
                            ? current.filter((item) => item !== channel)
                            : [...current, channel],
                        )
                      }
                      className="h-3.5 w-3.5 accent-[#2962ff]"
                    />
                    {copy(CHANNEL_LABEL[channel])}
                  </label>
                );
              })}
              <div className="mt-1 border-t border-terminal-border px-2 pt-2 text-xs leading-4 text-ink-faint">
                {copy("Notification schedule: 24/7")}
              </div>
            </div>
          )}
        </Dropdown>
      </div>
    </>
  );
}

function AlertFooter({ form }: { form: AlertForm }) {
  const { deleteAlert, copy, mode, alert, onClose, submit } = form;
  return (
    <>
      {/* Footer */}
      <div
        data-dialog-footer
        className="flex shrink-0 items-center justify-between border-t border-terminal-border px-5"
        style={{ height: 67 }}
      >
        <div>
          {mode === "edit" && alert && (
            <button
              type="button"
              onClick={() => {
                deleteAlert(alert.id);
                onClose();
              }}
              className="inline-flex h-[34px] items-center gap-1 rounded-lg px-2 text-sm font-semibold text-bear hover:bg-bear/10"
            >
              <Trash2 size={14} />
              {copy("Delete")}
            </button>
          )}
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-[34px] rounded-lg border border-terminal-border px-[11px] text-sm text-ink hover:bg-terminal-hover"
          >
            {copy("Cancel")}
          </button>
          <button
            type="button"
            onClick={submit}
            data-testid="alert-submit"
            className="h-[34px] rounded-lg bg-(--alert-cta) px-[11px] text-sm font-semibold text-white hover:opacity-90"
          >
            {mode === "create" ? copy("Create alert") : copy("Save")}
          </button>
        </div>
      </div>
    </>
  );
}

function ChevronRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M6 4l4 4-4 4"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CreateAlertDialog({
  open,
  initialSymbol,
  initialPrice,
  onClose,
}: {
  open: boolean;
  initialSymbol?: string;
  initialPrice?: number;
  onClose: () => void;
}) {
  return (
    <AlertFormDialog
      open={open}
      mode="create"
      initialSymbol={initialSymbol}
      initialPrice={initialPrice}
      onClose={onClose}
    />
  );
}
