import type { Page } from "@playwright/test";

export const DESKTOP_SIZES = [
  { width: 1920, height: 1080 },
  { width: 1920, height: 937 },
  { width: 1600, height: 900 },
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
];

/**
 * Desktop windows squarer than 16:9 (5:4, 4:3 and 16:10 screens), where the roster column's width,
 * not the window's height, sets the size of the roster's text.
 */
export const SQUARE_DESKTOPS = [
  { width: 1280, height: 1024 },
  { width: 1280, height: 960 },
  { width: 1440, height: 900 },
  { width: 1600, height: 1280 },
  { width: 1680, height: 1050 },
];

/**
 * Windows narrower than 5:4 and at least 700px wide (half-screen desktop windows, upright monitors
 * and tablets, and near-square windows): the roster runs across the top, above the tracker, and
 * the game fits one screen.
 */
export const NARROW_WINDOWS = [
  { width: 960, height: 1080 }, // half a 1080p screen
  { width: 1280, height: 1440 }, // half a 1440p screen
  { width: 1080, height: 1920 }, // a 1080p monitor turned upright
  { width: 1279, height: 1024 }, // just narrower than 5:4
  { width: 1024, height: 1366 }, // iPad Pro, upright
  { width: 820, height: 1180 }, // iPad Air, upright
  { width: 744, height: 1133 }, // iPad mini, upright
  { width: 700, height: 900 }, // the narrowest
  { width: 800, height: 700 }, // a short window
  // Dragged windows, near square.
  { width: 903, height: 903 },
  { width: 990, height: 793 },
];

/** Two frames, so what a scroll, a resize or a ResizeObserver changed is drawn. */
export const twoFrames = (page: Page): Promise<void> =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

/** The narrowest phone supported, where the page may scroll down (but never sideways). */
export const NARROW_PHONE = { width: 320, height: 568 };

/**
 * The narrowest each board (the first #board image) may be, in CSS px, keyed "WxH", for every
 * player count. At the five desktop sizes these are 90% of the design mockup's widths; in the
 * other windows, the widths the round table reached before the roster replaced it.
 */
export const BOARD_FLOOR: Record<string, number> = {
  "1920x1080": 999,
  "1920x937": 867,
  "1600x900": 833,
  "1366x768": 710,
  "1280x720": 666,
  "1279x1024": 690,
  "1080x1920": 768,
  "1280x1440": 1023,
  "1024x1366": 775,
  "960x1080": 739,
  "820x1180": 592,
  "744x1133": 522,
  "700x900": 506,
  "800x700": 439,
  "903x903": 597,
  "990x793": 513,
};

/** The longest status line the game shows. */
export const LONG_STATUS =
  "Chancellor has motioned to veto the agenda. Waiting for the president to decide.";

/** Touch targets on phones are at least this many CSS px wide and tall. */
export const MIN_TARGET = 44;

/** Text fields' text is at least this many CSS px, so iOS Safari does not zoom in on focus. */
export const MIN_FIELD_TEXT = 16;

export type Box = { left: number; right: number; top: number; bottom: number };

/** Firefox lays boxes out unrounded, so boxes that touch can share a few millionths of a px. */
const TOUCHING = 0.01;

export const overlaps = (a: Box, b: Box) =>
  a.left < b.right - TOUCHING &&
  b.left < a.right - TOUCHING &&
  a.top < b.bottom - TOUCHING &&
  b.top < a.bottom - TOUCHING;

/** What `addPngDecoder` puts on the page's `globalThis`. */
export type PngDecoder = { decodePng: (base64: string) => Promise<ImageData> };

/**
 * Gives the page `decodePng`, which turns a base64 PNG (a screenshot) into canvas pixels, for page
 * functions that scan or compare screenshots. Call it before each one, since a navigation drops it.
 */
export async function addPngDecoder(page: Page): Promise<void> {
  await page.evaluate(() => {
    const decoder: PngDecoder = {
      decodePng: async (base64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${base64}`;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const context = canvas.getContext("2d")!;
        context.drawImage(img, 0, 0);
        return context.getImageData(0, 0, img.width, img.height);
      },
    };
    Object.assign(globalThis, decoder);
  });
}

/**
 * How far the page scrolls vertically: the larger of the document's and `body`'s scroll heights.
 * The window scrolls the page (App.css clips overflow-x on html and body, which makes neither a
 * scroll container, so the pinned headers stick to the window); `body` is measured too, as a
 * page that fits the window can still grow it.
 */
export function pageHeight(page: Page): Promise<number> {
  return page.evaluate(() =>
    Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)
  );
}

/**
 * Horizontal overflow. App.css clips overflow-x on html and body (`clip`, not `hidden`, so neither
 * scrolls), so the page never scrolls sideways and only the scroll widths show something too wide;
 * `offscreen` also lists every visible element that reaches more than 1px past either side of the
 * viewport, clipped or not.
 */
export function overflowX(page: Page): Promise<{ scrollWidth: number; offscreen: string[] }> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const offscreen: string[] = [];
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility !== "visible") continue;
      if (r.left < -1 || r.right > width + 1) {
        const id = el.id ? `#${el.id}` : "";
        offscreen.push(`${el.tagName.toLowerCase()}${id} [${Math.round(r.left)}, ${Math.round(r.right)}]`);
      }
    }
    return {
      scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      offscreen,
    };
  });
}

