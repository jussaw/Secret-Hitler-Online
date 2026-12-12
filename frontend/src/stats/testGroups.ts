import { screen } from "@testing-library/react";

/**
 * Test support for the tabs' stat groups (never imported by the page): the titles of the cards in
 * the group named `name` (its heading, or its `label`), in the order they are drawn.
 */
export function cardTitlesIn(name: string): (string | null)[] {
  const group = screen.getByRole("region", { name });
  return Array.from(group.querySelectorAll(".stat-card .stats-card-title"), (title) => title.textContent);
}
