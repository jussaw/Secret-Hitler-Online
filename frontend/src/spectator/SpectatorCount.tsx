import { useEffect, useId, useRef, useState } from "react";
import { Eye } from "lucide-react";
import type { DiscordAccount } from "../discord/discord";
import { DiscordPill } from "../discord/DiscordPill";
import { unnamedLine, watcherCount, type Watchers } from "./watchers";
import "./SpectatorCount.css";

type Props = {
  /** Who is watching, as the last packet said. */
  watchers: Watchers;
  /** The Discord accounts the last packet carried, by name: none for a signed-out viewer. */
  discordAccounts?: Record<string, DiscordAccount>;
};

/**
 * How many people are watching, at the left of the lobby and game headers: Lucide's eye and the
 * number, a button that opens the list of who is watching under it, over the page (#142). Nothing
 * shows while nobody watches.
 */
export default function SpectatorCount({ watchers, discordAccounts }: Props) {
  const count = watcherCount(watchers);
  // Mounted afresh whenever the count rises from nobody, so the list starts closed then.
  return count > 0 ? <WatchingEye watchers={watchers} discordAccounts={discordAccounts ?? {}} /> : null;
}

function WatchingEye({ watchers, discordAccounts }: Required<Props>) {
  const count = watcherCount(watchers);
  const label = `${count} ${count === 1 ? "spectator" : "spectators"} watching`;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    // A press outside the eye and its list closes it, as the speaker's slider closes.
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      // The focus goes back to the eye from the list, or from nowhere; never out of a prompt.
      const focused = document.activeElement;
      if (!focused || focused === document.body || root.current?.contains(focused)) button.current?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <>
      {/* Never drawn, and outside the eye, whose text stays the number: a screen reader hears the
          count change, as it did before the eye was a button. */}
      <span className="spectator-status" role="status">
        {label}
      </span>
      <div ref={root} className={"spectator-count" + (open ? " open" : "")}>
        <span className="spectator-face" aria-hidden="true">
          <Eye className="spectator-icon" />
          <span>{count}</span>
        </span>
        {/* Drawn over the eye and the number, and a 44px target in the stacked query, where it
            hangs below a header shorter than that while they stay centred on the header. */}
        <button
          ref={button}
          type="button"
          className="spectator-toggle"
          aria-label={label}
          title={open ? undefined : `${count} watching`}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          onClick={() => setOpen((shown) => !shown)}
        />
        {open && <WatchingList id={listId} watchers={watchers} discordAccounts={discordAccounts} />}
      </div>
    </>
  );
}

/**
 * The list of who is watching: WATCHING and the count, a row per signed-in watcher with the name
 * they chose (the viewer's own marked) and, for a signed-in viewer, their Discord pill, a link to
 * their profile; then a line counting those it cannot name.
 */
function WatchingList({ id, watchers, discordAccounts }: Required<Props> & { id: string }) {
  return (
    <div id={id} className="watching-list" role="region" aria-label="Watching">
      <div className="watching-head">
        <span>WATCHING</span>
        <span className="watching-count">{watcherCount(watchers)}</span>
      </div>
      {watchers.names.length > 0 && (
        <ul className="watching-names">
          {watchers.names.map((name) => {
            const account = discordAccounts[name];
            return (
              <li key={name} className="watching-row" data-watcher={name}>
                <span className="watching-name">
                  {name}
                  {name === watchers.you && <span className="watching-you"> (you)</span>}
                </span>
                {account && <DiscordPill account={account} />}
              </li>
            );
          })}
        </ul>
      )}
      {watchers.unnamed > 0 && <p className="watching-more">{unnamedLine(watchers)}</p>}
    </div>
  );
}
