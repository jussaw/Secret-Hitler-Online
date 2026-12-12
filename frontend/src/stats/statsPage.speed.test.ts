import { describe, expect, it } from "vitest";
import { computeActivity } from "./activity";
import { computeCards } from "./cards";
import { DEFAULT_FILTER } from "./counting";
import { computeEndings } from "./endings";
import { computeOverview } from "./overview";
import { computePowers } from "./powers";
import { computeRecords } from "./records";
import { computeRivals } from "./rivals";
import { computeRoles } from "./roles";
import { generateData } from "./testGames";
import { timeOnThread } from "./testTiming";
import { computeTiming, fastestVoter } from "./timing";
import { computeTrophies, trophyHolders } from "./trophies";
import { buildStats } from "./useStats";
import { computeVotes } from "./votes";

/**
 * The one stats page draws all seven sections when the records come, so its modules all run on
 * the first load (#140): held, as each tab's own check holds its module, well under a second at
 * 1,000 games, by the thread's time (#101).
 */
describe("the stats page's speed", () => {
  it("theSectionsModulesStayWellUnderASecond", () => {
    // A context of its own, made before the timed part and read by no module before it, so the
    // modules' memos (keyed on the counted games) start empty and the time is real work.
    const stats = buildStats(generateData(1000, 7), DEFAULT_FILTER);
    expect(stats.counted.length).toBeGreaterThan(500);
    const latest = stats.counted.reduce((most, game) => Math.max(most, game.endedAt), 0);
    const now = latest + 60 * 60 * 1000;
    const zone = "UTC";
    const { ms } = timeOnThread(() => {
      computeOverview(stats, now, zone); // OVERVIEW
      computeRoles(stats.counted); // ROLES & CARDS
      computeCards(stats.counted);
      computeVotes(stats.counted); // VOTES & POWERS
      computePowers(stats.counted);
      computeRivals(stats.counted, stats.names); // RIVALS
      computeEndings(stats.counted); // ENDINGS
      computeActivity(stats.counted, now, zone); // ACTIVITY
      fastestVoter(computeTiming(stats.counted), stats.names);
      computeRecords(stats.counted, stats.elo, now, zone); // RECORDS
      trophyHolders(computeTrophies(stats, now, zone), stats.names);
    });
    expect(ms).toBeLessThan(1000);
  });
});
