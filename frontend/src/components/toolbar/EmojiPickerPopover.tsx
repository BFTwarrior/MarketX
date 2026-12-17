"use client";

import {
  Ban,
  Cat,
  Clock3,
  Flag,
  Gamepad2,
  Heart,
  Lightbulb,
  Plane,
  Smile,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { useDeferredValue, useRef, useState, type ReactElement, type UIEvent } from "react";
import { cn } from "@/utils/cn";
import {
  EMOJI_CATALOG_SECTIONS,
  getEmojiCatalogItem,
  ICON_CATALOG,
  STICKER_CATALOG,
  type EmojiCatalogItem,
  type EmojiCategoryId,
  type EmojiPickerKind,
  type EmojiPickerSelection,
} from "@/types/emojiCatalog";
import { emojiPickerCopy as COPY } from "@/i18n/emojiPickerCopy";
import type { AppLanguage } from "@/i18n/localization";

interface EmojiPickerPopoverProps {
  language: AppLanguage;
  selection: EmojiPickerSelection;
  recents: readonly EmojiPickerSelection[];
  onSelect: (selection: EmojiPickerSelection) => void;
  layoutMode?: { clearLabel: string; onClear: () => void };
}

const CATEGORY_NAV: readonly {
  id: EmojiCategoryId;
  icon: LucideIcon;
}[] = [
  { id: "recent", icon: Clock3 },
  { id: "smileys", icon: Smile },
  { id: "animals", icon: Cat },
  { id: "food", icon: UtensilsCrossed },
  { id: "activities", icon: Gamepad2 },
  { id: "travel", icon: Plane },
  { id: "objects", icon: Lightbulb },
  { id: "symbols", icon: Heart },
  { id: "flags", icon: Flag },
];

const TABS: readonly EmojiPickerKind[] = ["emoji", "sticker", "icon"];

function selectionKey(selection: EmojiPickerSelection): string {
  return `${selection.kind}:${selection.value}`;
}

export function EmojiPickerPopover({
  language,
  selection,
  recents,
  onSelect,
  layoutMode,
}: EmojiPickerPopoverProps) {
  const copy =
    layoutMode && language === "zh"
      ? { ...COPY.zh, recent: "最近使用", smileys: "笑脸&人像" }
      : COPY[language];
  const showFullCatalog = useDeferredValue(true, false);
  const [activeTab, setActiveTab] = useState<EmojiPickerKind>(selection.kind);
  const [activeCategory, setActiveCategory] = useState<EmojiCategoryId>("recent");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Partial<Record<EmojiCategoryId, HTMLElement | null>>>({});
  const selectedKey = selectionKey(selection);
  const recentItems = recents
    .filter((recent) => recent.kind === activeTab)
    .map(getEmojiCatalogItem)
    .filter((item): item is EmojiCatalogItem => item !== undefined);

  const chooseCategory = (id: EmojiCategoryId) => {
    setActiveCategory(id);
    const scroller = scrollRef.current;
    const section = sectionRefs.current[id];
    if (!scroller || !section) return;
    scroller.scrollTo({
      top: Math.max(0, section.offsetTop - 8),
      behavior: "smooth",
    });
  };

  const updateActiveCategory = (event: UIEvent<HTMLDivElement>) => {
    if (activeTab !== "emoji") return;
    const threshold = event.currentTarget.scrollTop + 36;
    let next: EmojiCategoryId = "recent";
    for (const { id } of CATEGORY_NAV) {
      const section = sectionRefs.current[id];
      if (section && section.offsetTop <= threshold) next = id;
    }
    if (next !== activeCategory) setActiveCategory(next);
  };

  const selectTab = (kind: EmojiPickerKind) => {
    setActiveTab(kind);
    setActiveCategory("recent");
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const itemButton = (item: EmojiCatalogItem, mode: "emoji" | "sticker" | "icon") =>
    renderPickerItem(item, mode, selectedKey, onSelect);

  return (
    <div
      data-emoji-picker
      data-layout-emoji-picker={layoutMode ? true : undefined}
      className="flex h-full min-h-0 flex-col overflow-hidden bg-terminal-raised"
    >
      {activeTab === "emoji" && (
        <EmojiCategoryNavigation copy={copy} activeCategory={activeCategory} onSelect={chooseCategory} />
      )}

      <div
        ref={scrollRef}
        id={`emoji-picker-panel-${activeTab}`}
        role={layoutMode ? undefined : "tabpanel"}
        aria-labelledby={layoutMode ? undefined : `emoji-picker-tab-${activeTab}`}
        aria-busy={!showFullCatalog && activeTab === "emoji"}
        onScroll={updateActiveCategory}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2.5"
      >
        {activeTab === "emoji" && (
          <EmojiScrollSections
            copy={copy}
            layoutMode={layoutMode}
            recentItems={recentItems}
            showFullCatalog={showFullCatalog}
            itemButton={itemButton}
            setSection={(id, node) => {
              sectionRefs.current[id] = node;
            }}
          />
        )}

        {(activeTab === "sticker" || activeTab === "icon") && (
          <EmojiCatalogTab
            kind={activeTab}
            copy={copy}
            recentItems={recentItems}
            itemButton={itemButton}
            setSection={(id, node) => {
              sectionRefs.current[id] = node;
            }}
          />
        )}
      </div>

      {!layoutMode && <EmojiPickerTabs activeTab={activeTab} copy={copy} onSelect={selectTab} />}
    </div>
  );
}

function EmojiCategoryNavigation({
  copy,
  activeCategory,
  onSelect,
}: {
  copy: (typeof COPY)[AppLanguage];
  activeCategory: EmojiCategoryId;
  onSelect: (id: EmojiCategoryId) => void;
}) {
  return (
    <div
      aria-label={copy.emoji}
      className="grid shrink-0 grid-cols-9 border-b border-terminal-border bg-terminal-panel-2 px-2"
    >
      {CATEGORY_NAV.map(({ id, icon: CategoryIcon }) => (
        <button
          key={id}
          type="button"
          title={copy[id]}
          aria-label={copy[id]}
          aria-pressed={activeCategory === id}
          onClick={() => onSelect(id)}
          className={cn(
            "relative flex h-11 items-center justify-center text-ink-muted outline-hidden transition-colors",
            "hover:text-ink focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand",
            activeCategory === id && "text-ink",
          )}
        >
          <CategoryIcon size={19} strokeWidth={1.7} />
          {activeCategory === id && (
            <span className="absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-brand" />
          )}
        </button>
      ))}
    </div>
  );
}

function EmojiPickerTabs({
  activeTab,
  copy,
  onSelect,
}: {
  activeTab: EmojiPickerKind;
  copy: (typeof COPY)[AppLanguage];
  onSelect: (kind: EmojiPickerKind) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label={copy.iconType}
      className="grid shrink-0 grid-cols-3 border-t border-terminal-border bg-terminal-panel-2"
    >
      {TABS.map((kind) => (
        <button
          key={kind}
          id={"emoji-picker-tab-" + kind}
          type="button"
          role="tab"
          aria-selected={activeTab === kind}
          aria-controls={"emoji-picker-panel-" + kind}
          tabIndex={activeTab === kind ? 0 : -1}
          onClick={() => onSelect(kind)}
          className={cn(
            "h-10 text-xs font-semibold outline-hidden transition-colors",
            "hover:bg-terminal-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand",
            activeTab === kind ? "text-brand" : "text-ink-muted",
          )}
        >
          {copy[kind]}
        </button>
      ))}
    </div>
  );
}

function EmojiCatalogTab({
  kind,
  copy,
  recentItems,
  itemButton,
  setSection,
}: {
  kind: "sticker" | "icon";
  copy: (typeof COPY)[AppLanguage];
  recentItems: readonly EmojiCatalogItem[];
  itemButton: (item: EmojiCatalogItem, mode: "emoji" | "sticker" | "icon") => ReactElement;
  setSection: (id: EmojiCategoryId, node: HTMLElement | null) => void;
}) {
  const catalog = kind === "sticker" ? STICKER_CATALOG : ICON_CATALOG;
  const gridClassName = kind === "sticker" ? "grid-cols-6 gap-1.5" : "grid-cols-8 gap-y-1";

  return (
    <section ref={(node) => setSection("recent", node)}>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">{copy[kind]}</h3>
      {recentItems.length > 0 && (
        <>
          <p className="mb-2 text-xs font-medium text-ink-faint">{copy.recent}</p>
          <div className={cn("mb-4 grid", gridClassName)}>
            {recentItems.map((item) => itemButton(item, kind))}
          </div>
        </>
      )}
      <div className={cn("grid", gridClassName)}>{catalog.map((item) => itemButton(item, kind))}</div>
    </section>
  );
}

function EmojiScrollSections({
  copy,
  layoutMode,
  recentItems,
  showFullCatalog,
  itemButton,
  setSection,
}: {
  copy: (typeof COPY)[AppLanguage];
  layoutMode: EmojiPickerPopoverProps["layoutMode"];
  recentItems: readonly EmojiCatalogItem[];
  showFullCatalog: boolean;
  itemButton: (item: EmojiCatalogItem, mode: "emoji") => ReactElement;
  setSection: (id: EmojiCategoryId, element: HTMLElement | null) => void;
}) {
  return (
    <>
      <section
        ref={(node) => {
          setSection("recent", node);
        }}
        className="pb-3"
      >
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">{copy.recent}</h3>
        {layoutMode ? (
          <div className="grid grid-cols-9 gap-y-1">
            <button
              type="button"
              aria-label={layoutMode.clearLabel}
              title={layoutMode.clearLabel}
              onClick={layoutMode.onClear}
              className="grid h-9 w-9 place-items-center rounded-md hover:bg-terminal-hover"
            >
              <Ban size={24} strokeWidth={1.1} aria-hidden="true" />
            </button>
            {recentItems.slice(0, 17).map((item) => itemButton(item, "emoji"))}
          </div>
        ) : recentItems.length > 0 ? (
          <div className="grid grid-cols-9 gap-y-1">
            {recentItems.map((item) => itemButton(item, "emoji"))}
          </div>
        ) : (
          <p className="rounded-lg bg-terminal-panel-2 px-3 py-4 text-center text-xs text-ink-faint">
            {copy.empty}
          </p>
        )}
      </section>
      {EMOJI_CATALOG_SECTIONS.map((section, index) => {
        const gridHeight = Math.ceil(section.items.length / 9) * 40 - 4;
        // Keep category scroll targets stable while the remaining buttons mount.
        const items = showFullCatalog ? section.items : section.items.slice(0, index === 0 ? 27 : 0);
        return (
          <section
            key={section.id}
            ref={(node) => {
              setSection(section.id, node);
            }}
            className="pb-3"
          >
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">
              {copy[section.id]}
            </h3>
            <div
              className="grid grid-cols-9 content-start gap-y-1 [content-visibility:auto]"
              style={{ minBlockSize: gridHeight }}
            >
              {items.map((item) => itemButton(item, "emoji"))}
            </div>
          </section>
        );
      })}
    </>
  );
}

function renderPickerItem(
  item: EmojiCatalogItem,
  mode: "emoji" | "sticker" | "icon",
  selectedKey: string,
  onSelect: EmojiPickerPopoverProps["onSelect"],
) {
  const itemSelection = { kind: item.kind, value: item.value };
  const selected = selectionKey(itemSelection) === selectedKey;
  return (
    <button
      key={`${item.kind}:${item.value}`}
      type="button"
      title={item.label}
      aria-label={item.label}
      aria-pressed={selected}
      onClick={() => onSelect(itemSelection)}
      className={cn(
        "group flex items-center justify-center rounded-md outline-hidden transition-colors",
        "focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 focus-visible:ring-offset-terminal-raised",
        mode === "emoji" && "h-9 w-9 text-[25px] hover:bg-terminal-hover",
        mode === "sticker" &&
          "h-12 min-w-0 bg-terminal-panel-2 text-[21px] shadow-xs hover:bg-terminal-hover",
        mode === "icon" && "h-9 w-9 font-sans text-[23px] text-ink hover:bg-terminal-hover",
        selected && "bg-toolbar-active ring-1 ring-terminal-border-strong",
      )}
    >
      <span
        className={cn(
          "select-none leading-none",
          mode === "sticker" && "transition-transform group-hover:scale-110",
        )}
      >
        {item.value}
      </span>
    </button>
  );
}
