import { useId, useRef, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Bot } from "lucide-react";
import PlayerBase from "../assets/player-base.png";
import portraits, { defaultPortrait, portraitsAltText } from "../assets";
import { discordTitle } from "../discord/discord";
import { DiscordPicture } from "../discord/DiscordPill";
import { usePhoneLayout } from "./phoneLayout";
import RosterPill from "./RosterPill";
import type { RowDiscord } from "./useRosterDiscord";
import "./PlayerRoster.css";

export type RosterRowProps = {
  name: string;
  icon: string; // portrait id, e.g. "p3" or "p_default"
  isUser: boolean;
  disabled: boolean; // darkened, as an executed player
  detail: string; // the line under the name, "" for none
  detailClass: string; // "office" | "role-liberal" | "role-fascist" | ""
  tag: string; // the compact rows' tag: "PRES" | "CHAN" | "HOST" | ""
  roleIcon?: { src: string; alt: string };
  status: ReactNode; // the right slot: a vote or busy image, or null
  /**
   * A bot the lobby's game will seat (#70): Lucide's robot on a plain tile in place of the
   * portrait (`icon` is not read), `is-bot` for the dashed look (LobbyScreen.css), and `data-bot`
   * in place of `data-player`.
   */
  bot?: boolean;
  /**
   * The person's Discord account and the roster's `ShownAccount` (#141), for a signed-in viewer
   * and a person with an account: a mouse over the row, a tap on it or its name's focus shows the
   * account, in place of the detail line on desktop and in tall windows and in a pill by the row
   * on a phone's compact rows, which have no detail line. Both are drawn for the eye only: the
   * name is described with the account for screen readers, and a covered detail line is still
   * read. The row then has no `title`, whose tooltip would cover the account.
   */
  discord?: RowDiscord;
};

/** One roster row: portrait, name, detail line, tag and status slot. Shared by the game and the lobby. */
export default function RosterRow(props: RosterRowProps) {
  const row = useRef<HTMLLIElement>(null);
  const phone = usePhoneLayout();
  const description = useId();
  const className =
    "roster-row" + (props.bot ? " is-bot" : "") + (props.isUser ? " is-user" : "") + (props.disabled ? " is-disabled" : "");
  const icon = portraits[props.icon] ? props.icon : defaultPortrait; // an unknown id shows the default
  const name = props.bot ? { "data-bot": props.name } : { "data-player": props.name };
  const discord = props.bot ? undefined : props.discord;
  const shown = discord?.shown;
  const open = shown !== undefined && shown.open === props.name;
  const swapped = open && discord && !phone;
  // A touch's own enter and leave come with every tap: only a mouse or a pen hovers.
  const hovers = (event: PointerEvent) => event.pointerType !== "touch";
  const events = shown && {
    onPointerEnter: (event: PointerEvent<HTMLLIElement>) => hovers(event) && shown.show(props.name, event.currentTarget),
    onPointerLeave: (event: PointerEvent<HTMLLIElement>) => hovers(event) && shown.leave(props.name, event.currentTarget),
    onClick: (event: MouseEvent<HTMLLIElement>) => shown.pin(props.name, event.currentTarget),
    onBlur: (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
        shown.close(props.name);
      }
    },
  };
  return (
    <li ref={row} className={className} {...name} title={discord ? undefined : props.name} {...events}>
      {props.bot ? (
        <span className="roster-portrait roster-bot-portrait">
          <Bot className="roster-bot-icon" aria-hidden="true" />
        </span>
      ) : (
        <span className="roster-portrait">
          <img className="roster-card" src={PlayerBase} alt="" />
          <img className="roster-face" src={portraits[icon]} alt={portraitsAltText[icon]} />
        </span>
      )}
      <span className="roster-text">
        <span className="roster-name">
          <span
            className="roster-name-text"
            tabIndex={shown ? 0 : undefined}
            aria-describedby={discord && description}
            onFocus={shown && (() => row.current && shown.show(props.name, row.current))}
          >
            {props.name}
          </span>
          {props.roleIcon && <img className="roster-role-icon" src={props.roleIcon.src} alt={props.roleIcon.alt} />}
        </span>
        <span
          className={
            "roster-detail" + (props.detailClass ? " " + props.detailClass : "") + (swapped ? " roster-detail-covered" : "")
          }
        >
          {props.detail}
        </span>
        {swapped && (
          <span className="roster-detail roster-discord-line" title={discordTitle(discord.account.username)} aria-hidden="true">
            <DiscordPicture key={discord.account.id} account={discord.account} className="roster-discord-line-picture" />
            <span className="roster-discord-line-name">{discord.account.username}</span>
          </span>
        )}
        {discord && (
          <span id={description} className="roster-discord-description">
            {discordTitle(discord.account.username)}
          </span>
        )}
      </span>
      <span className="roster-tag">{props.tag}</span>
      <span className="roster-status">{props.status}</span>
      {open && discord && phone && <RosterPill key={discord.account.id} account={discord.account} />}
    </li>
  );
}
