import { useState, type ReactNode } from "react";
import { discordProfileUrl, type DiscordAccount } from "./discord";
import "./DiscordPill.css";

/**
 * A person's Discord account (Phase 28, #141): their picture and username in a grey pill, a link
 * to their Discord profile in a new tab, beside their name on their stats page and beside their
 * roster row in the lobby and the game. It does not say Discord (no Discord logo: no new art), so
 * its accessible name and title do. A picture that fails gives way to Discord's default one, and
 * that one to none. `children`, such as the roster's caret, are drawn inside the drawn pill, which
 * in the stacked query is smaller than its 44px link.
 */
export function DiscordPill({ account, children }: { account: DiscordAccount; children?: ReactNode }): JSX.Element {
  const fallback = account.defaultAvatarUrl;
  const [picture, setPicture] = useState<string | null>(account.avatarUrl);
  const failed = () => setPicture((shown) => (shown !== null && shown !== fallback ? fallback : null));
  return (
    <a
      className="player-discord"
      href={discordProfileUrl(account.id)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${account.username} on Discord`}
      title={`Discord: ${account.username}`}
    >
      <span className="player-discord-pill">
        {picture !== null && (
          <img className="player-discord-picture" src={picture} alt="" width={20} height={20} onError={failed} />
        )}
        <span className="player-discord-name">{account.username}</span>
        {children}
      </span>
    </a>
  );
}
