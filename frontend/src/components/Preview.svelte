<script lang="ts">
  // ⌘Y preview (PREV-01): the selected GIF large, over everything but the footer. It takes no focus.
  // Media loads straight from the provider's URL, unaltered.
  import type { Gif } from '../lib/api';

  let {
    gif,
    favorite,
    overlay,
    onmenu,
  }: {
    gif: Gif;
    favorite: boolean; // star badge
    overlay: boolean; // a copy, paste, download or crop is running
    onmenu: () => void; // right-click on the media opens the action menu
  } = $props();

  // With previewUrl: two results can share an ID, and the old image must not stay for the next one.
  const key = $derived(`${gif.provider}:${gif.id}:${gif.previewUrl}`);
  // False again for every new item; true once its full rendition has loaded.
  let loaded = $derived.by(() => !key);
  const name = $derived((gif.title || 'Untitled GIF') + (gif.isClip ? ', MP4' : '') + (gif.ad ? ', ad' : ''));

  // A video taken off the page can still load and start: empty it, so nothing is left playing.
  function release(video: HTMLVideoElement) {
    return {
      destroy() {
        video.pause();
        video.removeAttribute('src');
        video.load();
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
      {#if gif.isClip}
        <video use:release src={gif.downloadUrl} poster={gif.previewUrl} aria-label={name} autoplay muted loop playsinline
        ></video>
      {:else if gif.downloadUrl === gif.previewUrl}
        <img src={gif.downloadUrl} alt={name} draggable="false" />
      {:else}
        <!-- The low rendition goes once the full one is there: a transparent GIF never shows both. -->
        {#if !loaded}<img src={gif.previewUrl} alt="" draggable="false" />{/if}
        <img class:waiting={!loaded} src={gif.downloadUrl} alt={name} draggable="false" onload={() => (loaded = true)} />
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
  video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .waiting {
    opacity: 0;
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
