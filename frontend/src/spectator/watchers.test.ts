import { expect, test } from "vitest";
import { unnamedLine, watcherCount, watchersOf } from "./watchers";

test("reads a packet's watchers", () => {
  const watchers = watchersOf({ names: ["Rowan", "Sam"], you: "Sam", unnamed: 1 }, 4);
  expect(watchers).toEqual({ names: ["Rowan", "Sam"], you: "Sam", unnamed: 1 });
  expect(watcherCount(watchers)).toBe(3);
});

test("a packet without watchers, an older server's, counts its spectators and names nobody", () => {
  expect(watchersOf(undefined, 3)).toEqual({ names: [], you: null, unnamed: 3 });
  expect(watchersOf(undefined, undefined)).toEqual({ names: [], you: null, unnamed: 0 });
  expect(watchersOf(null, -1)).toEqual({ names: [], you: null, unnamed: 0 });
  expect(watchersOf(["Rowan"], 1)).toEqual({ names: [], you: null, unnamed: 1 });
});

test("a malformed entry is read as far as it goes", () => {
  expect(watchersOf({ names: ["Rowan", 7, null, "Sam"], unnamed: "2" }, 9)).toEqual({
    names: ["Rowan", "Sam"],
    you: null,
    unnamed: 0,
  });
  expect(watchersOf({ names: "Rowan", unnamed: 1.5 }, 2)).toEqual({ names: [], you: null, unnamed: 0 });
  // A `you` that is not among the names marks nobody.
  expect(watchersOf({ names: ["Rowan"], you: "Sam", unnamed: 0 }, 1).you).toBeNull();
});

test("the last line counts the watchers the list cannot name", () => {
  expect(unnamedLine({ names: ["Rowan"], you: null, unnamed: 1 })).toBe("and 1 more, not signed in");
  expect(unnamedLine({ names: ["Rowan"], you: null, unnamed: 3 })).toBe("and 3 more, not signed in");
  expect(unnamedLine({ names: [], you: null, unnamed: 2 })).toBe("2 not signed in");
});
