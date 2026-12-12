import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";
import { navigate } from "./routes";

export type StatsLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  children?: ReactNode;
};

/** A press the page may take: the main button with no modifier key (else a new tab or window, a download). */
export const isPlainClick = (event: MouseEvent): boolean =>
  event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;

/**
 * The stats' one in-page link: an `<a href>`, so it can be opened in a new tab, copied or
 * bookmarked, whose plain click moves the page in place (`navigate`) instead of reloading it.
 * A click with another button or a modifier key, or on a link with a `target`, is the browser's.
 * Every other prop (`className`, `aria-*`, …) goes to the `<a>`.
 */
export function StatsLink({ href, onClick, children, ...rest }: StatsLinkProps): JSX.Element {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (!isPlainClick(event) || rest.target) return;
    event.preventDefault();
    navigate(href);
  };
  return (
    <a href={href} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}

export default StatsLink;
