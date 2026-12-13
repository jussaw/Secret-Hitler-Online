import { useContext, useId, useState, type ReactNode } from "react";
import { headingTag, TitleLevelContext } from "./StatCard";
import { createMatchRegistry, MatchScope, StatQueryContext, useMatchCount } from "./StatSearchBox";

export interface StatGroupProps {
  /** The visible heading, one level above its cards' titles. */
  heading?: string;
  /** With no heading: the group's accessible name ("At a glance"). */
  label?: string;
  /** The group's own element's classes. */
  className?: string;
  /** The heading's classes, which give it its look whatever its level. */
  headingClassName?: string;
  children: ReactNode;
}

/**
 * A tab's sub-heading and the cards under it, in one element: a region named by its heading, or
 * by `label` where it has none. The heading is one level above the cards' titles
 * (`TitleLevelContext`): an `h2` over `h3` titles, an `h3` over `h4` ones. Its cards report to a
 * registry of its own (and to the section's above it, `MatchScope`), so under the stats page's
 * search it is `hidden`, its heading with it, when none of them matches.
 */
export function StatGroup({ heading, label, className, headingClassName, children }: StatGroupProps): JSX.Element {
  const headingId = useId();
  const Heading = headingTag(useContext(TitleLevelContext) - 1);
  const [registry] = useState(createMatchRegistry);
  const query = useContext(StatQueryContext);
  const { matches } = useMatchCount(registry);
  const nameAttributes = heading === undefined ? { "aria-label": label } : { "aria-labelledby": headingId };
  return (
    <section className={className} {...nameAttributes} hidden={query !== "" && matches === 0}>
      {heading !== undefined && (
        <Heading id={headingId} className={headingClassName}>
          {heading}
        </Heading>
      )}
      <MatchScope registry={registry}>{children}</MatchScope>
    </section>
  );
}

export default StatGroup;
