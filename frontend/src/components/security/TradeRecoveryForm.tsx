"use client";

import { KeyRound, LoaderCircle, MailCheck } from "lucide-react";
import { inputClass } from "./tradeSecurityStyles";
import { PasswordVisibilityButton } from "./PasswordVisibilityButton";
import type { SecurityModel } from "./useTradeSecurity";

export function RecoveryForm({ model }: { model: SecurityModel }) {
  const { saving, recoveryChallenge, recoverySendButtonRef, sendRecoveryCode, submitRecovery } = model;
  return (
    <form
      id="trade-password-recovery-form"
      className="space-y-4 rounded-2xl border border-brand/25 bg-brand/5 p-4"
      onSubmit={(event) => void submitRecovery(event)}
    >
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-brand/10 p-2 text-brand">
          <MailCheck size={18} />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Reset trade password
          </h3>
          <p
            id="trade-password-recovery-description"
            className="mt-1 text-xs leading-5 text-ink-muted"
          >
            We will send a confirmation code to the verified email on
            your account. Protection stays on while you reset the password.
          </p>
        </div>
      </div>

      {!recoveryChallenge ? (
        <button
          ref={recoverySendButtonRef}
          type="button"
          disabled={saving}
          onClick={() => void sendRecoveryCode()}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-(--accent-contrast) hover:bg-brand-hover disabled:opacity-50 focus-ring"
        >
          {saving ? (
            <LoaderCircle size={15} className="animate-spin" />
          ) : (
            <MailCheck size={15} />
          )}
          Send confirmation code
        </button>
      ) : (
        <RecoveryFields model={model} />
      )}
    </form>
  );
}

function RecoveryFields({ model }: { model: SecurityModel }) {
  const {
    status, settingsError, recoveryChallenge, recoveryCode, setRecoveryCode, recoveryPassword,
    setRecoveryPassword, recoveryConfirmPassword, setRecoveryConfirmPassword,
    showRecoveryPassword, setShowRecoveryPassword, recoveryCodeInputRef,
  } = model;
  if (!recoveryChallenge) return null;
  return (
    <>
      <p
        role="status"
        aria-live="polite"
        className="rounded-xl border border-bull/25 bg-bull/10 px-3 py-2 text-xs leading-5 text-bull"
      >
        Sent to <strong>{recoveryChallenge.maskedEmail}</strong>.
      </p>
      <div>
        <label
          htmlFor="trade-password-recovery-code"
          className="mb-1.5 block text-xs font-semibold text-ink-muted"
        >
          Confirmation code
        </label>
        <input
          ref={recoveryCodeInputRef}
          id="trade-password-recovery-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          value={recoveryCode}
          onChange={(event) =>
            setRecoveryCode(event.target.value.replace(/\D/g, ""))
          }
          aria-invalid={settingsError.length > 0}
          aria-describedby="trade-password-recovery-description"
          className={`${inputClass} pr-3 text-center font-mono text-lg tracking-[0.35em]`}
        />
      </div>
      <div>
        <label
          htmlFor="recovery-trade-password"
          className="mb-1.5 block text-xs font-semibold text-ink-muted"
        >
          New trade password
        </label>
        <div className="relative">
          <input
            id="recovery-trade-password"
            type={showRecoveryPassword ? "text" : "password"}
            autoComplete="new-password"
            minLength={8}
            maxLength={512}
            value={recoveryPassword}
            onChange={(event) =>
              setRecoveryPassword(event.target.value)
            }
            aria-describedby="trade-password-recovery-guidance"
            className={inputClass}
          />
          <PasswordVisibilityButton
            visible={showRecoveryPassword}
            onClick={() =>
              setShowRecoveryPassword((value) => !value)
            }
          />
        </div>
      </div>
      <div>
        <label
          htmlFor="recovery-confirm-trade-password"
          className="mb-1.5 block text-xs font-semibold text-ink-muted"
        >
          Confirm trade password
        </label>
        <input
          id="recovery-confirm-trade-password"
          type={showRecoveryPassword ? "text" : "password"}
          autoComplete="new-password"
          minLength={8}
          maxLength={512}
          value={recoveryConfirmPassword}
          onChange={(event) =>
            setRecoveryConfirmPassword(event.target.value)
          }
          aria-describedby="trade-password-recovery-guidance"
          className={inputClass}
        />
      </div>
      <p
        id="trade-password-recovery-guidance"
        className="text-xs leading-4 text-ink-faint"
      >
        The code expires after 10 minutes. Your new password must
        contain 8-128 characters.
      </p>
      <RecoveryButtons model={model} />
    </>
  );
}

function RecoveryButtons({ model }: { model: SecurityModel }) {
  const { saving, recoveryCode, recoveryPassword, recoveryConfirmPassword, sendRecoveryCode } = model;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button
        type="button"
        disabled={saving}
        onClick={() => void sendRecoveryCode()}
        className="min-h-10 rounded-xl px-2 text-xs font-semibold text-brand hover:bg-brand/10 disabled:opacity-50 focus-ring"
      >
        Send another code
      </button>
      <button
        type="submit"
        disabled={
          saving ||
          recoveryCode.length !== 6 ||
          recoveryPassword.length === 0 ||
          recoveryConfirmPassword.length === 0
        }
        className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-(--accent-contrast) hover:bg-brand-hover disabled:opacity-50 focus-ring"
      >
        {saving ? (
          <LoaderCircle size={15} className="animate-spin" />
        ) : (
          <KeyRound size={15} />
        )}
        Reset password
      </button>
    </div>
  );
}
