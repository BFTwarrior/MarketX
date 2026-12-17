"use client";

import { LoaderCircle } from "lucide-react";
import { PlatformContentDialog } from "@/components/ui/PlatformDialog";
import { TradePasswordApprovalDialog } from "./TradePasswordApprovalDialog";
import { useTradeSecurity } from "./useTradeSecurity";
import { RecoveryForm } from "./TradeRecoveryForm";
import { SecuritySwitch, DisableForm, PasswordForm } from "./TradeProtectionForms";

export function TradeSecurityDialog() {
  const model = useTradeSecurity();
  const {
    isGuest, settingsOpen, status, loading, saving, settingsError, settingsNotice,
    disableConfirmationOpen, recoveryOpen, prompt, promptPassword, setPromptPassword,
    showPromptPassword, setShowPromptPassword, promptInputRef, settlePrompt, dismissSettings,
  } = model;
  return (
    <>
      <PlatformContentDialog
        open={settingsOpen}
        onClose={dismissSettings}
        title="Trade security"
        description="Optional second password for live orders and execution actions."
        closeLabel={
          recoveryOpen
            ? "Back to trade security"
            : disableConfirmationOpen
              ? "Cancel turning off protection"
              : "Close"
        }
        footer={
          <button
            type="button"
            disabled={saving}
            onClick={dismissSettings}
            className="min-h-10 rounded-xl border border-terminal-border-strong px-4 text-sm font-semibold text-ink hover:bg-terminal-hover disabled:opacity-60 focus-ring"
          >
            {recoveryOpen ? "Back" : disableConfirmationOpen ? "Cancel" : "Close"}
          </button>
        }
      >
        {loading ? (
          <div className="flex min-h-40 items-center justify-center text-ink-muted">
            <LoaderCircle size={22} className="animate-spin" />
          </div>
        ) : (
          <div className="space-y-4">
            <SecuritySwitch model={model} />

            {isGuest ? (
              <p className="rounded-2xl border border-terminal-border bg-terminal-panel-2/40 p-4 text-sm leading-6 text-ink-muted" role="status">
                访客工作区不使用账号邮箱验证来创建或恢复交易密码。已有交易授权、外部连接和风控规则保持原样，不会因免登录而放宽。
              </p>
            ) : recoveryOpen ? (
              <RecoveryForm model={model} />
            ) : disableConfirmationOpen ? (
              <DisableForm model={model} />
            ) : (
              <PasswordForm model={model} />
            )}

            {settingsError && (
              <p
                id="trade-security-settings-error"
                role="alert"
                className="rounded-xl border border-bear/25 bg-bear/10 px-3 py-2 text-xs leading-5 text-bear"
              >
                {settingsError}
              </p>
            )}
            {settingsNotice && (
              <p
                id="trade-security-settings-notice"
                role="status"
                aria-live="polite"
                className="rounded-xl border border-bull/25 bg-bull/10 px-3 py-2 text-xs leading-5 text-bull"
              >
                {settingsNotice}
              </p>
            )}
          </div>
        )}
      </PlatformContentDialog>

      <TradePasswordApprovalDialog
        prompt={prompt}
        promptPassword={promptPassword}
        showPassword={showPromptPassword}
        promptInputRef={promptInputRef}
        onPasswordChange={setPromptPassword}
        onVisibilityToggle={() =>
          setShowPromptPassword((value) => !value)
        }
        onSettle={settlePrompt}
      />
    </>
  );
}
