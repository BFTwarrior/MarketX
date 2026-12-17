"use client";

import { KeyRound, LoaderCircle, ShieldCheck, ShieldOff } from "lucide-react";
import { cn } from "@/utils/cn";
import { inputClass } from "./tradeSecurityStyles";
import { PasswordVisibilityButton } from "./PasswordVisibilityButton";
import type { SecurityModel } from "./useTradeSecurity";

export function SecuritySwitch({ model }: { model: SecurityModel }) {
  const {
    status, saving, disableConfirmationOpen, recoveryOpen, protectionSwitchRef,
    toggleProtection,
  } = model;
  return (
    <section className="rounded-2xl border border-terminal-border bg-terminal-panel-2/40 p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              "mt-0.5 rounded-xl p-2",
              status?.enabled
                ? "bg-bull/10 text-bull"
                : "bg-terminal-hover text-ink-muted",
            )}
          >
            {status?.enabled ? (
              <ShieldCheck size={19} />
            ) : (
              <ShieldOff size={19} />
            )}
          </span>
          <div>
            <strong className="block text-sm text-ink">
              Require trade password
            </strong>
            <p
              id="trade-security-state-description"
              className="mt-1 text-xs leading-5 text-ink-muted"
            >
              {status?.enabled
                ? status.unlocked
                  ? "Unlocked for this browser session and its tabs."
                  : "The first live trade in this browser asks for the password."
                : "Orders continue without a second password."}
            </p>
          </div>
        </div>
        <button
          ref={protectionSwitchRef}
          type="button"
          role="switch"
          aria-checked={status?.enabled ?? false}
          aria-label="Require trade password"
          aria-describedby="trade-security-state-description"
          aria-expanded={
            status?.enabled
              ? disableConfirmationOpen || recoveryOpen
              : undefined
          }
          aria-controls={
            recoveryOpen
              ? "trade-password-recovery-form"
              : disableConfirmationOpen
              ? "disable-trade-password-form"
              : undefined
          }
          disabled={!status || saving || recoveryOpen}
          onClick={toggleProtection}
          className={cn(
            "relative h-7 w-12 shrink-0 rounded-full border transition-colors focus-ring disabled:opacity-50",
            status?.enabled
              ? "border-brand bg-brand"
              : "border-terminal-border-strong bg-terminal-panel",
          )}
        >
          <span
            className={cn(
              "absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform",
              status?.enabled ? "translate-x-5" : "translate-x-0",
            )}
          />
        </button>
      </div>
    </section>
  );
}

export function DisableForm({ model }: { model: SecurityModel }) {
  const {
    saving, settingsError, disablePassword, setDisablePassword, showDisablePassword,
    setShowDisablePassword, disablePasswordInputRef, openRecovery, submitDisableProtection,
    cancelDisableConfirmation,
  } = model;
  return (
    <form
      id="disable-trade-password-form"
      className="space-y-4 rounded-2xl border border-bear/25 bg-bear/5 p-4"
      onSubmit={(event) => void submitDisableProtection(event)}
    >
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-bear/10 p-2 text-bear">
          <ShieldOff size={18} />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Confirm turning off protection
          </h3>
          <p
            id="disable-trade-password-description"
            className="mt-1 text-xs leading-5 text-ink-muted"
          >
            Enter your current trade password to turn off protection
            for live orders and execution actions.
          </p>
        </div>
      </div>
      <div>
        <label
          htmlFor="disable-trade-password"
          className="mb-1.5 block text-xs font-semibold text-ink-muted"
        >
          Current trade password
        </label>
        <div className="relative">
          <input
            ref={disablePasswordInputRef}
            id="disable-trade-password"
            type={showDisablePassword ? "text" : "password"}
            autoComplete="current-password"
            maxLength={512}
            value={disablePassword}
            onChange={(event) =>
              setDisablePassword(event.target.value)
            }
            aria-invalid={settingsError.length > 0}
            aria-describedby={
              settingsError
                ? "disable-trade-password-description trade-security-settings-error"
                : "disable-trade-password-description"
            }
            className={inputClass}
          />
          <PasswordVisibilityButton
            visible={showDisablePassword}
            onClick={() =>
              setShowDisablePassword((value) => !value)
            }
          />
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={openRecovery}
          className="mt-1 min-h-9 rounded-lg px-2 text-xs font-semibold text-brand hover:bg-brand/10 disabled:opacity-50 focus-ring"
        >
          Forgot trade password?
        </button>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={cancelDisableConfirmation}
          className="min-h-10 rounded-xl border border-terminal-border-strong px-4 text-sm font-semibold text-ink hover:bg-terminal-hover disabled:opacity-50 focus-ring"
        >
          Keep protection on
        </button>
        <button
          type="submit"
          disabled={saving || disablePassword.length === 0}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-bear px-4 text-sm font-semibold text-white hover:bg-bear/90 disabled:opacity-50 focus-ring"
        >
          {saving && <LoaderCircle size={15} className="animate-spin" />}
          Turn off protection
        </button>
      </div>
    </form>
  );
}

