import { useHoverTooltip } from "@/components/ui/Tooltip";

interface SymbolSettingsButtonProps {
  title: string;
  onOpen: () => void;
}

export function SymbolSettingsButton({ title, onOpen }: SymbolSettingsButtonProps) {
  const { open, tooltipNode, triggerProps } = useHoverTooltip({
    text: title,
    placement: "bottom",
  });
  return (
    <>
      <button
        type="button"
        data-toolbar-control="symbol-settings"
        aria-label={title}
        title={open ? undefined : title}
        onMouseEnter={triggerProps.onMouseEnter}
        onMouseLeave={triggerProps.onMouseLeave}
        onFocus={triggerProps.onFocus}
        onBlur={triggerProps.onBlur}
        onPointerDown={triggerProps.onPointerDown}
        onClick={onOpen}
        className="absolute right-0 top-0 isolate flex h-[28px] w-[32px] items-center justify-center rounded-full text-toolbar-ink before:absolute before:inset-0.5 before:-z-10 before:rounded-full before:bg-terminal-raised before:transition-colors before:content-[''] hover:before:bg-toolbar-capsule-hover"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" aria-hidden="true">
          <rect x="3.5" y="5.5" width="4" height="8" rx="0.5" />
          <rect x="10.5" y="6.5" width="4" height="6" rx="0.5" />
          <path d="M5.5 3.5v2m0 8v2m7-11v2m0 6v2" />
        </svg>
      </button>
      {tooltipNode}
    </>
  );
}
