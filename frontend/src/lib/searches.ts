// Recent-search chips (UI-SPEC "Recent-search chip row", D-12, D-13, D-20). No Svelte or DOM imports
// so node --test can load it. Go owns the list rules (dedupe, cap 20, 100 runes).
export const CHIP_MAX = 8;
export const SAVE_IDLE_MS = 1500;

export type ChipCtx = { tab: 'provider' | 'favorites' | 'recents'; card: boolean; searches?: string[] };

// Library tabs never show chips; a setup or Clips card replaces the grid area entirely.
export function chipsVisible(c: ChipCtx): boolean {
  return c.tab === 'provider' && !c.card && !!c.searches?.length;
}

// SRCH-10: the chips for what is in the box. Empty: the newest. Text: the searches containing it,
// ignoring case, those starting with it first (the sort is stable); the equal one is left out.
export function suggestions(query: string, saved: string[]): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return saved.slice(0, CHIP_MAX);
  const starts = (s: string) => Number(s.toLowerCase().startsWith(q));
  return saved
    .filter((s) => s.toLowerCase().includes(q) && s.toLowerCase() !== q)
    .sort((a, b) => starts(b) - starts(a))
    .slice(0, CHIP_MAX);
}

// D-13/D-20: saved after 1.5 s without typing, and only when the search found something.
export function shouldSave(s: { sinceKeyMs: number; firstPageItems: number; query: string }): boolean {
  return s.sinceKeyMs >= SAVE_IDLE_MS && s.firstPageItems >= 1 && [...s.query.trim()].length >= 2;
}
