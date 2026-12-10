import { useCallback, useEffect, useRef, useState } from "react";
import type { DiscordAccount } from "../discord/discord";

/** How long a pill stays once the mouse leaves its row, so it can cross the gap onto the pill. */
export const PILL_CLOSE_DELAY_MS = 200;

/**
 * Which roster row's Discord pill is open (#141), one at a time. A mouse or a pen over a row shows
 * its pill until the pointer leaves both the row and the pill; a tap or a click pins it until a
 * press anywhere outside the row or the pill; the row's name taking the focus shows it until the
 * focus leaves the row; Escape closes it. Each call names the row's player and passes the row's
 * element, which holds its pill.
 */
export interface RosterPills {
  /** The name whose pill is open, or null. */
  open: string | null;
  /** A mouse or a pen came over the row (or its pill), or the row's name took the focus. */
  show(name: string, row: HTMLElement): void;
  /** A mouse or a pen left the row and its pill. */
  leave(name: string, row: HTMLElement): void;
  /** A tap or a click on the row or its pill. */
  pin(name: string, row: HTMLElement): void;
  /** Closes the row's pill, if it is the open one. */
  close(name: string): void;
}

/** A row's Discord account and the roster's pills: what `RosterRow` needs to show the pill. */
export type RowDiscordPill = { account: DiscordAccount; pills: RosterPills };

type Open = { name: string; pinned: boolean } | null;

/** The roster's pills. `names` are the rows that have one: a pill whose row goes (its player left) closes. */
export function useRosterPills(names: string[]): RosterPills {
  const [open, setOpen] = useState<Open>(null);
  const openRow = useRef<HTMLElement | null>(null);
  const closing = useRef<number | undefined>(undefined);

  const stopClosing = useCallback(() => {
    window.clearTimeout(closing.current);
    closing.current = undefined;
  }, []);

  const close = useCallback(
    (name: string) => {
      stopClosing();
      setOpen((shown) => (shown?.name === name ? null : shown));
    },
    [stopClosing]
  );

  const show = useCallback(
    (name: string, row: HTMLElement) => {
      stopClosing();
      openRow.current = row;
      setOpen((shown) => (shown?.name === name ? shown : { name, pinned: false }));
    },
    [stopClosing]
  );

  const leave = useCallback(
    (name: string, row: HTMLElement) => {
      stopClosing();
      closing.current = window.setTimeout(() => {
        closing.current = undefined;
        // The focus inside the row (its name, or the pill's link) keeps the pill.
        if (row.contains(document.activeElement)) return;
        setOpen((shown) => (shown?.name === name && !shown.pinned ? null : shown));
      }, PILL_CLOSE_DELAY_MS);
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

  // A press outside the open row and its pill closes it, and so does Escape anywhere.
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

  // A row that goes takes its pill with it, so the pill does not come back with the name.
  const present = shown !== null && names.includes(shown);
  useEffect(() => {
    if (shown !== null && !present) close(shown);
  }, [shown, present, close]);

  useEffect(() => stopClosing, [stopClosing]);

  return { open: present ? shown : null, show, leave, pin, close };
}

/**
 * A roster's Discord pills: `names` are its people's rows and `accounts` each person's Discord
 * account by name (a packet's `discord`, sent to signed-in viewers). Gives each row's
 * `discordPill`, undefined for a name with no account.
 */
export function useDiscordPills(
  names: string[],
  accounts: Record<string, DiscordAccount> = {}
): (name: string) => RowDiscordPill | undefined {
  const pills = useRosterPills(names.filter((name) => accounts[name]));
  return (name) => accounts[name] && { account: accounts[name], pills };
}
