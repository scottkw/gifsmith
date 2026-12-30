// Draws src's first frame once, scaled like object-fit: contain, then drops the Image so nothing
// keeps decoding. The URL is the provider's, unaltered (results carry no still rendition).
// Cross-origin drawing only taints the canvas; nothing reads it back. A Svelte action, shared by
// the tiles and the preview.
export type Still = { src: string; loaded?: (src: string) => void; failed: (src: string) => void };

export function firstFrame(canvas: HTMLCanvasElement, still: Still) {
  let img: HTMLImageElement | null = null;
  let current = still;
  const drop = () => {
    if (!img) return;
    img.onload = img.onerror = null;
    img.removeAttribute('src'); // a load still in flight is dropped
    img = null;
  };
  const draw = (src: string) => {
    drop();
    const im = (img = new Image());
    im.onload = () => {
      img = null;
      const r = window.devicePixelRatio || 1;
      const w = (canvas.width = Math.round(canvas.clientWidth * r));
      const h = (canvas.height = Math.round(canvas.clientHeight * r));
      const k = Math.min(w / im.naturalWidth, h / im.naturalHeight);
      const dw = im.naturalWidth * k;
      const dh = im.naturalHeight * k;
      canvas.getContext('2d')?.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
      current.loaded?.(src);
    };
    im.onerror = () => {
      img = null;
      current.failed(src);
    };
    im.src = src;
  };
  draw(still.src);
  return {
    // The old picture stays until a new source has loaded.
    update(next: Still) {
      const changed = next.src !== current.src;
      current = next;
      if (changed) draw(next.src);
    },
    destroy: drop,
  };
}