/**
 * Visible buttons, links in a button's look (`.button-link`: SIGN IN WITH DISCORD, SIGN IN TO
 * PLAY), text fields and selectable tiles or cards inside `scope` that are smaller than MIN_TARGET
 * in either direction, as `tag#id "text" WxH`.
 */
export function smallTargets(page: Page, scope: string): Promise<string[]> {
  return page.evaluate(
    ({ scope, min }) =>
      Array.from(document.querySelectorAll(scope), (root) =>
        Array.from(root.querySelectorAll("button, .button-link, input, .selectable"))
      )
        .flat()
        .flatMap((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility !== "visible") return [];
          if (r.width >= min && r.height >= min) return [];
          const text = (el.textContent ?? "").trim().slice(0, 20);
          return [`${el.tagName.toLowerCase()}#${el.id} "${text}" ${Math.round(r.width)}x${Math.round(r.height)}`];
        }),
    { scope, min: MIN_TARGET }
  );
}

/**
 * Visible links inside `scope` (plain links, which smallTargets leaves out, such as the site
 * header's STATS, GAMES, PLAYERS and PLAY) smaller than MIN_TARGET in either direction, as
 * `"text" WxH`. Throws when `scope` holds no link, so a check that finds none small has measured
 * something.
 */
export function smallLinks(page: Page, scope: string): Promise<string[]> {
  return page.evaluate(
    ({ scope, min }) => {
      const links = Array.from(document.querySelectorAll(`${scope} a`));
      if (links.length === 0) throw new Error(`no link in ${scope}`);
      return links.flatMap((a) => {
        const r = a.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || getComputedStyle(a).visibility !== "visible") return [];
        if (r.width >= min - 0.01 && r.height >= min - 0.01) return [];
        return [`"${(a.textContent ?? "").trim().slice(0, 20)}" ${Math.round(r.width)}x${Math.round(r.height)}`];
      });
    },
    { scope, min: MIN_TARGET }
  );
}

/**
 * Text fields inside `scope` (textareas and the inputs that take typed text, not a range slider or
 * a checkbox) whose text is smaller than MIN_FIELD_TEXT, as `input#id 13px`. Throws when `scope`
 * holds no text field, so a check that finds none small has measured something.
 */
export function smallFieldText(page: Page, scope: string): Promise<string[]> {
  return page.evaluate(
    ({ scope, min }) => {
      const typed = ["text", "search", "url", "tel", "email", "password", "number"];
      const fields = Array.from(
        document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`${scope} input, ${scope} textarea`)
      ).filter((el) => el instanceof HTMLTextAreaElement || typed.includes(el.type));
      if (fields.length === 0) throw new Error(`no text field in ${scope}`);
      return fields.flatMap((el) => {
        const size = parseFloat(getComputedStyle(el).fontSize);
        return size >= min ? [] : [`${el.tagName.toLowerCase()}#${el.id} ${size}px`];
      });
    },
    { scope, min: MIN_FIELD_TEXT }
  );
}

/**
 * Button labels inside `scope` (links in a button's look, `.button-link`, among them) that wrap
 * onto more than one line, as `"text" n lines`. Each text node is measured by itself, one rect per
 * line, so a button's icon is never counted as a line. Throws when `scope` shows no button label,
 * so a check that finds none wrapped has measured something.
 */
export function wrappedLabels(page: Page, scope: string): Promise<string[]> {
  return page.evaluate((scope) => {
    const wrapped: string[] = [];
    let labels = 0;
    for (const button of Array.from(document.querySelectorAll(`${scope} button, ${scope} .button-link`))) {
      const r = button.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(button).visibility !== "visible") continue;
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = (node.nodeValue ?? "").trim();
        if (!text) continue;
        labels++;
        const range = document.createRange();
        range.selectNodeContents(node);
        const lines = range.getClientRects().length;
        if (lines > 1) wrapped.push(`"${text}" ${lines} lines`);
      }
    }
    if (labels === 0) throw new Error(`no button label in ${scope}`);
    return wrapped;
  }, scope);
}

