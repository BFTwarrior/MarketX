"use client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useI18n } from "@/hooks/useI18n";
import { resolveCenteredTextEditorPosition } from "./textEditorGeometry";

interface TextEditorProps {
  initialText: string;
  x: number;
  y: number;
  width?: number;
  angle?: number;
  offsetY?: number;
  fontSize?: number;
  fontWeight?: number;
  italic?: boolean;
  color?: string;
  textAlign?: "left" | "center" | "right";
  /** Text objects use a textarea so Enter inserts a newline; lines commit on blur. */
  multiline?: boolean;
  onSaveAction: (text: string) => void;
  onCancelAction: () => void;
  onDraftChangeAction?: (text: string) => void;
}

/**
 * Inline text editor rendered over the chart — TradingView-style.
 * Auto-focuses, selects all text, and handles Enter/Escape/blur.
 */
export function TextEditor({
  initialText,
  x,
  y,
  width = 160,
  angle = 0,
  offsetY = 0,
  fontSize = 13,
  fontWeight = 400,
  italic = false,
  color,
  textAlign = "center",
  multiline = false,
  onSaveAction,
  onCancelAction,
  onDraftChangeAction,
}: TextEditorProps) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const doneRef = useRef(false);
  const [text, setText] = useState(initialText);
  const [position, setPosition] = useState({ x, y });

  const updatePosition = useCallback(() => {
    const editor = inputRef.current;
    const viewport = editor?.offsetParent as HTMLElement | null;
    if (!editor || !viewport) {
      setPosition({ x, y });
      return;
    }
    const next = resolveCenteredTextEditorPosition({
      x,
      y,
      editorWidth: editor.offsetWidth,
      editorHeight: editor.offsetHeight,
      viewportWidth: viewport.clientWidth,
      viewportHeight: viewport.clientHeight,
      angleDegrees: angle,
      offsetY,
    });
    setPosition((current) =>
      current.x === next.x && current.y === next.y ? current : next,
    );
  }, [angle, offsetY, x, y]);

  useLayoutEffect(() => {
    updatePosition();
    const editor = inputRef.current;
    const viewport = editor?.offsetParent as HTMLElement | null;
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(updatePosition);
    if (editor) observer?.observe(editor);
    if (viewport) observer?.observe(viewport);
    window.addEventListener("resize", updatePosition);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updatePosition);
    };
  }, [updatePosition]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (initialText) el.select();
  }, [initialText]);

  useEffect(() => {
    setText(initialText);
    doneRef.current = false;
  }, [initialText]);

  const commit = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    const trimmed = text.trim();
    if (trimmed) onSaveAction(trimmed);
    else onCancelAction();
  }, [onCancelAction, onSaveAction, text]);

  const cancel = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCancelAction();
  }, [onCancelAction]);

  useEffect(() => {
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && inputRef.current?.contains(target)) return;
      commit();
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    return () => {
      document.removeEventListener(
        "pointerdown",
        handleOutsidePointerDown,
        true,
      );
    };
  }, [commit]);

  const handleChange = (next: string) => {
    setText(next);
    onDraftChangeAction?.(next);
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    } else if (event.key === "Enter" && (!multiline || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      commit();
    }
    event.stopPropagation();
  };
  const editorStyle = {
    left: position.x,
    top: position.y,
    width,
    height: Math.max(
      multiline ? 60 : 20,
      Math.ceil(fontSize * 1.4 * (multiline ? 3 : 1)),
    ),
    maxWidth: "calc(100% - 8px)",
    transform: `translate(-50%, -50%) rotate(${angle}deg)`,
    transformOrigin: "center",
    pointerEvents: "auto" as const,
    border: 0,
    borderRadius: 0,
    background: "transparent",
    boxShadow: "none",
    color,
    caretColor: color ?? "currentColor",
    fontFamily: "var(--font-sans)",
    fontSize,
    fontStyle: italic ? "italic" : "normal",
    fontWeight,
    lineHeight: 1.25,
    padding: 0,
    textAlign,
    WebkitAppearance: "none" as const,
    resize: "none" as const,
  };

  if (multiline) {
    return (
      <textarea
        ref={inputRef as React.RefObject<HTMLTextAreaElement>}
        data-chart-ui
        data-inline-text-editor
        aria-label={t("drawing.editText")}
        value={text}
        rows={3}
        onChange={(event) => handleChange(event.target.value)}
        onPointerDown={(event) => event.stopPropagation()}
        onKeyDown={handleKeyDown}
        onBlur={commit}
        className="absolute z-100 appearance-none border-0 bg-transparent p-0 text-ink outline-hidden shadow-none ring-0 placeholder:text-current placeholder:opacity-70 focus:border-transparent focus:bg-transparent focus:outline-hidden focus:ring-0"
        style={editorStyle}
        placeholder={t("drawing.addText")}
        spellCheck={false}
      />
    );
  }

  return (
    <input
      ref={inputRef as React.RefObject<HTMLInputElement>}
      data-chart-ui
      data-inline-text-editor
      type="text"
      aria-label={t("drawing.editText")}
      value={text}
      onChange={(event) => handleChange(event.target.value)}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={handleKeyDown}
      onBlur={commit}
      className="absolute z-100 appearance-none border-0 bg-transparent p-0 text-ink outline-hidden shadow-none ring-0 placeholder:text-current placeholder:opacity-70 focus:border-transparent focus:bg-transparent focus:outline-hidden focus:ring-0"
      style={editorStyle}
      placeholder={t("drawing.addText")}
      spellCheck={false}
    />
  );
}
