import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DiscordAccount } from "../discord/discord";
import LobbyRoster from "../lobby/LobbyRoster";
import PlayerRoster from "./PlayerRoster";
import { makeGameState } from "./testGameState";

/** The Discord account each person is shown with, by the name the roster shows. */
const account = (id: string, username: string): DiscordAccount => ({
  id,
  username,
  avatarUrl: `https://cdn.discordapp.com/avatars/${id}/a1.png?size=64`,
  defaultAvatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
});
const DISCORD = { Ann: account("111", "ann.d"), Bob: account("222", "bob_b") };
const PEOPLE = ["Ann", "Bob", "Cat"]; // Cat is a test account: no Discord account

const mouse = { pointerType: "mouse" };
const touch = { pointerType: "touch" };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function renderLobby(discord: Record<string, DiscordAccount> = DISCORD) {
  const view = render(
    <LobbyRoster usernames={PEOPLE} bots={["Bot 1", "Bot 2"]} icons={{}} user="Cat" discordAccounts={discord} />
  );
  const row = (name: string) =>
    view.container.querySelector<HTMLElement>(`li[data-player="${name}"], li[data-bot="${name}"]`)!;
  return { ...view, row };
}

/** The pill of a Discord account, if it is open. */
const pill = (username: string) => screen.queryByRole("link", { name: `${username} on Discord` });

/** Lets the pill's close delay run out. */
const wait = () => act(() => vi.advanceTimersByTime(1000));

describe("the roster's Discord pill", () => {
  it("shows when the mouse is over a person's row, and goes when it leaves", () => {
    const { row } = renderLobby();
    expect(pill("ann.d")).toBeNull();

    fireEvent.pointerEnter(row("Ann"), mouse);
    const link = pill("ann.d");
    expect(link).toHaveAttribute("href", "https://discord.com/users/111");
    expect(link).toHaveAttribute("target", "_blank");
    expect(row("Ann")).toContainElement(link);

    fireEvent.pointerLeave(row("Ann"), mouse);
    wait();
    expect(pill("ann.d")).toBeNull();
  });

  it("stays while the mouse moves from the row onto the pill", () => {
    const { row } = renderLobby();
    fireEvent.pointerEnter(row("Ann"), mouse);
    fireEvent.pointerLeave(row("Ann"), mouse);
    fireEvent.pointerEnter(pill("ann.d")!, mouse);
    wait();
    expect(pill("ann.d")).not.toBeNull();
  });

  it("shows one pill at a time", () => {
    const { row } = renderLobby();
    fireEvent.pointerEnter(row("Ann"), mouse);
    fireEvent.pointerEnter(row("Bob"), mouse);
    expect(pill("ann.d")).toBeNull();
    expect(pill("bob_b")).not.toBeNull();
  });

  it("opens on a tap, moves to another row's tap, and closes on a tap anywhere else", () => {
    const { row } = renderLobby();
    // A touch's own enter and leave come with every tap: they neither open nor close it.
    fireEvent.pointerEnter(row("Ann"), touch);
    expect(pill("ann.d")).toBeNull();
    fireEvent.pointerDown(row("Ann"), touch);
    fireEvent.click(row("Ann"));
    fireEvent.pointerLeave(row("Ann"), touch);
    wait();
    expect(pill("ann.d")).not.toBeNull();

    // A tap on the pill is the pill's own: it stays.
    fireEvent.pointerDown(pill("ann.d")!, touch);
    expect(pill("ann.d")).not.toBeNull();

    fireEvent.pointerDown(row("Bob"), touch);
    fireEvent.click(row("Bob"));
    expect(pill("ann.d")).toBeNull();
    expect(pill("bob_b")).not.toBeNull();

    fireEvent.pointerDown(document.body, touch);
    expect(pill("bob_b")).toBeNull();
  });

  it("a mouse leaving a row it clicked open keeps the pill", () => {
    const { row } = renderLobby();
    fireEvent.pointerEnter(row("Ann"), mouse);
    fireEvent.click(row("Ann"));
    fireEvent.pointerLeave(row("Ann"), mouse);
    wait();
    expect(pill("ann.d")).not.toBeNull();
  });

  it("opens when the name takes the focus, reaches the pill's link next, and closes on Escape", () => {
    const { row } = renderLobby();
    const name = row("Ann").querySelector<HTMLElement>(".roster-name-text")!;
    expect(name).toHaveAttribute("tabindex", "0");

    act(() => name.focus());
    const link = pill("ann.d")!;
    expect(link).not.toBeNull();
    // The link comes after the name in the page, so Tab reaches it next.
    expect(name.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    act(() => link.focus());
    expect(pill("ann.d")).not.toBeNull();
    fireEvent.keyDown(link, { key: "Escape" });
    expect(pill("ann.d")).toBeNull();
    expect(document.activeElement).toBe(name); // the focus is not lost with the pill

    // Escape closes one the mouse opened too.
    fireEvent.pointerEnter(row("Bob"), mouse);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(pill("bob_b")).toBeNull();
  });

  it("closes when the focus leaves the row", () => {
    const { row } = renderLobby();
    act(() => row("Ann").querySelector<HTMLElement>(".roster-name-text")!.focus());
    act(() => row("Bob").querySelector<HTMLElement>(".roster-name-text")!.focus());
    expect(pill("ann.d")).toBeNull();
    expect(pill("bob_b")).not.toBeNull();
    act(() => (document.activeElement as HTMLElement).blur());
    expect(pill("bob_b")).toBeNull();
  });

  it("has none for a bot, a person with no Discord account, or a viewer sent none", () => {
    const { row, container, unmount } = renderLobby();
    for (const name of ["Cat", "Bot 1"]) {
      fireEvent.pointerEnter(row(name), mouse);
      fireEvent.click(row(name));
      expect(row(name).querySelector(".roster-name-text")).not.toHaveAttribute("tabindex");
    }
    expect(container.querySelector(".roster-discord")).toBeNull();
    unmount();

    const signedOut = renderLobby({});
    fireEvent.pointerEnter(signedOut.row("Ann"), mouse);
    fireEvent.click(signedOut.row("Ann"));
    expect(signedOut.container.querySelector(".roster-discord")).toBeNull();
  });

  it("drops the row's title where the pill shows the name's account, and keeps it elsewhere", () => {
    const { row } = renderLobby();
    expect(row("Ann")).not.toHaveAttribute("title");
    expect(row("Cat")).toHaveAttribute("title", "Cat");
    expect(row("Bot 1")).toHaveAttribute("title", "Bot 1");
  });

  it("keeps an executed player's pill in the game", () => {
    const game = makeGameState(PEOPLE.concat("Dan", "Eve"));
    game.players.Ann.alive = false;
    const { container } = render(
      <PlayerRoster gameState={game} user="Cat" showVotes={false} showBusy={false} discordAccounts={DISCORD} />
    );
    const ann = container.querySelector<HTMLElement>('li[data-player="Ann"]')!;
    expect(ann).toHaveClass("is-disabled");
    fireEvent.pointerEnter(ann, mouse);
    expect(pill("ann.d")).not.toBeNull();
  });
});