/**
 * The height the game table keeps for the round tracker (`--tracker-height`, GameScreen.css), read
 * from a hidden probe that takes it.
 */
export function trackerReserved(page: Page): Promise<number> {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "position: absolute; visibility: hidden; height: var(--tracker-height);";
    document.querySelector(".game-table")!.appendChild(probe);
    const height = probe.getBoundingClientRect().height;
    probe.remove();
    return height;
  });
}

/**
 * Shows `text` as the status line, measures the tracker, the boards and the page's height (as
 * pageHeight does), then puts the old line back. The tracker wraps "president" and "chancellor" in
 * spans, so the line can hold several text nodes: the first takes `text` and the rest are blanked.
 * Only React's own text nodes are edited (or a stand-in added), so later renders still reach them.
 */
export function withStatus(
  page: Page,
  text: string
): Promise<{ tracker: Box; boards: Box; height: number }> {
  return page.evaluate((text) => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const line = document.querySelector("#status-bar-text")!;
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    const nodes: Node[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
    if (nodes.length === 0) nodes.push(line.appendChild(document.createTextNode("")));
    const old = nodes.map((node) => node.nodeValue);
    nodes.forEach((node, i) => (node.nodeValue = i === 0 ? text : ""));
    const measured = {
      tracker: box(document.querySelector(".game-table > .round-tracker")!),
      boards: box(document.querySelector("#board-container")!),
      height: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
    };
    nodes.forEach((node, i) => (node.nodeValue = old[i]));
    return measured;
  }, text);
}

/**
 * Fills every empty `selector` element (default: the roster detail line) with `text` and empties
 * every full one, then puts the text back. Returns how far, in px, the furthest roster row or the
 * boards moved: nothing may move when a player becomes president or chancellor, is executed or
 * has their role shown.
 */
export function rowShift(
  page: Page,
  selector = ".roster-detail",
  text = "CHANCELLOR"
): Promise<number> {
  return page.evaluate(([target, fill]) => {
    const watched = [
      ...Array.from(document.querySelectorAll(".roster-row")),
      document.querySelector("#board-container")!,
    ];
    const boxes = () => watched.map((el) => el.getBoundingClientRect());
    const before = boxes();
    const details = Array.from(document.querySelectorAll(target));
    // Edit React's own text node (or a stand-in) so later renders still reach it.
    const nodes = details.map(
      (detail) => detail.firstChild ?? detail.appendChild(document.createTextNode(""))
    );
    const old = nodes.map((node) => node.nodeValue);
    nodes.forEach((node, i) => (node.nodeValue = old[i] ? "" : fill));
    const after = boxes();
    nodes.forEach((node, i) => (node.nodeValue = old[i]));
    return Math.max(
      0,
      ...before.map((b, i) =>
        Math.max(
          Math.abs(after[i].left - b.left),
          Math.abs(after[i].top - b.top),
          Math.abs(after[i].right - b.right),
          Math.abs(after[i].bottom - b.bottom)
        )
      )
    );
  }, [selector, text]);
}

/**
 * What is wrong with the Discord account `name`'s row shows under its name (#141, desktops and
 * tall windows): not exactly one row showing one, or not that row; a phone's pill open as well;
 * its picture not drawn; the line, its picture or its username past the row's text column or the
 * row; or the username squeezed, neither drawn whole nor cut by its ellipsis at the column's end.
 */
