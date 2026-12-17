"use client";

import { Smile, X } from "lucide-react";
import { useAtom } from "jotai";
import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDialogLifecycle } from "@/components/ui/PlatformDialog";
import promptStyles from "@/components/ui/LayoutNamePrompt.module.css";
import { useI18n } from "@/hooks/useI18n";
import type { BackendLayout } from "@/services/api/resources/layoutsApi";
import { atomWithStorage } from "jotai/utils";
import { EmojiPickerPopover } from "./EmojiPickerPopover";
import { normalizeEmojiRecents, pushEmojiRecent, type EmojiPickerSelection } from "@/types/emojiCatalog";
import { layoutPreferenceKey } from "./layoutPreferenceKey";

const layoutEmojiRecentsAtom = atomWithStorage<EmojiPickerSelection[]>(
  layoutPreferenceKey("layout-name-emoji-recents"),
  [],
);

function useRenameForm(layout: BackendLayout, onCancel: () => void) {
  const { language, t } = useI18n();
  const titleId = useId();
  const inputId = useId();
  const pickerId = useId();
  const dialogRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(layout.name);
  const [emoji, setEmoji] = useState(layout.state.layoutNameEmoji);
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recents, setRecents] = useAtom(layoutEmojiRecentsAtom);
  const closePicker = () => {
    setPicker(false);
    triggerRef.current?.focus();
  };
  const applyEmoji = (value?: string) => {
    setEmoji(value);
    setPicker(false);
    inputRef.current?.focus();
  };
  useDialogLifecycle(
    () => {
      if (picker) closePicker();
      else if (!saving) onCancel();
    },
    inputRef,
    dialogRef,
  );

  return {
    language,
    t,
    titleId,
    inputId,
    pickerId,
    dialogRef,
    inputRef,
    triggerRef,
    emojiRef,
    name,
    setName,
    emoji,
    picker,
    setPicker,
    saving,
    setSaving,
    recents,
    setRecents,
    applyEmoji,
  };
}

export function LayoutRenameDialog({
  layout,
  onCancel,
  onRename,
}: {
  layout: BackendLayout;
  onCancel: () => void;
  onRename: (name: string, emoji?: string) => Promise<void>;
}) {
  const form = useRenameForm(layout, onCancel);
  const {
    t,
    dialogRef,
    inputRef,
    emojiRef,
    name,
    setName,
    emoji,
    picker,
    setPicker,
    saving,
    setSaving,
    titleId,
    inputId,
  } = form;
  return createPortal(
    <div
      className={promptStyles.renameOverlay}
      data-chart-ui
      data-platform-dialog
      role="presentation"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !saving) onCancel();
      }}
    >
      <form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${promptStyles.dialog} ${promptStyles.renameDialog}`}
        onPointerDown={(event) => {
          event.stopPropagation();
          if (picker && !emojiRef.current?.contains(event.target as Node)) setPicker(false);
        }}
        onKeyDown={(event) => event.stopPropagation()}
        onSubmit={async (event) => {
          event.preventDefault();
          const trimmedName = name.trim();
          if (!trimmedName || saving) return;
          setSaving(true);
          try {
            await onRename(trimmedName, emoji);
          } finally {
            setSaving(false);
          }
        }}
      >
        <header className={promptStyles.header}>
          <h2 id={titleId} className={promptStyles.title}>
            {t("savedLayout.renameTitle")}
          </h2>
        </header>
        <button
          type="button"
          aria-label={t("common.close")}
          className={promptStyles.close}
          disabled={saving}
          onClick={onCancel}
        >
          <X size={26} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <label htmlFor={inputId} className={promptStyles.label}>
          {t("savedLayout.newName")}
        </label>
        <div className={promptStyles.emojiInput}>
          <LayoutEmojiInput form={form} />
          <input
            id={inputId}
            ref={inputRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={saving}
          />
        </div>
        <footer className={promptStyles.footer}>
          <button type="button" onClick={onCancel} disabled={saving}>
            {t("common.cancel")}
          </button>
          <button type="submit" className={promptStyles.primary} disabled={!name.trim() || saving}>
            {t("savedLayout.renameConfirm")}
          </button>
        </footer>
      </form>
    </div>,
    document.body,
  );
}

function LayoutEmojiInput({ form }: { form: ReturnType<typeof useRenameForm> }) {
  const {
    t,
    emojiRef,
    triggerRef,
    picker,
    pickerId,
    emoji,
    setPicker,
    saving,
    language,
    recents,
    applyEmoji,
    setRecents,
  } = form;
  return (
    <div ref={emojiRef} className={promptStyles.emojiAnchor}>
      <button
        type="button"
        ref={triggerRef}
        className={promptStyles.emojiTrigger}
        aria-expanded={picker}
        aria-controls={picker ? pickerId : undefined}
        aria-label={t(emoji ? "savedLayout.changeEmoji" : "savedLayout.addEmoji")}
        onClick={() => setPicker((value) => !value)}
        disabled={saving}
      >
        {emoji || <Smile size={18} strokeWidth={1.5} aria-hidden="true" />}
      </button>
      {picker && (
        <div id={pickerId} className={promptStyles.emojiPicker}>
          <EmojiPickerPopover
            language={language}
            selection={{ kind: "emoji", value: emoji ?? "" }}
            recents={normalizeEmojiRecents(recents)}
            layoutMode={{ clearLabel: t("savedLayout.removeEmoji"), onClear: () => applyEmoji() }}
            onSelect={(item) => {
              applyEmoji(item.value);
              setRecents((items) => pushEmojiRecent(normalizeEmojiRecents(items), item));
            }}
          />
        </div>
      )}
    </div>
  );
}
