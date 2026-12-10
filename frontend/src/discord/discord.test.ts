import { describe, expect, it } from "vitest";
import { discordAccountsOf, discordProfileUrl, type DiscordAccount } from "./discord";

const ROWAN: DiscordAccount = {
  id: "80351110224678912",
  username: "rowan.d",
  avatarUrl: "https://cdn.discordapp.com/avatars/80351110224678912/a1b2c3.png?size=64",
  defaultAvatarUrl: "https://cdn.discordapp.com/embed/avatars/5.png",
};

describe("discordProfileUrl", () => {
  it("is the user's profile", () => {
    expect(discordProfileUrl("80351110224678912")).toBe("https://discord.com/users/80351110224678912");
  });
});

describe("discordAccountsOf", () => {
  it("takes a packet's accounts by name", () => {
    expect(discordAccountsOf({ Rowan: ROWAN })).toEqual({ Rowan: ROWAN });
    expect(discordAccountsOf({})).toEqual({});
  });

  it("gives none for a packet without them, a signed-out spectator's", () => {
    for (const value of [undefined, null, "Rowan", 3, [ROWAN]]) {
      expect(discordAccountsOf(value)).toEqual({});
    }
  });

  it("leaves out an entry that is not an account", () => {
    const accounts = discordAccountsOf({
      Rowan: { ...ROWAN, extra: true },
      Ann: { ...ROWAN, username: 7 },
      Bob: { ...ROWAN, id: undefined },
      Cat: null,
      Dan: { ...ROWAN, avatarUrl: null },
      Eve: { ...ROWAN, defaultAvatarUrl: undefined },
    });
    expect(accounts).toEqual({ Rowan: ROWAN });
  });
});
