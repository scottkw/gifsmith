<script lang="ts">
  // ⌘Y preview (PREV-01): the selected GIF large, over everything but the footer. It takes no focus.
  // Media loads straight from the provider's URL, unaltered.
  import type { Gif } from '../lib/api';
  import type { Placeholder } from '../lib/errors';
  import { firstFrame } from '../lib/firstFrame';

  let {
    gif,
    favorite,
    overlay,
    reduced,
    onmenu,
    placeholder = null,
  }: {
    gif: Gif;
    favorite: boolean; // star badge
    overlay: boolean; // a copy, paste, download or crop is running
    reduced: boolean; // Reduce Motion (PREV-03): a still until Play
    onmenu: () => void; // right-click on the media opens the action menu
    placeholder?: Placeholder | null; // no details yet: its state in place of the media
  } = $props();

  // With previewUrl: two results can share an ID, and the old image must not stay for the next one.
  const key = $derived(`${gif.provider}:${gif.id}:${gif.previewUrl}`);
  // Under Reduce Motion only; false again for every new item and when the setting changes.
  let playing = $derived.by(() => {
    void key;
    void reduced;
    return false;
  });
  const live = $derived(!reduced || playing); // the GIF or video is in the page

  // How the small and the full rendition went; new elements start over. A Clip's full one is its video.
  type Load = '' | 'ok' | 'failed';
  let small = $derived.by<Load>(() => {
    void key;
    void live;
    return '';
  });
  let full = $derived.by<Load>(() => {
    void key;
    void live;
    return '';
  });

  // The same for the still's two files, the preview's and then the full GIF (a Clip's: gifUrl).
  let stillSmall = $derived.by<Load>(() => {
    void key;
    void reduced;
    return '';
  });
  let stillFull = $derived.by<Load>(() => {
    void key;
    void reduced;
    return '';
  });
  const large = $derived(gif.isClip ? gif.gifUrl || gif.previewUrl : gif.downloadUrl);
  function drew(src: string, state: Load) {
    if (src === gif.previewUrl) stillSmall = state;
    if (src === large) stillFull = state;
  }

  const mediaDead = $derived(small === 'failed' && full === 'failed');
  const stillDead = $derived(stillSmall === 'failed' && stillFull === 'failed');
  // A Clip whose GIFs fail may still play: under Reduce Motion it is dead once the video was tried too.
  const dead = $derived(reduced ? stillDead && (!gif.isClip || mediaDead) : mediaDead);
  const loading = $derived((live ? full : stillFull) === '');

  export function togglePlay() {
    if (reduced && !dead && !placeholder) playing = !playing;
  }
  // Finer Gifs has one file: the small and the full rendition at once.
  const one = (state: Load) => (small = full = state);
  const name = $derived((gif.title || 'Untitled GIF') + (gif.isClip ? ', MP4' : '') + (gif.ad ? ', ad' : ''));

  // An element taken off the page can go on loading, and a video can still start: empty it.
  function release(el: HTMLImageElement | HTMLVideoElement) {
    return {
      destroy() {
        const video = el instanceof HTMLVideoElement ? el : null;
        video?.pause();
        el.removeAttribute('src');
        video?.load();
      },
    };
  }
</script>