export function rosterDiscordLineProblems(page: Page, name: string): Promise<string[]> {
  return page.evaluate((name) => {
    const row = Array.from(document.querySelectorAll<HTMLElement>("li.roster-row[data-player]")).find(
      (li) => li.dataset.player === name
    );
    const lines = document.querySelectorAll<HTMLElement>(".roster-discord-line");
    if (!row) return [`no row for ${name}`];
    if (lines.length !== 1) return [`${lines.length} rows show a Discord account`];
    const line = lines[0];
    const problems: string[] = [];
    if (line.closest("li") !== row) problems.push("the account is another row's");
    if (document.querySelector(".roster-discord")) problems.push("a pill is open as well");
    const picture = line.querySelector<HTMLImageElement>(".roster-discord-line-picture");
    const username = line.querySelector<HTMLElement>(".roster-discord-line-name");
    if (!picture || !picture.complete || picture.naturalWidth === 0) problems.push("its picture is not drawn");
    const show = (b: DOMRect) =>
      `[${Math.round(b.left)}, ${Math.round(b.top)}, ${Math.round(b.right)}, ${Math.round(b.bottom)}]`;
    const r = row.getBoundingClientRect();
    const column = line.parentElement!.getBoundingClientRect();
    const parts = [
      ["the line", line],
      ["the picture", picture],
      ["the username", username],
    ] as const;
    for (const [what, el] of parts) {
      if (!el) continue;
      const b = el.getBoundingClientRect();
      if (b.left < column.left - 0.5 || b.right > column.right + 0.5) {
        problems.push(`${what} ${show(b)} runs past the name's column ${show(column)}`);
      }
      if (b.top < r.top - 0.5 || b.bottom > r.bottom + 0.5) problems.push(`${what} ${show(b)} runs past its row ${show(r)}`);
    }
    if (!username) problems.push("no username");
    else {
      const b = username.getBoundingClientRect();
      const whole = username.scrollWidth <= username.clientWidth;
      if (b.width < 1 || (!whole && b.right < column.right - 1)) {
        problems.push(`the username ${show(b)} is squeezed in the name's column ${show(column)}`);
      }
    }
    return problems;
  }, name);
}

/**
 * What is wrong with the roster's open Discord pill on a phone's compact rows (#141), which
 * `name`'s row opened: not exactly one pill open, or not that row's; a link in it; the drawn pill
 * or its caret not wholly inside the window; the username past the drawn pill; the pill over its
 * own row; or its caret not between the row and the pill, pointing at the row. `side` is the side
 * of the row the pill stands on (`is-below`, `is-above`).
 */
export function rosterPillProblems(page: Page, name: string): Promise<{ side: string; problems: string[] }> {
  return page.evaluate((name) => {
    const row = Array.from(document.querySelectorAll<HTMLElement>("li.roster-row[data-player]")).find(
      (li) => li.dataset.player === name
    );
    const open = document.querySelectorAll<HTMLElement>(".roster-discord");
    if (!row) return { side: "", problems: [`no row for ${name}`] };
    if (open.length !== 1) return { side: "", problems: [`${open.length} pills open`] };
    const wrapper = open[0];
    const side = Array.from(wrapper.classList).find((c) => c.startsWith("is-")) ?? "";
    const problems: string[] = [];
    if (wrapper.parentElement !== row) problems.push("the pill is another row's");
    if (wrapper.querySelector("a")) problems.push("the pill is a link");
    if (getComputedStyle(wrapper).visibility !== "visible") problems.push("the pill is hidden");
    const r = row.getBoundingClientRect();
    const pill = wrapper.querySelector(".player-discord-pill")!.getBoundingClientRect();
    const text = wrapper.querySelector(".player-discord-name")!.getBoundingClientRect();
    const caret = wrapper.querySelector(".roster-discord-caret")!.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    const show = (b: DOMRect) =>
      `[${Math.round(b.left)}, ${Math.round(b.top)}, ${Math.round(b.right)}, ${Math.round(b.bottom)}]`;
    for (const [what, b] of [["pill", pill], ["caret", caret]] as const) {
      if (b.left < 0 || b.top < 0 || b.right > width || b.bottom > height) {
        problems.push(`the ${what} ${show(b)} is not inside the window ${width}x${height}`);
      }
    }
    if (text.left < pill.left || text.right > pill.right + 0.5 || text.top < pill.top || text.bottom > pill.bottom + 0.5) {
      problems.push(`the username ${show(text)} runs past its pill ${show(pill)}`);
    }
    if (pill.left < r.right - 0.5 && r.left < pill.right - 0.5 && pill.top < r.bottom - 0.5 && r.top < pill.bottom - 0.5) {
      problems.push(`the pill ${show(pill)} is over its row ${show(r)}`);
    }
    const middleX = (caret.left + caret.right) / 2;
    const pointsAtRow = middleX > r.left && middleX < r.right;
    const between =
      side === "is-below"
        ? caret.top >= r.bottom - 1 && caret.bottom <= pill.top + 8 && pointsAtRow
        : side === "is-above" && caret.bottom <= r.top + 1 && caret.top >= pill.bottom - 8 && pointsAtRow;
    if (!between) problems.push(`the caret ${show(caret)} does not point at the row ${show(r)} (${side})`);
    return { side, problems };
  }, name);
}

/**
 * Moves the mouse from inside `name`'s row across the gap onto its open Discord pill (#141, a
 * short window's compact rows), on the side `rosterPillProblems` gave, 2px at a time and through
 * the caret, as a hand does, so any row the crossing comes over gets its pointer events. Gives a
 * function that moves it back in one jump, which stays inside the row (the pill is part of it).
 */
