<script lang="ts">
  // ⌘Y preview (PREV-01): the selected GIF large, over everything but the footer. It takes no focus.
  // Media loads straight from the provider's URL, unaltered.
  import type { Gif } from '../lib/api';

  let {
    gif,
    onmenu,
  }: {
    gif: Gif;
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
</style>