<div class="preview" role="region" aria-label="Preview">
  <div
    class="box"
    role="presentation"
    oncontextmenu={(e) => {
      e.preventDefault();
      onmenu();
    }}
  >
    {#key key}
      <!-- As in Details; the footer says the sentence. -->
      {#if placeholder?.loading}
        <div class="pulse" aria-hidden="true"></div>
      {:else if placeholder}
        <div class="held" aria-hidden="true">
          <svg viewBox="0 0 16 16">
            <circle cx="8" cy="8" r="6.25" />
            <path d="M8 4.75v3.75M8 11h.01" />
          </svg>
          {#each placeholder.label as line (line)}<span>{line}</span>{/each}
        </div>
      {:else if dead}
        <div class="dead">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.25" />
            <path d="M8 4.75v3.75M8 11h.01" />
          </svg>
          <p>Couldn't load this {gif.isClip ? 'MP4' : 'GIF'}. Press ← → for another.</p>
        </div>
      {:else}
        {#if reduced}
          <!-- Hidden once the media shows, so a transparent GIF never shows both pictures. -->
          <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role (a canvas is a picture here) -->
          <canvas
            class:under={playing && (small === 'ok' || full === 'ok')}
            use:firstFrame={{
              src: stillSmall === '' ? gif.previewUrl : large,
              loaded: (src) => drew(src, 'ok'),
              failed: (src) => drew(src, 'failed'),
            }}
            role="img"
            aria-label={name}
          ></canvas>
        {/if}
        {#if live}
          {#if gif.isClip && full !== 'failed'}
            <video
              use:release
              src={gif.downloadUrl}
              poster={gif.previewUrl}
              aria-label={name}
              autoplay
              muted
              loop
              playsinline
              onloadeddata={() => (full = 'ok')}
              onerror={() => (full = 'failed')}
            ></video>
          {:else if gif.isClip}
            <!-- The video failed: the Clip's GIF takes its place. -->
            <img
              use:release
              src={gif.previewUrl}
              alt={name}
              draggable="false"
              onload={() => (small = 'ok')}
              onerror={() => (small = 'failed')}
            />
          {:else if gif.downloadUrl === gif.previewUrl}
            <img use:release src={gif.downloadUrl} alt={name} draggable="false" onload={() => one('ok')} onerror={() => one('failed')} />
          {:else}
            <!-- The low rendition goes once the full one is there: a transparent GIF never shows both.
                 It takes the name if the full one fails. -->
            {#if full !== 'ok' && small !== 'failed'}
              <img
                use:release
                src={gif.previewUrl}
                alt={full === 'failed' ? name : ''}
                draggable="false"
                onload={() => (small = 'ok')}
                onerror={() => (small = 'failed')}
              />
            {/if}
            {#if full !== 'failed'}
              <img
                use:release
                class:waiting={full !== 'ok'}
                src={gif.downloadUrl}
                alt={name}
                draggable="false"
                onload={() => (full = 'ok')}
                onerror={() => (full = 'failed')}
              />
            {/if}
          {/if}
        {/if}
        <!-- Shows after 300 ms; the delay starts over with every new element. -->
        {#if loading}
          <span class="loading" role="status" aria-label="Loading"><span class="spinner"></span></span>
        {/if}
        {#if reduced}
          <!-- Never focused (main cancels the mousedown): the search box keeps the focus. -->
          <button
            type="button"
            class="play"
            tabindex="-1"
            aria-keyshortcuts="Meta+P"
            onclick={togglePlay}
          >
            {playing ? 'Pause' : 'Play'}
            <span aria-hidden="true">⌘P</span>
          </button>
        {/if}
      {/if}
    {/key}
    {#if gif.isClip}
      <span class="badge" aria-hidden="true">MP4</span>
    {/if}
    {#if gif.ad}
      <span class="badge" aria-hidden="true">Ad</span>
    {/if}
    {#if favorite}
      <span class="fav" aria-hidden="true">
        <svg viewBox="0 0 16 16"><path d="M8 1.5l1.9 4.1 4.5.5-3.4 3 1 4.4L8 11.3l-4 2.2 1-4.4-3.4-3 4.5-.5z" /></svg>
      </span>
    {/if}
    {#if overlay}
      <div class="overlay"><span class="spinner" role="status" aria-label="Loading"></span></div>
    {/if}
  </div>
</div>

<style>
  .preview {
    position: absolute;
    inset: 0 0 32px 0; /* the footer and its attribution stay */
    z-index: 1;
    box-sizing: border-box;
    padding: 8px;
    background: var(--bg);
  }
  .box {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: 8px;
    background: var(--surface);
    overflow: hidden;
  }
  img,
  video,
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .waiting {
    opacity: 0;
  }
  .under {
    visibility: hidden;
  }
  .play {
    position: absolute;
    right: 8px;
    bottom: 8px;
    display: flex;
    align-items: center;
    gap: 4px;
    height: 32px;
    padding: 0 16px;
    border: 0;
    border-radius: 6px;
    background: var(--scrim);
    color: #fff;
    font: 600 14px/1 var(--font);
    cursor: pointer;
  }
  .play span {
    font: var(--label);
  }
  .loading {
    position: absolute;
    left: 8px;
    bottom: 8px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--scrim);
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    visibility: hidden;
    animation: appear 0s 0.3s forwards;
  }
  @keyframes appear {
    to {
      visibility: visible;
    }
  }
  .dead {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    color: var(--text-secondary);
    font: var(--body);
  }
  .dead p {
    margin: 0;
  }
  .dead svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: var(--text-tertiary);
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  /* .held and .pulse: DetailsPane's states, centred in this box. */
  .held {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 8px;
    font: var(--label);
    color: var(--text-secondary);
    text-align: center;
  }
  .held svg {
    margin-bottom: 4px;
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  .box:has(.pulse) {
    background: none;
  }
  .pulse {
    position: absolute;
    inset: 0;
    background: var(--surface);
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      opacity: 0.6;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pulse {
      animation: none;
    }
  }
  /* .badge, .fav and .overlay: copied from Tile.svelte, which other phases are changing. */
  .badge {
    position: absolute;
    top: 4px;
    left: 4px;
    height: 16px;
    padding: 0 4px;
    border-radius: 4px;
    background: var(--scrim);
    color: #fff;
    font: var(--label);
  }
  .fav {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--scrim);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .fav svg {
    width: 12px;
    height: 12px;
    fill: #fff;
  }
  .overlay {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.4);
    color: #fff;
  }
</style>
