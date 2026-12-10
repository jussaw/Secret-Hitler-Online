import { useRef, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Bot } from "lucide-react";
import PlayerBase from "../assets/player-base.png";
import portraits, { defaultPortrait, portraitsAltText } from "../assets";
import RosterPill from "./RosterPill";
import type { RowDiscordPill } from "./useRosterPills";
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
   * The person's Discord account and the roster's pills (#141), for a signed-in viewer and a
   * person with an account: a mouse over the row, a tap on it or its name's focus shows the pill.
   * The row then has no `title`, whose tooltip would cover the pill.
   */
  discordPill?: RowDiscordPill;
};

/** One roster row: portrait, name, detail line, tag and status slot. Shared by the game and the lobby. */
export default function RosterRow(props: RosterRowProps) {
  const row = useRef<HTMLLIElement>(null);
  const nameText = useRef<HTMLSpanElement>(null);
  const className =
    "roster-row" + (props.bot ? " is-bot" : "") + (props.isUser ? " is-user" : "") + (props.disabled ? " is-disabled" : "");
  const icon = portraits[props.icon] ? props.icon : defaultPortrait; // an unknown id shows the default
  const name = props.bot ? { "data-bot": props.name } : { "data-player": props.name };
  const discord = props.bot ? undefined : props.discordPill;
  const pills = discord?.pills;
  const open = pills !== undefined && pills.open === props.name;
  // A touch's own enter and leave come with every tap: only a mouse or a pen hovers.
  const hovers = (event: PointerEvent) => event.pointerType !== "touch";
  const events = pills && {
    onPointerEnter: (event: PointerEvent<HTMLLIElement>) => hovers(event) && pills.show(props.name, event.currentTarget),
    onPointerLeave: (event: PointerEvent<HTMLLIElement>) => hovers(event) && pills.leave(props.name, event.currentTarget),
    onClick: (event: MouseEvent<HTMLLIElement>) => pills.pin(props.name, event.currentTarget),
    onBlur: (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
        pills.close(props.name);
      }
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !open) return;
      nameText.current?.focus(); // so the focus is not lost with the pill's link
      pills.close(props.name);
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
            ref={nameText}
            className="roster-name-text"
            tabIndex={pills ? 0 : undefined}
            onFocus={pills && (() => row.current && pills.show(props.name, row.current))}
          >
            {props.name}
          </span>
          {props.roleIcon && <img className="roster-role-icon" src={props.roleIcon.src} alt={props.roleIcon.alt} />}
        </span>
        <span className={"roster-detail" + (props.detailClass ? " " + props.detailClass : "")}>{props.detail}</span>
      </span>
      <span className="roster-tag">{props.tag}</span>
      <span className="roster-status">{props.status}</span>
      {open && discord && <RosterPill key={discord.account.id} account={discord.account} />}
    </li>
  );
}
