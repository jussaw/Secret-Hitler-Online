import type { TabId } from "../routes";
import type { StatsContext } from "../useStats";
import { ActivityTab } from "./ActivityTab";
import { EndingsTab } from "./EndingsTab";
import { OverviewTab } from "./OverviewTab";
import { RecordsTab } from "./RecordsTab";
import { RivalsTab } from "./RivalsTab";
import { RolesTab } from "./RolesTab";
import { VotesTab } from "./VotesTab";

/** A stats tab: its route, its section button's label, its heading as a section, and its page. */
export interface StatsTab {
  id: TabId;
  label: string;
  /** The section's name in words ("Roles & cards"), its heading on the one stats page. */
  heading: string;
  Component: (props: { stats: StatsContext }) => JSX.Element;
}

/**
 * The seven tabs, in the order of the stats page's sections and their buttons. Each phase fills
 * its own tab's file.
 */
export const TABS: readonly StatsTab[] = [
  { id: "overview", label: "OVERVIEW", heading: "Overview", Component: OverviewTab },
  { id: "roles", label: "ROLES & CARDS", heading: "Roles & cards", Component: RolesTab },
  { id: "votes", label: "VOTES & POWERS", heading: "Votes & powers", Component: VotesTab },
  { id: "rivals", label: "RIVALS", heading: "Rivals", Component: RivalsTab },
  { id: "endings", label: "ENDINGS", heading: "Endings", Component: EndingsTab },
  { id: "activity", label: "ACTIVITY", heading: "Activity", Component: ActivityTab },
  { id: "records", label: "RECORDS", heading: "Records", Component: RecordsTab },
];
