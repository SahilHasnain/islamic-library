import type { PublicBookTocEntry } from "../data/types";

export function getOrderedTocEntries(entries: PublicBookTocEntry[]) {
  return [...entries]
    .filter((entry) => entry.title.trim())
    .sort(
      (left, right) =>
        (left.renderedPage ?? Number.MAX_SAFE_INTEGER) -
        (right.renderedPage ?? Number.MAX_SAFE_INTEGER),
    );
}

export function getTocEntryPage(entry: PublicBookTocEntry) {
  return Math.max(1, Math.floor(entry.renderedPage || entry.printedPage || 1));
}

export function hasTocEntryPage(entry: PublicBookTocEntry) {
  return typeof entry.printedPage === "number" || typeof entry.renderedPage === "number";
}

export function toTitleCase(value: string) {
  return value
    .split(/(\s+|-)/)
    .map((part) => {
      if (!part || /^\s+$/.test(part) || part === "-") {
        return part;
      }

      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join("");
}
