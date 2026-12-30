// The footer's position line in the preview. Position first, so it is never the part cut off.
// more = further pages exist.
export function positionText(index: number, count: number, more: boolean, title: string): string {
  const at = `${index + 1} of ${count}${more ? '+' : ''}`;
  return title ? `${at} · ${title}` : at;
}
