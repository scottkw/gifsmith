// The request estimate's notes (07-UI-SPEC sections 1 and 2). left: requests left this hour for one
// key; -1 (higher limit seen) or undefined (not read yet) shows nothing.
export type BudgetKey = 'giphy' | 'klipy';

const NAMES: Record<BudgetKey, string> = { giphy: 'GIPHY and Clips', klipy: 'Klipy' };
const SHOW_AT = 25;
const WARN_AT = 10;

// The panel's note; key null = the view uses no key.
export function panelNote(left: number | undefined, key: BudgetKey | null) {
  if (!key || left === undefined || left < 0 || left > SHOW_AT) return null;
  return {
    text: `about ${left} left`,
    label: `About ${left} of 100 ${NAMES[key]} requests left this hour (estimate)`,
    warn: left <= WARN_AT,
  };
}

// A key card's line, at any count.
export function cardNote(left: number | undefined) {
  if (left === undefined || left < 0) return null;
  return { text: `About ${left} of 100 requests left this hour.`, warn: left <= WARN_AT };
}
