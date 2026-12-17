"use client";

import { type FormEvent } from "react";
import { errorMessage, isApiError } from "@/services/api/errors";
import { confirmTradePasswordRecovery, requestTradePasswordRecovery } from "@/services/security/tradePassword";
import { validTradePasswordLength } from "./tradeSecurityStyles";
import type { Fields } from "./useTradeSecurity";

export function recoveryActions(state: Fields) {
  const {
    isGuest, saving, setSaving, setSettingsError, setSettingsNotice, setCurrentPassword,
    setShowCurrentPassword, setDisableConfirmationOpen, setDisablePassword,
    setShowDisablePassword, setRecoveryOpen, setRecoveryChallenge, setRecoveryCode,
    setRecoveryPassword, setRecoveryConfirmPassword, setShowRecoveryPassword,
    currentPasswordInputRef,
  } = state;
  const clearRecoverySecrets = () => {
    setRecoveryCode("");
    setRecoveryPassword("");
    setRecoveryConfirmPassword("");
    setShowRecoveryPassword(false);
  };

  const openRecovery = () => {
    if (saving) return;
    setSettingsError("");
    setSettingsNotice("");
    setCurrentPassword("");
    setDisablePassword("");
    setShowCurrentPassword(false);
    setShowDisablePassword(false);
    setDisableConfirmationOpen(false);
    setRecoveryChallenge(null);
    clearRecoverySecrets();
    setRecoveryOpen(true);
  };

  const cancelRecovery = () => {
    if (saving) return;
    setRecoveryOpen(false);
    setRecoveryChallenge(null);
    clearRecoverySecrets();
    setSettingsError("");
    requestAnimationFrame(() => currentPasswordInputRef.current?.focus());
  };

  const sendRecoveryCode = async () => {
    setSaving(true);
    setSettingsError("");
    setSettingsNotice("");
    clearRecoverySecrets();
    try {
      if (isGuest) {
        throw new Error("访客工作区不提供基于账号邮箱的交易密码恢复；请保留现有交易凭据。");
      }
      const idToken = "";
      if (!idToken) throw new Error("External identity proof is unavailable.");
      const challenge = await requestTradePasswordRecovery({ idToken });
      setRecoveryChallenge(challenge);
    } catch (error) {
      if (isApiError(error) && error.status === 429) {
        setSettingsError("Please wait before requesting another code.");
      } else {
        setSettingsError(
          errorMessage(error, "Could not send the confirmation code."),
        );
      }
    } finally {
      setSaving(false);
    }
  };

  return { openRecovery, cancelRecovery, sendRecoveryCode, clearRecoverySecrets };
}

export function recoverySubmission(state: Fields, clearRecoverySecrets: () => void) {
  const {
    isGuest, setStatus, setSaving, setSettingsError, setSettingsNotice, setRecoveryOpen,
    recoveryChallenge, setRecoveryChallenge, recoveryCode, setRecoveryCode, recoveryPassword,
    recoveryConfirmPassword, currentPasswordInputRef, recoveryCodeInputRef,
  } = state;
  const submitRecovery = async (event: FormEvent) => {
    event.preventDefault();
    if (!recoveryChallenge) return;
    if (!/^[0-9]{6}$/.test(recoveryCode)) {
      setSettingsError("Enter the 6-digit confirmation code.");
      recoveryCodeInputRef.current?.focus();
      return;
    }
    if (!validTradePasswordLength(recoveryPassword)) {
      setSettingsError("Use 8-128 characters for the trade password.");
      return;
    }
    if (recoveryPassword !== recoveryConfirmPassword) {
      setSettingsError("The password confirmation does not match.");
      return;
    }

    setSaving(true);
    setSettingsError("");
    setSettingsNotice("");
    try {
      if (isGuest) {
        throw new Error("访客工作区不提供基于账号邮箱的交易密码恢复；请保留现有交易凭据。");
      }
      const idToken = "";
      if (!idToken) throw new Error("External identity proof is unavailable.");
      const next = await confirmTradePasswordRecovery({
        idToken,
        code: recoveryCode,
        password: recoveryPassword,
      });
      setStatus(next);
      setRecoveryOpen(false);
      setRecoveryChallenge(null);
      clearRecoverySecrets();
      setSettingsNotice(
        "Trade password reset. All browser trade unlocks were revoked.",
      );
      requestAnimationFrame(() => currentPasswordInputRef.current?.focus());
    } catch (error) {
      setRecoveryCode("");
      if (isApiError(error) && error.status === 403) {
        setSettingsError("The confirmation code is incorrect.");
      } else if (isApiError(error) && error.status === 410) {
        setRecoveryChallenge(null);
        clearRecoverySecrets();
        setSettingsError("The confirmation code expired. Request a new code.");
      } else if (isApiError(error) && error.status === 429) {
        setRecoveryChallenge(null);
        clearRecoverySecrets();
        setSettingsError("Too many attempts. Request a new confirmation code.");
      } else {
        setSettingsError(errorMessage(error, "Could not reset the trade password."));
      }
      requestAnimationFrame(() => recoveryCodeInputRef.current?.focus());
    } finally {
      setSaving(false);
    }
  };

  return submitRecovery;
}
