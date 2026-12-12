import { render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import SiteHeader, { type HeaderLinkProps, type SitePlace } from "./SiteHeader";
import { heldBack } from "./testClicks";

const nav = () => within(screen.getByRole("navigation", { name: "Site" }));
const marked = () =>
  nav()
    .getAllByRole("link")
    .filter((a) => a.getAttribute("aria-current") === "page")
    .map((a) => a.textContent);

/** A link component that marks what it draws, as the stats' StatsLink stands in for <a>. */
function DrawnLink(props: HeaderLinkProps) {
  return <a data-drawn="yes" {...props} />;
}

describe("SiteHeader", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("forwards its ref", () => {
    const ref = createRef<HTMLElement>();
    render(<SiteHeader ref={ref} current="play" />);
    expect(ref.current).toBe(screen.getByRole("banner"));
  });

  it("names its navigation Site, on the login page and the stats pages alike", () => {
    render(<SiteHeader current="play" />);
    expect(screen.getByRole("navigation")).toHaveAccessibleName("Site");
  });

  it("links to the four places, PLAY first", () => {
    render(<SiteHeader current={null} />);
    expect(screen.getByRole("banner")).toHaveTextContent("SECRET-HITLER");
    expect(nav().getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["PLAY", "/"],
      ["STATS", "/stats"],
      ["GAMES", "/games"],
      ["PLAYERS", "/players"],
    ]);
  });

  it("marks the place given", () => {
    const places: [SitePlace, string][] = [
      ["stats", "STATS"],
      ["games", "GAMES"],
      ["players", "PLAYERS"],
      ["play", "PLAY"],
    ];
    for (const [place, label] of places) {
      render(<SiteHeader current={place} />);
      expect(marked(), place).toEqual([label]);
      document.body.innerHTML = "";
    }
  });

  it("marks nothing without a place", () => {
    render(<SiteHeader current={null} />);
    expect(marked()).toEqual([]);
  });

  it("draws its in-page links with the link given", () => {
    render(<SiteHeader current="games" link={DrawnLink} />);
    const drawn = nav()
      .getAllByRole("link")
      .filter((a) => a.getAttribute("data-drawn") === "yes");
    expect(drawn.map((a) => [a.textContent, a.getAttribute("href"), a.className])).toEqual([
      ["STATS", "/stats", "site-nav-link"],
      ["GAMES", "/games", "site-nav-link"],
      ["PLAYERS", "/players", "site-nav-link"],
    ]);
    expect(nav().getByRole("link", { name: "GAMES" })).toHaveAttribute("aria-current", "page");
  });

  it("PLAY is always a plain link", () => {
    render(<SiteHeader current="play" link={DrawnLink} />);
    const play = nav().getByRole("link", { name: "PLAY" });
    expect(play).not.toHaveAttribute("data-drawn");
    expect(play).toHaveClass("site-nav-link");
    document.body.innerHTML = "";

    // The default links are the browser's own: no click is held back (a modified click opens a tab).
    render(<SiteHeader current="play" />);
    for (const link of nav().getAllByRole("link")) {
      expect(heldBack(link), link.textContent!).toBe(false);
      expect(heldBack(link, { ctrlKey: true }), link.textContent!).toBe(false);
    }
  });
});
