import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  discordProfileUrl,
  parseDiscordPlayers,
  resetDiscordPlayersForTests,
  STATS_DISCORD_PATH,
  useDiscordPlayer,
  type DiscordPlayer,
} from "./discord";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const ROWAN: DiscordPlayer = {
  number: 1,
  id: "80351110224678912",
  username: "rowan.d",
  avatarUrl: "https://cdn.discordapp.com/avatars/80351110224678912/a1b2c3.png?size=64",
  defaultAvatarUrl: "https://cdn.discordapp.com/embed/avatars/5.png",
};
const BO: DiscordPlayer = {
  number: 3,
  id: "222",
  username: "bo_b",
  avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
  defaultAvatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};
const LIST = { players: [ROWAN, BO] };

/** A promise and the function that resolves it. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe("parseDiscordPlayers", () => {
  it("takes a good list", () => {
    expect(parseDiscordPlayers(LIST)).toEqual([ROWAN, BO]);
    expect(parseDiscordPlayers({ players: [] })).toEqual([]);
  });

  it("refuses a malformed one", () => {
    expect(() => parseDiscordPlayers(null)).toThrow("players");
    expect(() => parseDiscordPlayers({})).toThrow("players");
    expect(() => parseDiscordPlayers({ players: [{ ...ROWAN, number: "1" }] })).toThrow("players[0].number");
    expect(() => parseDiscordPlayers({ players: [ROWAN, { ...BO, username: 7 }] })).toThrow("players[1].username");
    expect(() => parseDiscordPlayers({ players: [{ ...ROWAN, id: undefined }] })).toThrow("players[0].id");
    expect(() => parseDiscordPlayers({ players: [{ ...ROWAN, avatarUrl: null }] })).toThrow("players[0].avatarUrl");
    expect(() => parseDiscordPlayers({ players: [{ ...ROWAN, defaultAvatarUrl: undefined }] })).toThrow(
      "players[0].defaultAvatarUrl"
    );
  });
});

describe("discordProfileUrl", () => {
  it("is the user's profile", () => {
    expect(discordProfileUrl("80351110224678912")).toBe("https://discord.com/users/80351110224678912");
  });
});

describe("useDiscordPlayer", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    resetDiscordPlayersForTests();
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("gives null, then the player once the list comes", async () => {
    const answer = deferred<Response>();
    const fn = vi.fn((_url: string) => answer.promise);
    vi.stubGlobal("fetch", fn);
    const { result } = renderHook(() => useDiscordPlayer(1));
    expect(result.current).toBeNull();
    expect(String(fn.mock.calls[0][0]).endsWith(STATS_DISCORD_PATH)).toBe(true);
    expect(STATS_DISCORD_PATH).toBe("/api/stats/discord");
    answer.resolve(json(LIST));
    await waitFor(() => expect(result.current).toEqual(ROWAN));
  });

  it("gives null for a player the list lacks", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(LIST)));
    const { result } = renderHook(() => useDiscordPlayer(2));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current).toBeNull();
  });

  it("asks once per page load, and follows the page's player", async () => {
    const fn = vi.fn(async () => json(LIST));
    vi.stubGlobal("fetch", fn);
    const first = renderHook(() => useDiscordPlayer(1));
    const second = renderHook(() => useDiscordPlayer(3));
    await waitFor(() => expect(first.result.current).toEqual(ROWAN));
    await waitFor(() => expect(second.result.current).toEqual(BO));
    const moving = renderHook(({ n }) => useDiscordPlayer(n), { initialProps: { n: 1 } });
    expect(moving.result.current).toEqual(ROWAN); // the list is in already
    moving.rerender({ n: 3 });
    expect(moving.result.current).toEqual(BO);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("treats a failure as no list, and asks again on the next mount", async () => {
    const fn = vi
      .fn()
      .mockResolvedValueOnce(json({ error: "down" }, 503))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response("<html>Bad gateway</html>", { status: 200 }))
      .mockResolvedValueOnce(json({ players: "nope" }))
      .mockResolvedValueOnce(json(LIST));
    vi.stubGlobal("fetch", fn);
    for (let call = 1; call <= 4; call++) {
      const { result, unmount } = renderHook(() => useDiscordPlayer(1));
      await waitFor(() => expect(warn).toHaveBeenCalledTimes(call));
      expect(result.current).toBeNull();
      unmount();
    }
    expect(String(warn.mock.calls[2][1])).toContain("not JSON");
    const { result } = renderHook(() => useDiscordPlayer(1));
    await waitFor(() => expect(result.current).toEqual(ROWAN));
    expect(fn).toHaveBeenCalledTimes(5);
  });

  it("asks again for the next player after a failure, the page staying mounted", async () => {
    const fn = vi.fn().mockResolvedValueOnce(json({ error: "down" }, 503)).mockResolvedValueOnce(json(LIST));
    vi.stubGlobal("fetch", fn);
    const { result, rerender } = renderHook(({ n }) => useDiscordPlayer(n), { initialProps: { n: 1 } });
    await waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    expect(result.current).toBeNull();
    rerender({ n: 3 });
    await waitFor(() => expect(result.current).toEqual(BO));
    rerender({ n: 1 });
    expect(result.current).toEqual(ROWAN);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