export function PasswordForm({ model }: { model: SecurityModel }) {
  const {
    status, saving, settingsError, newPassword, confirmPassword, currentPassword,
    setCurrentPassword, showCurrentPassword, setShowCurrentPassword, currentPasswordInputRef,
    lockSession, openRecovery, submitPasswordChange,
  } = model;
  return (
    <>
      {status?.enabled && status.unlocked && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void lockSession()}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-terminal-border-strong px-4 text-sm font-semibold text-ink hover:bg-terminal-hover disabled:opacity-50 focus-ring"
        >
          <ShieldOff size={15} />
          Lock this browser now
        </button>
      )}

      <form
        id="trade-password-settings-form"
        className="space-y-3"
        onSubmit={(event) => void submitPasswordChange(event)}
      >
        {status?.configured && status.enabled && (
          <div>
            <label
              htmlFor="current-trade-password"
              className="mb-1.5 block text-xs font-semibold text-ink-muted"
            >
              Current trade password
            </label>
            <div className="relative">
              <input
                ref={currentPasswordInputRef}
                id="current-trade-password"
                type={showCurrentPassword ? "text" : "password"}
                autoComplete="current-password"
                maxLength={512}
                value={currentPassword}
                onChange={(event) =>
                  setCurrentPassword(event.target.value)
                }
                aria-invalid={settingsError.length > 0}
                aria-describedby={
                  settingsError
                    ? "trade-security-settings-error"
                    : undefined
                }
                className={inputClass}
              />
              <PasswordVisibilityButton
                visible={showCurrentPassword}
                onClick={() =>
                  setShowCurrentPassword((value) => !value)
                }
              />
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={openRecovery}
              className="mt-1 min-h-9 rounded-lg px-2 text-xs font-semibold text-brand hover:bg-brand/10 disabled:opacity-50 focus-ring"
            >
              Forgot trade password?
            </button>
          </div>
        )}
        <NewPasswordFields model={model} />
        <button
          type="submit"
          disabled={
            !status ||
            saving ||
            newPassword.length === 0 ||
            confirmPassword.length === 0 ||
            (status.configured &&
              status.enabled &&
              currentPassword.length === 0)
          }
          className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-(--accent-contrast) hover:bg-brand-hover disabled:opacity-50 focus-ring"
        >
          {saving ? (
            <LoaderCircle size={15} className="animate-spin" />
          ) : (
            <KeyRound size={15} />
          )}
          {status?.configured
            ? "Update password"
            : "Set password and enable"}
        </button>
      </form>
    </>
  );
}

function NewPasswordFields({ model }: { model: SecurityModel }) {
  const {
    status, settingsError, newPassword, setNewPassword, confirmPassword, setConfirmPassword,
    showNewPassword, setShowNewPassword,
  } = model;
  return (
    <>
      <div>
        <label
          htmlFor="new-trade-password"
          className="mb-1.5 block text-xs font-semibold text-ink-muted"
        >
          {status?.configured
            ? "New trade password"
            : "Trade password"}
        </label>
        <div className="relative">
          <input
            id="new-trade-password"
            type={showNewPassword ? "text" : "password"}
            autoComplete="new-password"
            minLength={8}
            maxLength={512}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            aria-invalid={settingsError.length > 0}
            aria-describedby={
              settingsError
                ? "trade-password-guidance trade-security-settings-error"
                : "trade-password-guidance"
            }
            className={inputClass}
          />
          <PasswordVisibilityButton
            visible={showNewPassword}
            onClick={() =>
              setShowNewPassword((value) => !value)
            }
          />
        </div>
      </div>
      <div>
        <label
          htmlFor="confirm-trade-password"
          className="mb-1.5 block text-xs font-semibold text-ink-muted"
        >
          Confirm trade password
        </label>
        <input
          id="confirm-trade-password"
          type={showNewPassword ? "text" : "password"}
          autoComplete="new-password"
          minLength={8}
          maxLength={512}
          value={confirmPassword}
          onChange={(event) =>
            setConfirmPassword(event.target.value)
          }
          aria-invalid={settingsError.length > 0}
          aria-describedby={
            settingsError
              ? "trade-password-guidance trade-security-settings-error"
              : "trade-password-guidance"
          }
          className={inputClass}
        />
      </div>
      <p
        id="trade-password-guidance"
        className="text-xs leading-4 text-ink-faint"
      >
        Use 8-128 characters. Spaces and password-manager paste are
        supported. The password is never saved in this browser.
      </p>
    </>
  );
}
