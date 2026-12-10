import { useState, type ReactNode } from "react";
import { discordProfileUrl, discordTitle, type DiscordAccount } from "./discord";
import "./DiscordPill.css";

/**
 * A Discord account's picture, which is not read out: one that fails gives way to Discord's
 * default one, and that one to none.
 */
export function DiscordPicture({ account, className }: { account: DiscordAccount; className: string }) {
  const fallback = account.defaultAvatarUrl;
  const [picture, setPicture] = useState<string | null>(account.avatarUrl);
  const failed = () => setPicture((shown) => (shown !== null && shown !== fallback ? fallback : null));
  return picture === null ? null : (
    <img className={className} src={picture} alt="" width={20} height={20} onError={failed} />
  );
}

/**
 * A person's Discord account (Phase 28, #141): their picture and username in a grey pill. On their
 * stats page it is a link to their Discord profile in a new tab; a phone's roster pill
 * (`link={false}`) is not. It does not say Discord (no Discord logo: no new art), so its title
 * does, and the link's accessible name. `children`, such as the roster's caret, are drawn inside
 * the drawn pill.
 */
export function DiscordPill({
  account,
  link = true,
  children,
}: {
  account: DiscordAccount;
  link?: boolean;
  children?: ReactNode;
}): JSX.Element {
  const title = discordTitle(account.username);
  const pill = (
    <span className="player-discord-pill">
      <DiscordPicture account={account} className="player-discord-picture" />
      <span className="player-discord-name">{account.username}</span>
      {children}
    </span>
  );
  return link ? (
    <a
      className="player-discord"
      href={discordProfileUrl(account.id)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${account.username} on Discord`}
      title={title}
    >
      {pill}
    </a>
  ) : (
    <span className="player-discord" title={title}>
      {pill}
    </span>
  );
}
