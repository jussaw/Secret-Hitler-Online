import type { KeyboardEvent, ReactNode } from "react";
import "./ChartFocus.css";

export interface ChartFocusProps {
  /** The chart's own class: `bar-chart`, `calendar-heatmap`, `line-chart-focus`. */
  className: string;
  /** The chart's name, as its image has. */
  label: string;
  /** The details shown, which a screen reader hears as they change; "" for none. */
  status: string;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  /**
   * The focus left: the chart lets its details go. The line chart passes none, as its whole box,
   * its legend included, lets them go.
   */
  onBlur?: () => void;
  children: ReactNode;
}

/**
 * Where ← and → (a step), Home and End (the first and last) take the details along `count` items
 * from `current` (null for none shown: → starts at the first, ← at the last); null for another
 * key or no items.
 */
export function stepTo(key: string, current: number | null, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowRight":
      return current === null ? 0 : Math.min(count - 1, current + 1);
    case "ArrowLeft":
      return current === null ? count - 1 : Math.max(0, current - 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/**
 * The box of a chart whose keys move its details (`BarChart`, `CalendarHeatmap`, `LineChart`): a
 * group named by the chart's label that takes the keyboard's focus, with the stats' focus outline,
 * around the chart's `ChartFrame`, and a hidden status line that a screen reader hears as the
 * details change.
 */
export function ChartFocus({ className, label, status, onKeyDown, onBlur, children }: ChartFocusProps): JSX.Element {
  return (
    <div className={`chart-focus ${className}`} role="group" aria-label={label} tabIndex={0} onKeyDown={onKeyDown} onBlur={onBlur}>
      {children}
      <p className="chart-focus-status" role="status">
        {status}
      </p>
    </div>
  );
}

export default ChartFocus;
