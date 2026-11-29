import { useState } from "react";
import { defaultAvatarUrl, discordProfileUrl, type DiscordPlayer } from "../discord";
import "./DiscordPill.css";

/**
 * A player's Discord account beside their name (Phase 28): their picture and username in a grey
 * pill, a link to their Discord profile in a new tab. It does not say Discord (no Discord logo: no
 * new art), so its accessible name and title do. A picture that fails gives way to Discord's
 * default one, and that one to none.
 */
export function DiscordPill({ player }: { player: DiscordPlayer }): JSX.Element {
  const fallback = defaultAvatarUrl(player.id);
  const [picture, setPicture] = useState<string | null>(player.avatarUrl);
  const failed = () => setPicture((shown) => (shown !== null && shown !== fallback ? fallback : null));
  return (
    <a
      className="player-discord"
      href={discordProfileUrl(player.id)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${player.username} on Discord`}
      title={`Discord: ${player.username}`}
    >
      <span className="player-discord-pill">
        {picture !== null && (
          <img className="player-discord-picture" src={picture} alt="" width={20} height={20} onError={failed} />
        )}
        <span className="player-discord-name">{player.username}</span>
      </span>
    </a>
  );
}
