import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type DiscordPlayer } from "../discord";
import { DiscordPill } from "./DiscordPill";

const ROWAN: DiscordPlayer = {
  number: 1,
  id: "80351110224678912",
  username: "rowan.d",
  avatarUrl: "https://cdn.discordapp.com/avatars/80351110224678912/a1b2c3.png?size=64",
  defaultAvatarUrl: "https://cdn.discordapp.com/embed/avatars/5.png",
};

const picture = (container: HTMLElement) => container.querySelector("img");

describe("DiscordPill", () => {
  it("links to the player's Discord profile in a new tab, saying it is Discord", () => {
    render(<DiscordPill player={ROWAN} />);
    const link = screen.getByRole("link", { name: "rowan.d on Discord" });
    expect(link).toHaveAttribute("href", "https://discord.com/users/80351110224678912");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("title", "Discord: rowan.d");
    expect(link).toHaveClass("player-discord");
    expect(link).toHaveTextContent(/^rowan\.d$/);
  });

  it("shows their picture, which is not read out", () => {
    const { container } = render(<DiscordPill player={ROWAN} />);
    expect(picture(container)).toHaveAttribute("src", ROWAN.avatarUrl);
    expect(picture(container)).toHaveAttribute("alt", "");
  });

  it("falls back to Discord's default picture, then to none", () => {
    const { container } = render(<DiscordPill player={ROWAN} />);
    fireEvent.error(picture(container)!);
    expect(picture(container)).toHaveAttribute("src", ROWAN.defaultAvatarUrl);
    fireEvent.error(picture(container)!);
    expect(picture(container)).toBeNull();
    expect(screen.getByRole("link", { name: "rowan.d on Discord" })).toHaveTextContent("rowan.d");
  });

  it("drops a default picture that fails at once", () => {
    const { container } = render(<DiscordPill player={{ ...ROWAN, avatarUrl: ROWAN.defaultAvatarUrl }} />);
    fireEvent.error(picture(container)!);
    expect(picture(container)).toBeNull();
  });
});