export async function crossOntoPill(page: Page, name: string, side: string): Promise<() => Promise<void>> {
  const row = await page.locator(`li.roster-row[data-player="${name}"]`).boundingBox();
  const pill = await page.locator(".roster-discord .player-discord-pill").boundingBox();
  const caret = await page.locator(".roster-discord-caret").boundingBox();
  if (!row || !pill || !caret) throw new Error(`crossOntoPill: ${name}'s row, pill or caret is not drawn`);
  const x = caret.x + caret.width / 2;
  const [from, to] =
    side === "is-below"
      ? [{ x, y: row.y + row.height - 4 }, { x, y: pill.y + 4 }]
      : side === "is-above"
        ? [{ x, y: row.y + 4 }, { x, y: pill.y + pill.height - 4 }]
        : [];
  if (!from || !to) throw new Error(`crossOntoPill: no side ${side}`);
  await page.mouse.move(from.x, from.y);
  await page.mouse.move(to.x, to.y, { steps: Math.ceil(Math.abs(to.y - from.y) / 2) });
  return () => page.mouse.move(from.x, from.y);
}

/**
 * What is wrong with the open watching list (#142) at the current size, as lines: the list not
 * wholly inside the window or not over the page (the element at its middle is not its own), a row
 * or the last line past the list's sides, a username past its pill or a pill past its row; and,
 * scrolled to its end, its last part not in view inside it. Leaves it scrolled back to its top.
 */
export function watchingListProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const list = document.querySelector<HTMLElement>(".watching-list");
    if (!list) return ["no list open"];
    const problems: string[] = [];
    const show = (b: DOMRect) =>
      `[${Math.round(b.left)}, ${Math.round(b.top)}, ${Math.round(b.right)}, ${Math.round(b.bottom)}]`;
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    const box = list.getBoundingClientRect();
    if (box.left < 0 || box.top < 0 || box.right > width + 0.5 || box.bottom > height + 0.5) {
      problems.push(`the list ${show(box)} is not inside the window ${width}x${height}`);
    }
    const middle = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2);
    if (!middle || !list.contains(middle)) problems.push(`the list's middle shows ${middle?.className ?? "nothing"}`);
    const inside = (outer: DOMRect, inner: DOMRect) =>
      inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;
    for (const part of list.querySelectorAll<HTMLElement>(".watching-row, .watching-more, .watching-head")) {
      if (!inside(box, part.getBoundingClientRect())) {
        problems.push(`"${part.textContent?.slice(0, 20)}" ${show(part.getBoundingClientRect())} runs past the list ${show(box)}`);
      }
    }
    for (const row of list.querySelectorAll<HTMLElement>(".watching-row")) {
      const r = row.getBoundingClientRect();
      const pill = row.querySelector(".player-discord-pill")?.getBoundingClientRect();
      const name = row.querySelector(".player-discord-name")?.getBoundingClientRect();
      if (!pill || !name) continue;
      if (!inside(r, pill) || pill.top < r.top - 0.5 || pill.bottom > r.bottom + 0.5) {
        problems.push(`${row.dataset.watcher}'s pill ${show(pill)} runs past its row ${show(r)}`);
      }
      if (!inside(pill, name) || name.top < pill.top - 0.5 || name.bottom > pill.bottom + 0.5) {
        problems.push(`${row.dataset.watcher}'s username ${show(name)} runs past its pill ${show(pill)}`);
      }
    }
    list.scrollTop = list.scrollHeight;
    const last = list.lastElementChild!.getBoundingClientRect();
    const view = list.getBoundingClientRect();
    if (last.bottom > view.bottom + 0.5 || last.top < view.top - 0.5) {
      problems.push(`scrolled to its end, the list ${show(view)} does not show its last part ${show(last)}`);
    }
    list.scrollTop = 0;
    return problems;
  });
}

/**
 * The header's box, every roster row's, the boards' and the lobby's main column's, once the page
 * has settled (after a new window size or a new page): the same two frames apart. Opening the
 * watching list (#142) changes none of them.
 */
export async function settledPageBoxes(page: Page): Promise<string[]> {
  const boxes = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll("header, .roster-row, #board-container, .lobby-main")).map((el) => {
        const b = el.getBoundingClientRect();
        return [b.left, b.top, b.right, b.bottom].map((edge) => edge.toFixed(1)).join(",");
      })
    );
  for (let last = await boxes(); ; ) {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const next = await boxes();
    if (JSON.stringify(next) === JSON.stringify(last)) return next;
    last = next;
  }
}
