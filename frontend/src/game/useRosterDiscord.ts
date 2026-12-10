import { useCallback, useEffect, useRef, useState } from "react";
import type { DiscordAccount } from "../discord/discord";

/**
 * How long a row keeps showing its Discord account once the mouse leaves it, so a mouse can cross
 * the gap onto a phone's pill (a short window's compact rows).
 */
export const DISCORD_CLOSE_DELAY_MS = 200;

/**
 * Which roster row shows its person's Discord account (#141), one at a time: under the name on
 * desktop and in tall windows, in a pill on a phone's compact rows. A mouse or a pen over a row
 * shows it until the pointer leaves the row (and its pill), when it goes back to the row whose
 * name has the focus, if one does; a tap or a click pins it until a press anywhere outside the
 * row; the row's name taking the focus shows it until the focus leaves the row; Escape closes it.
 * Each call names the row's player and passes the row's element, which holds what it shows.
 */
export interface ShownAccount {
  /** The name whose account is shown, or null. */
  open: string | null;
  /** A mouse or a pen came over the row (or its pill), or the row's name took the focus. */
  show(name: string, row: HTMLElement): void;
  /** A mouse or a pen left the row (and its pill). */
  leave(name: string, row: HTMLElement): void;
  /** A tap or a click on the row. */
  pin(name: string, row: HTMLElement): void;
  /** Stops showing the row's account, if it is the one shown, and forgets the row's focus. */
  close(name: string): void;
}

/** A row's Discord account and its roster's `ShownAccount`: what `RosterRow` needs to show it. */
export type RowDiscord = { account: DiscordAccount; shown: ShownAccount };

type Open = { name: string; pinned: boolean } | null;
type Row = { name: string; row: HTMLElement };

/** The roster's shown account. `names` are the rows that have one: an account whose row goes closes. */
export function useShownAccount(names: string[]): ShownAccount {
  const [open, setOpen] = useState<Open>(null);
  const openRow = useRef<HTMLElement | null>(null);
  // The row whose name has the focus, which a mouse passing over another row only borrows it from.
  const focused = useRef<Row | null>(null);
  const closing = useRef<number | undefined>(undefined);

  const stopClosing = useCallback(() => {
    window.clearTimeout(closing.current);
    closing.current = undefined;
  }, []);

  const close = useCallback(
    (name: string) => {
      stopClosing();
      if (focused.current?.name === name) focused.current = null;
      setOpen((shown) => (shown?.name === name ? null : shown));
    },
    [stopClosing]
  );

  const show = useCallback(
    (name: string, row: HTMLElement) => {
      stopClosing();
      openRow.current = row;
      if (row.contains(document.activeElement)) focused.current = { name, row };
      setOpen((shown) => (shown?.name === name ? shown : { name, pinned: false }));
    },
    [stopClosing]
  );

  const leave = useCallback(
    (name: string, row: HTMLElement) => {
      stopClosing();
      closing.current = window.setTimeout(() => {
        closing.current = undefined;
        // The focus on the row's name keeps it.
        if (row.contains(document.activeElement)) return;
        const back = focused.current;
        const refocus = back !== null && back.row.contains(document.activeElement);
        if (refocus) openRow.current = back.row;
        setOpen((shown) => {
          if (shown?.name !== name || shown.pinned) return shown;
          return refocus ? { name: back.name, pinned: false } : null;
        });
      }, DISCORD_CLOSE_DELAY_MS);
    },
    [stopClosing]
  );

  const pin = useCallback(
    (name: string, row: HTMLElement) => {
      stopClosing();
      openRow.current = row;
      setOpen({ name, pinned: true });
    },
    [stopClosing]
  );

  const shown = open?.name ?? null;

  // A press outside the open row (which holds its pill) closes it, and so does Escape anywhere.
  useEffect(() => {
    if (shown === null) return;
    const press = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !openRow.current?.contains(event.target)) close(shown);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(shown);
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", key);
    };
  }, [shown, close]);

  // A row that goes takes its account with it, so it does not come back with the name.
  const present = shown !== null && names.includes(shown);
  useEffect(() => {
    if (shown !== null && !present) close(shown);
  }, [shown, present, close]);

  useEffect(() => stopClosing, [stopClosing]);

  return { open: present ? shown : null, show, leave, pin, close };
}

/**
 * A roster's rows' Discord accounts: `names` are its people's rows and `accounts` each person's
 * Discord account by name (a packet's `discord`, sent to signed-in viewers). Gives each row's
 * `discord` prop, undefined for a name with no account.
 */
export function useRowDiscord(
  names: string[],
  accounts: Record<string, DiscordAccount> = {}
): (name: string) => RowDiscord | undefined {
  const shown = useShownAccount(names.filter((name) => accounts[name]));
  return (name) => accounts[name] && { account: accounts[name], shown };
}
