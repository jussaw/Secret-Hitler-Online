import { expect, test } from "@playwright/test";
import { isVictory, openTable, play } from "./driveGame";

/**
 * The president's hand, the chancellor's hand and the peek go only to the seat holding them
 * (ShrimpCryptid/Secret-Hitler-Online#208): every packet each raw-socket seat of a real game
 * receives is checked for another seat's.
 */

test("each hand and the peek reach only the seat holding them", async ({ baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "no page: one project is enough");
  test.setTimeout(180_000);
  // Five seats: the peek is a power of five or six only.
  const table = await openTable(baseURL!, 5);
  try {
    const victory = await play(table);
    expect(isVictory(victory.state), victory.state).toBe(true);
    expect(table.handsLeaked(), "hands sent to other seats").toEqual([]);
    expect(table.handsHeld(), "hands that reached their holder").toEqual([
      "chancellorChoices",
      "peek",
      "presidentChoices",
    ]);
  } finally {
    table.close();
  }
});
