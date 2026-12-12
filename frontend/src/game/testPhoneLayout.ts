import { act } from "@testing-library/react";
import { PHONE_LAYOUT_QUERY } from "./phoneLayout";

/**
 * Test support. The window's media queries, which jsdom lacks: the game's phone-only query
 * (`PHONE_LAYOUT_QUERY`) matches when `phone` is true, and any other query nothing. Installed
 * before the render, since `usePhoneLayout` subscribes once, at mount. Gives a function that
 * changes it, as resizing the window across the query would. `clearFakeLayout` takes it away.
 */
export function fakeLayout(phone: boolean): (next: boolean) => void {
  const listeners = new Set<() => void>();
  let matches = phone;
  window.matchMedia = ((media: string) => ({
    media,
    get matches() {
      return media === PHONE_LAYOUT_QUERY && matches;
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  })) as unknown as typeof window.matchMedia;
  return (next) =>
    act(() => {
      matches = next;
      listeners.forEach((listener) => listener());
    });
}

/** Takes `fakeLayout`'s media queries away again, for the next test (jsdom's own has none). */
export function clearFakeLayout(): void {
  delete (window as { matchMedia?: unknown }).matchMedia;
}
