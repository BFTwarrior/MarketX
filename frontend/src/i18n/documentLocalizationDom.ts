"use client";
import { useEffect } from "react";
import type { AppLanguage } from "./localization";
import { translateDocumentText } from "./documentLocalizationText";

const ATTRIBUTE_NAMES = ["aria-label", "title", "placeholder"] as const;

const originalText = new WeakMap<Text, string>();

const originalAttributes = new WeakMap<Element, Map<string, string>>();

function localizeTextNode(node: Text, language: AppLanguage): void {
  const current = node.data;
  const core = current.trim();
  if (!core) return;
  const knownSource = originalText.get(node);
  const source = knownSource ?? current;
  const desired = translateDocumentText(language, source);
  if (desired !== current) {
    if (knownSource === undefined) originalText.set(node, source);
    node.data = desired;
  }
}

function localizeAttribute(
  element: Element,
  name: (typeof ATTRIBUTE_NAMES)[number],
  language: AppLanguage,
): void {
  const current = element.getAttribute(name);
  if (!current) return;
  let sources = originalAttributes.get(element);
  const knownSource = sources?.get(name);
  const source = knownSource ?? current;
  const translated = translateDocumentText(language, source);
  if (translated === current) return;
  if (!sources) {
    sources = new Map();
    originalAttributes.set(element, sources);
  }
  if (knownSource === undefined) sources.set(name, source);
  element.setAttribute(name, translated);
}

function localizeTree(root: Node, language: AppLanguage): void {
  if (root instanceof Text) {
    localizeTextNode(root, language);
    return;
  }
  if (!(root instanceof Element) && !(root instanceof Document)) return;
  if (root instanceof Element) {
    if (root.closest("[data-no-translate], pre, code, textarea, [contenteditable='true']")) return;
    for (const name of ATTRIBUTE_NAMES) localizeAttribute(root, name, language);
  }
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );
  let node = walker.nextNode();
  while (node) {
    if (node instanceof Element) {
      if (node.matches("[data-no-translate], pre, code, textarea, [contenteditable='true']")) {
        node = walker.nextSibling();
        continue;
      }
      for (const name of ATTRIBUTE_NAMES) localizeAttribute(node, name, language);
    } else if (node instanceof Text) {
      localizeTextNode(node, language);
    }
    node = walker.nextNode();
  }
}

export function useDocumentLocalization(language: AppLanguage): void {
  useEffect(() => {
    const root = document.body;
    localizeTree(root, language);
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "characterData") {
          localizeTree(mutation.target, language);
        } else if (mutation.type === "attributes") {
          localizeTree(mutation.target, language);
        } else {
          for (const node of mutation.addedNodes) localizeTree(node, language);
        }
      }
    });
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRIBUTE_NAMES],
    });
    return () => observer.disconnect();
  }, [language]);
}
