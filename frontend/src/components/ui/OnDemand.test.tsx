import { useEffect, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { OnDemand } from "./OnDemand";

afterEach(cleanup);

test("a deferred dialog mounts once, handles closing and keeps its draft when reopened", () => {
  const mount = vi.fn();
  const close = vi.fn();
  function Panel({ open }: { open: boolean }) {
    const [draft, setDraft] = useState("");
    useEffect(() => { mount(); }, []);
    useEffect(() => { if (!open) close(); }, [open]);
    if (!open) return null;
    return <input value={draft} onChange={event => setDraft(event.currentTarget.value)} />;
  }
  const panel = (active: boolean) => <OnDemand active={active}><Panel open={active} /></OnDemand>;
  const view = render(panel(false));
  expect(mount).not.toHaveBeenCalled();
  view.rerender(panel(true));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "edited" } });
  view.rerender(panel(false));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(close).toHaveBeenCalledOnce();
  view.rerender(panel(true));
  expect(screen.getByDisplayValue("edited")).toBeTruthy();
  expect(mount).toHaveBeenCalledOnce();
});
