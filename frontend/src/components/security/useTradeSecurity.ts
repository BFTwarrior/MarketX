"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useAtomValue } from "jotai";
import { errorMessage, isApiError } from "@/services/api/errors";
import { authUserAtom } from "@/store/authStore";
import {
  configureTradeSecurity, getTradeSecurityStatus, lockTradeSession,
  registerTradePasswordPrompt, type   TradePasswordRecoveryChallenge,
  type TradeSecurityStatus,
} from "@/services/security/tradePassword";
import { validTradePasswordLength } from "./tradeSecurityStyles";
import type { TradePasswordPrompt } from "./TradePasswordApprovalDialog";
import { recoveryActions, recoverySubmission } from "./tradeRecoveryActions";

function useSecurityFields() {
  const user = useAtomValue(authUserAtom);
  const isGuest = user?.isGuest ?? true;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [status, setStatus] = useState<TradeSecurityStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [settingsNotice, setSettingsNotice] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [disableConfirmationOpen, setDisableConfirmationOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState("");
  const [showDisablePassword, setShowDisablePassword] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryChallenge, setRecoveryChallenge] =
    useState<TradePasswordRecoveryChallenge | null>(null);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState("");
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false);
  const currentPasswordInputRef = useRef<HTMLInputElement>(null);
  const disablePasswordInputRef = useRef<HTMLInputElement>(null);
  const recoveryCodeInputRef = useRef<HTMLInputElement>(null);
  const recoverySendButtonRef = useRef<HTMLButtonElement>(null);
  const protectionSwitchRef = useRef<HTMLButtonElement>(null);
  return {
    user, isGuest, settingsOpen, setSettingsOpen, status, setStatus, loading, setLoading,
    saving, setSaving, settingsError, setSettingsError, settingsNotice, setSettingsNotice,
    newPassword, setNewPassword, confirmPassword, setConfirmPassword, currentPassword,
    setCurrentPassword, showNewPassword, setShowNewPassword, showCurrentPassword,
    setShowCurrentPassword, disableConfirmationOpen, setDisableConfirmationOpen,
    disablePassword, setDisablePassword, showDisablePassword, setShowDisablePassword,
    recoveryOpen, setRecoveryOpen, recoveryChallenge, setRecoveryChallenge, recoveryCode,
    setRecoveryCode, recoveryPassword, setRecoveryPassword, recoveryConfirmPassword,
    setRecoveryConfirmPassword, showRecoveryPassword, setShowRecoveryPassword,
    currentPasswordInputRef, disablePasswordInputRef, recoveryCodeInputRef,
    recoverySendButtonRef, protectionSwitchRef,
  };
}

export type Fields = ReturnType<typeof useSecurityFields>;

