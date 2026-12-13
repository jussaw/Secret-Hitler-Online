import { Search, X } from "lucide-react";
import { useRef, type KeyboardEvent } from "react";
import "./StatSearchBox.css";

export interface StatSearchBoxProps {
  /** What the field holds, as typed. */
  value: string;
  /** What the field should hold next: each keystroke, or `""` from the clear button or Escape. */
  onChange: (value: string) => void;
}

/**
 * The stats page's search box: a search field, "Search stats", with Lucide's Search inside it at the
 * left and, while it holds text, a clear button (Lucide's X, "Clear search") at its right, which
 * empties it and puts the focus back in it; Escape in the field empties it too. PLAYERS' search
 * box's look (StatSearchBox.css).
 */
export function StatSearchBox({ value, onChange }: StatSearchBoxProps): JSX.Element {
  const field = useRef<HTMLInputElement>(null);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Escape" || value === "") return;
    event.preventDefault();
    onChange("");
  };
  return (
    <div className="stat-search">
      <Search className="stat-search-icon" aria-hidden="true" />
      <input
        ref={field}
        type="search"
        aria-label="Search stats"
        placeholder="Search stats"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {value !== "" && (
        <button
          type="button"
          className="stat-search-clear"
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            field.current?.focus();
          }}
        >
          <X className="stat-search-clear-icon" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
