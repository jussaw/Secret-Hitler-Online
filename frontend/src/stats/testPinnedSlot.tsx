import { render, type RenderResult } from "@testing-library/react";
import { useState, type ReactElement, type ReactNode } from "react";
import { PinnedSlotContext } from "./PinnedBar";

/** The pinned top's slot, as StatsApp draws it, with what a page puts in it. */
function WithSlot({ children }: { children?: ReactNode }): JSX.Element {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <PinnedSlotContext.Provider value={slot}>
      <div className="stats-bar-slot" ref={setSlot} />
      {children}
    </PinnedSlotContext.Provider>
  );
}

/**
 * For tests only: renders `ui` after an empty `div.stats-bar-slot`, inside `PinnedSlotContext`
 * holding that slot, as `StatsApp` does, so a page's `PinnedBar` draws its bar in the slot.
 * Testing Library's result; `rerender` keeps the slot.
 */
export function renderWithSlot(ui: ReactElement): RenderResult {
  return render(ui, { wrapper: WithSlot });
}
