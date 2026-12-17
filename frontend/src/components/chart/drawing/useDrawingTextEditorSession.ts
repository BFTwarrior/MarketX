"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DrawingTextEditorOptions } from "./useDrawingTextEditor";
import {
  TextEditSession,
  type TextEditOutcome,
} from "./interaction/TextEditSession";
import {
  CreateDrawingCommand,
  PropertyChangeCommand,
} from "./history/CommandManager";

type SessionOptions = Pick<
  DrawingTextEditorOptions,
  "symbol" | "addDrawing" | "removeDrawing" | "updateDrawing" | "execute" | "scheduleRedraw"
>;

export function useDrawingTextEditorSession(options: SessionOptions) {
  const [textEditSession, setTextEditSession] = useState<TextEditSession | null>(null);
  const textEditSessionRef = useRef(textEditSession);
  textEditSessionRef.current = textEditSession;

  const applyTextEditOutcome = useCallback(
    (outcome: TextEditOutcome) => {
      if (outcome.kind === "create") {
        options.removeDrawing(outcome.placeholderId);
        options.execute(
          new CreateDrawingCommand(options.addDrawing, options.removeDrawing, outcome.drawing),
        );
      } else if (outcome.kind === "update") {
        options.execute(
          new PropertyChangeCommand(
            options.updateDrawing,
            outcome.drawingId,
            { text: outcome.newText },
            { text: outcome.oldText },
          ),
        );
      } else if (outcome.kind === "cancel-create") {
        options.removeDrawing(outcome.placeholderId);
      }
      setTextEditSession(null);
      options.scheduleRedraw();
    },
    [
      options.addDrawing,
      options.execute,
      options.removeDrawing,
      options.scheduleRedraw,
      options.updateDrawing,
    ],
  );

  const commitTextEdit = useCallback(() => {
    const session = textEditSessionRef.current;
    if (!session) return false;
    applyTextEditOutcome(session.finish(session.draftText, false));
    return true;
  }, [applyTextEditOutcome]);
  const commitTextEditRef = useRef(commitTextEdit);
  commitTextEditRef.current = commitTextEdit;

  const previousSymbolRef = useRef(options.symbol);
  useEffect(() => {
    if (previousSymbolRef.current !== options.symbol && textEditSessionRef.current) {
      applyTextEditOutcome(textEditSessionRef.current.cancel());
    }
    previousSymbolRef.current = options.symbol;
  }, [applyTextEditOutcome, options.symbol]);

  useEffect(
    () => () => {
      const session = textEditSessionRef.current;
      if (session?.editorKind === "standalone") options.removeDrawing(session.drawingId);
    },
    [options.removeDrawing],
  );

  return {
    textEditSession,
    setTextEditSession,
    textEditSessionRef,
    applyTextEditOutcome,
    commitTextEdit,
    commitTextEditRef,
  };
}