function useApprovalPrompt() {
  const [prompt, setPrompt] = useState<TradePasswordPrompt | null>(null);
  const [promptPassword, setPromptPassword] = useState("");
  const [showPromptPassword, setShowPromptPassword] = useState(false);
  const promptRef = useRef<TradePasswordPrompt | null>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);
  const requestPassword = useCallback((error?: string) => {
    return new Promise<string | null>((resolve) => {
      promptRef.current?.resolve(null);
      const request = { error, resolve };
      promptRef.current = request;
      setPromptPassword("");
      setShowPromptPassword(false);
      setPrompt(request);
    });
  }, []);

  const settlePrompt = useCallback((password: string | null) => {
    const current = promptRef.current;
    promptRef.current = null;
    setPrompt(null);
    setPromptPassword("");
    setShowPromptPassword(false);
    current?.resolve(password);
  }, []);

  useEffect(() => {
    registerTradePasswordPrompt(requestPassword);
    return () => {
      registerTradePasswordPrompt(null);
      promptRef.current?.resolve(null);
      promptRef.current = null;
    };
  }, [requestPassword]);

  useEffect(() => {
    if (!prompt) return;
    const frame = requestAnimationFrame(() => promptInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [prompt]);

  return {
    prompt, promptPassword, setPromptPassword, showPromptPassword, setShowPromptPassword,
    promptInputRef, settlePrompt,
  };
}

function useSecurityEffects(state: Fields) {
  const {
    settingsOpen, setSettingsOpen, setStatus, setLoading, setSettingsError, setSettingsNotice,
    setNewPassword, setConfirmPassword, setCurrentPassword, setShowNewPassword,
    setShowCurrentPassword, disableConfirmationOpen, setDisableConfirmationOpen,
    setDisablePassword, setShowDisablePassword, recoveryOpen, setRecoveryOpen,
    recoveryChallenge, setRecoveryChallenge, setRecoveryCode, setRecoveryPassword,
    setRecoveryConfirmPassword, setShowRecoveryPassword, disablePasswordInputRef,
    recoveryCodeInputRef, recoverySendButtonRef,
  } = state;
  useEffect(() => {
    const open = () => setSettingsOpen(true);
    window.addEventListener("trade-security-settings-open", open);
    return () => window.removeEventListener("trade-security-settings-open", open);
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    setLoading(true);
    setSettingsError("");
    setSettingsNotice("");
    setNewPassword("");
    setConfirmPassword("");
    setCurrentPassword("");
    setShowNewPassword(false);
    setShowCurrentPassword(false);
    setDisableConfirmationOpen(false);
    setDisablePassword("");
    setShowDisablePassword(false);
    setRecoveryOpen(false);
    setRecoveryChallenge(null);
    setRecoveryCode("");
    setRecoveryPassword("");
    setRecoveryConfirmPassword("");
    setShowRecoveryPassword(false);
    void getTradeSecurityStatus()
      .then(setStatus)
      .catch((error) =>
        setSettingsError(errorMessage(error, "Could not load trade security.")),
      )
      .finally(() => setLoading(false));
  }, [settingsOpen]);

  useEffect(() => {
    if (!disableConfirmationOpen) return;
    const frame = requestAnimationFrame(() =>
      disablePasswordInputRef.current?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [disableConfirmationOpen]);

  useEffect(() => {
    if (!recoveryOpen) return;
    const frame = requestAnimationFrame(() => {
      if (recoveryChallenge) {
        recoveryCodeInputRef.current?.focus();
      } else {
        recoverySendButtonRef.current?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [recoveryChallenge, recoveryOpen]);

}

function useProtection(state: Fields) {
  const {
    isGuest, status, setStatus, saving, setSaving, setSettingsError, setSettingsNotice,
    newPassword, setNewPassword, confirmPassword, setConfirmPassword, currentPassword,
    setCurrentPassword, setShowNewPassword, setShowCurrentPassword, disableConfirmationOpen,
    setDisableConfirmationOpen, setDisablePassword, setShowDisablePassword,
    protectionSwitchRef,
  } = state;
  const saveConfiguration = useCallback(
    async (configuration: {
      enabled: boolean;
      password?: string;
      currentPassword?: string;
    }): Promise<boolean> => {
      setSaving(true);
      setSettingsError("");
      setSettingsNotice("");
      try {
        if (isGuest) {
          throw new Error("访客工作区无法使用账户身份验证来更改交易安全设置；外部交易授权和风控仍保持启用。");
        }
        const idToken = "";
        if (!idToken) throw new Error("External identity proof is unavailable.");
        const next = await configureTradeSecurity({
          ...configuration,
          idToken,
        });
        setStatus(next);
        setNewPassword("");
        setConfirmPassword("");
        setCurrentPassword("");
        setDisablePassword("");
        setShowNewPassword(false);
        setShowCurrentPassword(false);
        setShowDisablePassword(false);
        return true;
      } catch (error) {
        if (isApiError(error) && error.status === 403) {
          setSettingsError("Incorrect trade password. Please try again.");
        } else if (isApiError(error) && error.status === 428) {
          setSettingsError("Enter your current trade password.");
        } else {
          setSettingsError(
            errorMessage(error, "Could not update trade security."),
          );
        }
        return false;
      } finally {
        setSaving(false);
      }
    },
    [isGuest],
  );

  const validateNewPassword = () => {
    if (!validTradePasswordLength(newPassword)) {
      setSettingsError("Use 8-128 characters for the trade password.");
      return false;
    }
    if (newPassword !== confirmPassword) {
      setSettingsError("The password confirmation does not match.");
      return false;
    }
    return true;
  };

  const toggleProtection = () => {
    if (!status || saving) return;
    if (status.enabled) {
      if (disableConfirmationOpen) {
        cancelDisableConfirmation();
        return;
      }
      setSettingsError("");
      setCurrentPassword("");
      setShowCurrentPassword(false);
      setDisablePassword("");
      setShowDisablePassword(false);
      setDisableConfirmationOpen(true);
      return;
    }
    const nextEnabled = !status.enabled;
    if (nextEnabled && !status.configured) {
      if (!validateNewPassword()) return;
      void saveConfiguration({ enabled: true, password: newPassword });
      return;
    }
    void saveConfiguration({ enabled: nextEnabled });
  };

  const lockSession = async () => {
    setSaving(true);
    setSettingsError("");
    try {
      await lockTradeSession();
      setStatus((current) =>
        current ? { ...current, unlocked: false } : current,
      );
    } catch (error) {
      setSettingsError(errorMessage(error, "Could not lock this trade session."));
    } finally {
      setSaving(false);
    }
  };

  function cancelDisableConfirmation() {
    if (saving) return;
    setDisableConfirmationOpen(false);
    setDisablePassword("");
    setShowDisablePassword(false);
    setSettingsError("");
    setSettingsNotice("");
    requestAnimationFrame(() => protectionSwitchRef.current?.focus());
  }

  return {
    saveConfiguration, validateNewPassword, toggleProtection, lockSession,
    cancelDisableConfirmation,
  };
}

function settingsActions(
  state: Fields,
  protection: ReturnType<typeof useProtection>,
  recovery: ReturnType<typeof recoveryActions>,
) {
  const { saveConfiguration, validateNewPassword, cancelDisableConfirmation } = protection;
  const { clearRecoverySecrets, cancelRecovery } = recovery;
  const {
    setSettingsOpen, status, saving, setSettingsError, setSettingsNotice, newPassword,
    setNewPassword, setConfirmPassword, currentPassword, setCurrentPassword,
    setShowNewPassword, setShowCurrentPassword, disableConfirmationOpen,
    setDisableConfirmationOpen, disablePassword, setDisablePassword, setShowDisablePassword,
    recoveryOpen, setRecoveryOpen, setRecoveryChallenge, currentPasswordInputRef,
    disablePasswordInputRef, protectionSwitchRef,
  } = state;
  const submitPasswordChange = async (event: FormEvent) => {
    event.preventDefault();
    if (!status || !validateNewPassword()) return;
    const requiresCurrentPassword = status.enabled && status.configured;
    if (requiresCurrentPassword && currentPassword.length === 0) {
      setSettingsError("Enter your current trade password.");
      currentPasswordInputRef.current?.focus();
      return;
    }
    const saved = await saveConfiguration({
      enabled: status.configured ? status.enabled : true,
      password: newPassword,
      currentPassword: currentPassword || undefined,
    });
    if (!saved && requiresCurrentPassword) {
      setCurrentPassword("");
      setShowCurrentPassword(false);
      requestAnimationFrame(() => currentPasswordInputRef.current?.focus());
    }
  };

  const submitDisableProtection = async (event: FormEvent) => {
    event.preventDefault();
    if (!disablePassword) {
      setSettingsError("Enter your current trade password.");
      disablePasswordInputRef.current?.focus();
      return;
    }
    const saved = await saveConfiguration({
      enabled: false,
      currentPassword: disablePassword,
    });
    setDisablePassword("");
    if (saved) {
      setDisableConfirmationOpen(false);
      requestAnimationFrame(() => protectionSwitchRef.current?.focus());
    } else {
      setShowDisablePassword(false);
      requestAnimationFrame(() => disablePasswordInputRef.current?.focus());
    }
  };

  const closeSettings = () => {
    if (saving) return;
    setSettingsOpen(false);
    setSettingsError("");
    setSettingsNotice("");
    setNewPassword("");
    setConfirmPassword("");
    setCurrentPassword("");
    setShowNewPassword(false);
    setShowCurrentPassword(false);
    setDisableConfirmationOpen(false);
    setDisablePassword("");
    setShowDisablePassword(false);
    setRecoveryOpen(false);
    setRecoveryChallenge(null);
    clearRecoverySecrets();
  };

  const dismissSettings = () => {
    if (recoveryOpen) {
      cancelRecovery();
      return;
    }
    if (disableConfirmationOpen) {
      cancelDisableConfirmation();
      return;
    }
    closeSettings();
  };

  return { submitPasswordChange, submitDisableProtection, closeSettings, dismissSettings };
}

export function useTradeSecurity() {
  const state = useSecurityFields();
  const approval = useApprovalPrompt();
  useSecurityEffects(state);
  const protection = useProtection(state);
  const recovery = recoveryActions(state);
  const settings = settingsActions(state, protection, recovery);
  const submitRecovery = recoverySubmission(state, recovery.clearRecoverySecrets);
  return { ...state, ...approval, ...protection, ...recovery, ...settings, submitRecovery };
}

export type SecurityModel = ReturnType<typeof useTradeSecurity>;
