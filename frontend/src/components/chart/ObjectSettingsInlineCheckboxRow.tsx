"use client";

import { CheckBox } from "./drawingSettingsControls";

/**
 * TV's measured checkbox rows are inline and left-aligned: the checkbox sits
 * LEFT of its label (8px gap), never in a right-hand control column. Used for
 * the midpoint / price-label / always-show-stats rows of the trendline family.
 */
export function InlineCheckboxRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    // TV rows are 50px apart like every other settings row.
    <div className="flex min-h-[50px] items-center gap-2">
      <CheckBox checked={checked} onChange={onChange} />
      <span className="text-[14px] text-ink">{label}</span>
    </div>
  );
}
