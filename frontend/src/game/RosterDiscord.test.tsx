import { act, fireEvent, render, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DiscordAccount } from "../discord/discord";
import LobbyRoster from "../lobby/LobbyRoster";
import { PHONE_LAYOUT_QUERY } from "./phoneLayout";
import PlayerRoster from "./PlayerRoster";
import { makeGameState } from "./testGameState";
import { DISCORD_CLOSE_DELAY_MS } from "./useRosterDiscord";

/** The Discord account each person is shown with, by the name the roster shows. */
const account = (id: string, username: string): DiscordAccount => ({
  id,
  username,
  avatarUrl: `https://cdn.discordapp.com/avatars/${id}/a1.png?size=64`,
  defaultAvatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
});
const DISCORD = { Ann: account("111", "ann.d"), Bob: account("222", "bob_b") };
const PEOPLE = ["Ann", "Bob", "Cat"]; // Ann hosts; Cat is a test account: no Discord account

const mouse = { pointerType: "mouse" };
const touch = { pointerType: "touch" };

/**
 * The window's media queries, which jsdom lacks: the phones' compact rows' matches `phone`, and
 * any other query nothing. Gives a function that changes it, as resizing the window across the
 * query would.
 */
function fakeLayout(phone: boolean): (next: boolean) => void {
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

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

function renderLobby(discord: Record<string, DiscordAccount> = DISCORD) {
  const view = render(
    <LobbyRoster usernames={PEOPLE} bots={["Bot 1", "Bot 2"]} icons={{}} user="Cat" discordAccounts={discord} />
  );
  const row = (name: string) =>
    view.container.querySelector<HTMLElement>(`li[data-player="${name}"], li[data-bot="${name}"]`)!;
  return { ...view, row };
}

/** The Discord account a row shows under its name, if it does. */
const line = (row: HTMLElement) => row.querySelector<HTMLElement>(".roster-discord-line");
/** The row's own line under its name (HOST, an office, a role…), drawn or covered. */
const detail = (row: HTMLElement) => row.querySelector<HTMLElement>(".roster-detail:not(.roster-discord-line)")!;
/** The row's name, which takes the focus. */
const nameOf = (row: HTMLElement) => row.querySelector<HTMLElement>(".roster-name-text")!;
/** The roster's open pill (a phone's), if one is. */
const pill = () => document.querySelector<HTMLElement>(".roster-discord");

/** Lets the close delay run out, or all but a millisecond of it. */
const wait = (ms = DISCORD_CLOSE_DELAY_MS) => act(() => vi.advanceTimersByTime(ms));

describe("the roster's Discord account under a name, on desktop and in tall windows", () => {
  it("takes the line under the name while the mouse is over the row, which comes back when it leaves", () => {
    const { row } = renderLobby();
    expect(detail(row("Ann"))).toHaveTextContent(/^HOST$/);
    expect(line(row("Ann"))).toBeNull();

    fireEvent.pointerEnter(row("Ann"), mouse);
    expect(line(row("Ann"))).toHaveTextContent(/^ann\.d$/);
    expect(line(row("Ann"))).toHaveAttribute("title", "Discord: ann.d");
    expect(line(row("Ann"))!.querySelector("img")).toHaveAttribute("src", DISCORD.Ann.avatarUrl);
    // HOST is covered, never drawn, but still read.
    expect(detail(row("Ann"))).toHaveClass("roster-detail-covered");
    expect(detail(row("Ann"))).toHaveTextContent(/^HOST$/);
    // No link, and no pill beside the row.
    expect(within(row("Ann")).queryByRole("link")).toBeNull();
    expect(pill()).toBeNull();

    fireEvent.pointerLeave(row("Ann"), mouse);
    wait(DISCORD_CLOSE_DELAY_MS - 1);
    expect(line(row("Ann"))).not.toBeNull();
    wait(1);
    expect(line(row("Ann"))).toBeNull();
    expect(detail(row("Ann"))).not.toHaveClass("roster-detail-covered");
    expect(detail(row("Ann"))).toHaveTextContent(/^HOST$/);
  });

  it("describes the name with the account for screen readers, which never read the drawn line twice", () => {
    const { row } = renderLobby();
    expect(nameOf(row("Ann"))).toHaveAccessibleDescription("Discord: ann.d");
    expect(nameOf(row("Bob"))).toHaveAccessibleDescription("Discord: bob_b");
    expect(nameOf(row("Cat"))).not.toHaveAccessibleDescription();
    fireEvent.pointerEnter(row("Ann"), mouse);
    expect(line(row("Ann"))).toHaveAttribute("aria-hidden", "true");
  });

  it("shows one row's at a time", () => {
    const { row } = renderLobby();
    fireEvent.pointerEnter(row("Ann"), mouse);
    fireEvent.pointerEnter(row("Bob"), mouse);
    expect(line(row("Ann"))).toBeNull();
    expect(line(row("Bob"))).toHaveTextContent("bob_b");
  });

  it("opens on a tap, moves to another row's tap, and closes on a tap anywhere else", () => {
    const { row } = renderLobby();
    // A touch's own enter and leave come with every tap: they neither open nor close it.
    fireEvent.pointerEnter(row("Ann"), touch);
    expect(line(row("Ann"))).toBeNull();
    fireEvent.pointerDown(row("Ann"), touch);
    fireEvent.click(row("Ann"));
    fireEvent.pointerLeave(row("Ann"), touch);
    wait();
    expect(line(row("Ann"))).toHaveTextContent("ann.d");

    // A tap on the row itself is the row's own: it stays.
    fireEvent.pointerDown(line(row("Ann"))!, touch);
    expect(line(row("Ann"))).not.toBeNull();

    fireEvent.pointerDown(row("Bob"), touch);
    fireEvent.click(row("Bob"));
    expect(line(row("Ann"))).toBeNull();
    expect(line(row("Bob"))).toHaveTextContent("bob_b");

    fireEvent.pointerDown(document.body, touch);
    expect(line(row("Bob"))).toBeNull();
    expect(detail(row("Bob"))).not.toHaveClass("roster-detail-covered");
    expect(detail(row("Bob"))).toHaveTextContent(/^Picking a look…$/);
  });

  it("stays when a mouse leaves a row it clicked open", () => {
    const { row } = renderLobby();
    fireEvent.pointerEnter(row("Ann"), mouse);
    fireEvent.click(row("Ann"));
    fireEvent.pointerLeave(row("Ann"), mouse);
    wait();
    expect(line(row("Ann"))).not.toBeNull();
  });

  it("opens when the name takes the focus and closes on Escape, the focus staying on the name", () => {
    const { row } = renderLobby();
    const name = nameOf(row("Ann"));
    expect(name).toHaveAttribute("tabindex", "0");

    act(() => name.focus());
    expect(line(row("Ann"))).toHaveTextContent("ann.d");
    fireEvent.keyDown(name, { key: "Escape" });
    expect(line(row("Ann"))).toBeNull();
    expect(document.activeElement).toBe(name);

    // Escape closes one the mouse opened too.
    fireEvent.pointerEnter(row("Bob"), mouse);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(line(row("Bob"))).toBeNull();
  });

  it("goes back to the focused name's row once a mouse passing over another row leaves it", () => {
    const { row } = renderLobby();
    act(() => nameOf(row("Ann")).focus());
    fireEvent.pointerEnter(row("Bob"), mouse);
    expect(line(row("Ann"))).toBeNull();
    expect(line(row("Bob"))).not.toBeNull();
    fireEvent.pointerLeave(row("Bob"), mouse);
    wait();
    expect(line(row("Bob"))).toBeNull();
    expect(line(row("Ann"))).toHaveTextContent("ann.d");

    // Once the focus has gone, a leave closes it.
    act(() => nameOf(row("Ann")).blur());
    fireEvent.pointerEnter(row("Bob"), mouse);
    fireEvent.pointerLeave(row("Bob"), mouse);
    wait();
    expect(document.querySelector(".roster-discord-line")).toBeNull();
  });

  it("closes when the focus leaves the row", () => {
    const { row } = renderLobby();
    act(() => nameOf(row("Ann")).focus());
    act(() => nameOf(row("Bob")).focus());
    expect(line(row("Ann"))).toBeNull();
    expect(line(row("Bob"))).not.toBeNull();
    act(() => (document.activeElement as HTMLElement).blur());
    expect(line(row("Bob"))).toBeNull();
  });

  it("has none for a bot, a person with no Discord account, or a viewer sent none", () => {
    const { row, container, unmount } = renderLobby();
    for (const name of ["Cat", "Bot 1"]) {
      fireEvent.pointerEnter(row(name), mouse);
      fireEvent.click(row(name));
      expect(nameOf(row(name))).not.toHaveAttribute("tabindex");
    }
    expect(container.querySelector(".roster-discord-line, .roster-discord")).toBeNull();
    unmount();

    const signedOut = renderLobby({});
    fireEvent.pointerEnter(signedOut.row("Ann"), mouse);
    fireEvent.click(signedOut.row("Ann"));
    expect(signedOut.container.querySelector(".roster-discord-line, .roster-discord")).toBeNull();
    expect(detail(signedOut.row("Ann"))).toHaveTextContent(/^HOST$/);
  });

  it("drops the row's title where the row can show the name's account, and keeps it elsewhere", () => {
    const { row } = renderLobby();
    expect(row("Ann")).not.toHaveAttribute("title");
    expect(row("Cat")).toHaveAttribute("title", "Cat");
    expect(row("Bot 1")).toHaveAttribute("title", "Bot 1");
  });

  it("keeps an executed player's in the game", () => {
    const game = makeGameState(PEOPLE.concat("Dan", "Eve"));
    game.players.Ann.alive = false;
    const { container } = render(
      <PlayerRoster gameState={game} user="Cat" showVotes={false} showBusy={false} discordAccounts={DISCORD} />
    );
    const ann = container.querySelector<HTMLElement>('li[data-player="Ann"]')!;
    expect(ann).toHaveClass("is-disabled");
    fireEvent.pointerEnter(ann, mouse);
    expect(line(ann)).toHaveTextContent("ann.d");
  });
});

describe("the roster's Discord pill, on a phone's compact rows", () => {
  beforeEach(() => fakeLayout(true));

  it("opens on a tap with the picture and username and no link, and leaves the line under the name", () => {
    const { row } = renderLobby();
    fireEvent.pointerDown(row("Ann"), touch);
    fireEvent.click(row("Ann"));
    expect(pill()).toHaveTextContent(/^ann\.d$/);
    expect(row("Ann")).toContainElement(pill());
    expect(pill()).toHaveAttribute("aria-hidden", "true"); // the name's description says it
    expect(within(pill()!).queryByRole("link")).toBeNull();
    expect(pill()!.querySelector(".player-discord")).toHaveAttribute("title", "Discord: ann.d");
    expect(pill()!.querySelector("img")).toHaveAttribute("src", DISCORD.Ann.avatarUrl);
    expect(line(row("Ann"))).toBeNull();
    expect(detail(row("Ann"))).not.toHaveClass("roster-detail-covered");

    fireEvent.pointerDown(document.body, touch);
    expect(pill()).toBeNull();
  });

  it("stays while a mouse moves from the row onto the pill, as in a short window", () => {
    const { row } = renderLobby();
    fireEvent.pointerEnter(row("Ann"), mouse);
    fireEvent.pointerLeave(row("Ann"), mouse);
    fireEvent.pointerEnter(pill()!, mouse);
    wait();
    expect(pill()).toHaveTextContent("ann.d");
  });
});

it("moves between the line under the name and the pill as the window changes layout", () => {
  const phone = fakeLayout(false);
  const { row } = renderLobby();
  fireEvent.click(row("Ann"));
  expect(line(row("Ann"))).toHaveTextContent("ann.d");
  expect(pill()).toBeNull();

  phone(true);
  expect(line(row("Ann"))).toBeNull();
  expect(pill()).toHaveTextContent("ann.d");

  phone(false);
  expect(line(row("Ann"))).toHaveTextContent("ann.d");
  expect(pill()).toBeNull();
});
