import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import type { DiscordAccount } from "../discord/discord";
import SpectatorCount from "./SpectatorCount";
import type { Watchers } from "./watchers";

const ROWAN: DiscordAccount = {
  id: "80351110224678912",
  username: "rowan.d",
  avatarUrl: "https://cdn.discordapp.com/avatars/80351110224678912/a1.png?size=64",
  defaultAvatarUrl: "https://cdn.discordapp.com/embed/avatars/5.png",
};

const WATCHED: Watchers = { names: ["Rowan", "Sam"], you: "Sam", unnamed: 1 };

/** A press as a pointer makes it: down, then a click. */
function press(element: Element) {
  fireEvent.pointerDown(element);
  fireEvent.click(element);
}

const eye = (count: number) =>
  screen.getByRole("button", { name: `${count} ${count === 1 ? "spectator" : "spectators"} watching` });

test("shows nothing when nobody is watching", () => {
  const { container } = render(<SpectatorCount watchers={{ names: [], you: null, unnamed: 0 }} />);
  expect(container).toBeEmptyDOMElement();
});

test("shows one spectator with an eye, a closed button", () => {
  const { container } = render(<SpectatorCount watchers={{ names: [], you: null, unnamed: 1 }} />);
  const button = eye(1);
  expect(button).toHaveAttribute("aria-expanded", "false");
  expect(container.querySelector(".spectator-count")).toHaveTextContent("1");
  expect(container.querySelector(".spectator-count svg.lucide-eye")).not.toBeNull();
  expect(screen.queryByRole("region", { name: "Watching" })).toBeNull();
});

test("counts every watcher, named or not", () => {
  render(<SpectatorCount watchers={{ names: ["Rowan", "Sam"], you: null, unnamed: 10 }} />);
  expect(eye(12)).toBeInTheDocument();
});

test("a press opens the list: the heading and count, a row per name with the viewer's marked, and the rest counted", () => {
  render(<SpectatorCount watchers={WATCHED} discordAccounts={{ Rowan: ROWAN }} />);
  press(eye(3));

  expect(eye(3)).toHaveAttribute("aria-expanded", "true");
  const list = screen.getByRole("region", { name: "Watching" });
  expect(eye(3)).toHaveAttribute("aria-controls", list.id);
  expect(within(list).getByText("WATCHING")).toBeInTheDocument();
  expect(list.querySelector(".watching-count")).toHaveTextContent("3");
  const rows = within(list).getAllByRole("listitem");
  expect(rows.map((row) => row.querySelector(".watching-name")?.textContent)).toEqual(["Rowan", "Sam (you)"]);
  expect(within(list).getByText("and 1 more, not signed in")).toBeInTheDocument();

  // Rowan's Discord account, a link to their profile; Sam has none in the packet.
  const pill = within(rows[0]).getByRole("link", { name: "rowan.d on Discord" });
  expect(pill).toHaveAttribute("href", "https://discord.com/users/80351110224678912");
  expect(pill).toHaveAttribute("target", "_blank");
  expect(within(rows[1]).queryByRole("link")).toBeNull();
});

test("a signed-out viewer, whose packets carry no Discord accounts, sees the names alone", () => {
  render(<SpectatorCount watchers={{ names: ["Rowan"], you: null, unnamed: 1 }} />);
  press(eye(2));
  const list = screen.getByRole("region", { name: "Watching" });
  expect(within(list).getByText("Rowan")).toBeInTheDocument();
  expect(within(list).queryByRole("link")).toBeNull();
  expect(within(list).queryByText(/\(you\)/)).toBeNull();
});

test("with nobody named, the last line alone counts them", () => {
  render(<SpectatorCount watchers={{ names: [], you: null, unnamed: 2 }} />);
  press(eye(2));
  const list = screen.getByRole("region", { name: "Watching" });
  expect(within(list).queryByRole("list")).toBeNull();
  expect(within(list).getByText("2 not signed in")).toBeInTheDocument();
});

test("a press on the eye again, or outside the list, closes it; a press inside it does not", () => {
  render(
    <>
      <p>Elsewhere</p>
      <SpectatorCount watchers={WATCHED} />
    </>
  );
  press(eye(3));
  press(eye(3));
  expect(screen.queryByRole("region", { name: "Watching" })).toBeNull();
  expect(eye(3)).toHaveAttribute("aria-expanded", "false");

  press(eye(3));
  press(screen.getByText("Rowan"));
  expect(screen.getByRole("region", { name: "Watching" })).toBeInTheDocument();
  press(screen.getByText("Elsewhere"));
  expect(screen.queryByRole("region", { name: "Watching" })).toBeNull();
});

test("Escape closes the list and gives the focus back to the eye", () => {
  render(<SpectatorCount watchers={WATCHED} discordAccounts={{ Rowan: ROWAN }} />);
  press(eye(3));
  const pill = screen.getByRole("link", { name: "rowan.d on Discord" });
  pill.focus(); // inside the list

  fireEvent.keyDown(pill, { key: "Escape" });
  expect(screen.queryByRole("region", { name: "Watching" })).toBeNull();
  expect(eye(3)).toHaveFocus();
});

test("the count is a live region a screen reader hears, and the eye's title while the list is closed", () => {
  render(<SpectatorCount watchers={WATCHED} />);
  expect(screen.getByRole("status")).toHaveTextContent("3 spectators watching");
  expect(eye(3)).toHaveAttribute("title", "3 watching");
  press(eye(3));
  expect(eye(3)).not.toHaveAttribute("title");
});

test("Escape with the focus in something else, such as a prompt, closes the list and leaves the focus there", () => {
  render(
    <>
      <button type="button">In a prompt</button>
      <SpectatorCount watchers={WATCHED} />
    </>
  );
  press(eye(3));
  const other = screen.getByRole("button", { name: "In a prompt" });
  other.focus();
  fireEvent.keyDown(other, { key: "Escape" });
  expect(screen.queryByRole("region", { name: "Watching" })).toBeNull();
  expect(other).toHaveFocus();
});

test("the list follows the packets while open, and closes when the last watcher leaves", () => {
  const { rerender } = render(<SpectatorCount watchers={WATCHED} />);
  press(eye(3));
  rerender(<SpectatorCount watchers={{ names: ["Rowan"], you: null, unnamed: 0 }} />);
  expect(screen.getByRole("region", { name: "Watching" })).toHaveTextContent("Rowan");
  expect(screen.queryByText("Sam")).toBeNull();

  rerender(<SpectatorCount watchers={{ names: [], you: null, unnamed: 0 }} />);
  expect(screen.queryByRole("button")).toBeNull();
  rerender(<SpectatorCount watchers={{ names: [], you: null, unnamed: 1 }} />);
  expect(eye(1)).toHaveAttribute("aria-expanded", "false");
});
