"use client";


import { PlatformContentDialog } from "@/components/ui/PlatformDialog";
import { inputClass } from "./tradeSecurityStyles";
import { PasswordVisibilityButton } from "./PasswordVisibilityButton";

export interface TradePasswordPrompt {
  error?: string;
  resolve: (password: string | null) => void;
}

export function TradePasswordApprovalDialog({
  prompt,
  promptPassword,
  showPassword,
  promptInputRef,
  onPasswordChange,
  onVisibilityToggle,
  onSettle,
}: {
  prompt: TradePasswordPrompt | null;
  promptPassword: string;
  showPassword: boolean;
  promptInputRef: React.RefObject<HTMLInputElement | null>;
  onPasswordChange: (value: string) => void;
  onVisibilityToggle: () => void;
  onSettle: (password: string | null) => void;
}) {
  return (
    <PlatformContentDialog
      open={prompt !== null}
      onClose={() => onSettle(null)}
      title="Approve trade"
      description="Enter once to unlock live trading for this browser session."
      footer={
        <>
          <button
            type="button"
            onClick={() => onSettle(null)}
            className="min-h-10 rounded-xl border border-terminal-border-strong px-4 text-sm font-semibold text-ink hover:bg-terminal-hover focus-ring"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="trade-password-approval-form"
            disabled={promptPassword.length === 0}
            className="min-h-10 rounded-xl bg-brand px-4 text-sm font-semibold text-(--accent-contrast) hover:bg-brand-hover disabled:opacity-50 focus-ring"
          >
            Approve
          </button>
        </>
      }
    >
      <form
        id="trade-password-approval-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (promptPassword) onSettle(promptPassword);
        }}
      >
        <label
          htmlFor="trade-password-approval"
          className="block text-xs font-semibold text-ink-muted"
        >
          Trade password
        </label>
        <div className="relative">
          <input
            ref={promptInputRef}
            id="trade-password-approval"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            maxLength={512}
            value={promptPassword}
            onChange={(event) => onPasswordChange(event.target.value)}
            aria-invalid={Boolean(prompt?.error)}
            aria-describedby={
              prompt?.error ? "trade-password-approval-error" : undefined
            }
            className={inputClass}
          />
          <PasswordVisibilityButton
            visible={showPassword}
            onClick={onVisibilityToggle}
          />
        </div>
        {prompt?.error && (
          <p
            id="trade-password-approval-error"
            role="alert"
            className="text-xs font-medium text-bear"
          >
            {prompt.error}
          </p>
        )}
      </form>
    </PlatformContentDialog>
  );
}
