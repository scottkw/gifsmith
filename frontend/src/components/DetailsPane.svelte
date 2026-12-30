<script lang="ts">
  // ⌘I Details (UI-SPEC "Details pane", D-10, D-11, D-21): built only from fields the item already
  // carries; no provider request. Page/Source open through Go, which re-validates the URL it holds.
  import type { Gif } from '../lib/api';
  import type { Placeholder } from '../lib/errors';
  import { dimensions, fileSize, linkText, providerLine, tagsSummary } from '../lib/format';

  let {
    gif,
    favorited,
    onopenpage,
    onopensource,
    onmenu,
    placeholder = null,
  }: {
    gif: Gif;
    favorited: boolean;
    onopenpage: () => void;
    onopensource: () => void;
    onmenu: () => void; // right-click on the preview opens the action menu (P15)
    placeholder?: Placeholder | null; // no details yet: its state and sentence, no fields
  } = $props();

  const title = $derived(
    placeholder ? (placeholder.loading ? 'Loading…' : 'Details unavailable') : gif.title || 'Untitled GIF',
  );
  // Fixed order; a field with no data is omitted with its term.
  const fields = $derived(
    [
      { term: 'Dimensions', value: dimensions(gif.width, gif.height) },
      { term: 'File size', value: fileSize(gif.size) },
      { term: 'Tags', value: tagsSummary(gif.tags) },
    ].filter((f) => f.value),
  );
</script>

<div class="details" id="details" role="region" aria-label="Details">
  <div
    class="preview"
    role="presentation"
    oncontextmenu={(e) => {
      e.preventDefault();
      onmenu();
    }}
  >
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
    {:else}
      <img src={gif.mediumUrl || gif.previewUrl} alt={title} decoding="async" draggable="false" />
    {/if}
    {#if gif.isClip}
      <span class="badge" aria-hidden="true">MP4</span>
    {/if}
    {#if gif.ad}
      <span class="badge" aria-hidden="true">Ad</span>
    {/if}
  </div>
  <div class="meta">
    <h2 title={title}>{title}</h2>
    <p class="provider">{providerLine(gif, favorited)}</p>
    {#if placeholder}
      <p class="sentence">{placeholder.sentence}</p>
    {:else}
      <dl>
        {#each fields as f (f.term)}
          <dt>{f.term}</dt>
          <dd>{f.value}</dd>
        {/each}
        {#if gif.pageUrl}
          <dt>Page</dt>
          <dd><button class="link" title={gif.pageUrl} onclick={onopenpage}>{linkText(gif.pageUrl)}</button></dd>
        {/if}
        {#if gif.sourceUrl}
          <dt>Source</dt>
          <dd><button class="link" title={gif.sourceUrl} onclick={onopensource}>{linkText(gif.sourceUrl)}</button></dd>
        {/if}
      </dl>
    {/if}
  </div>
</div>

<style>
  .details {
    box-sizing: border-box;
    height: 100%;
    display: flex;
    gap: 16px;
    padding: 16px;
    background: var(--bg);
  }
  .preview {
    position: relative;
    flex: none;
    width: 332px;
    height: 332px;
    border-radius: 8px;
    background: var(--surface);
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .held {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 8px;
    font: var(--label);
    color: var(--text-secondary);
    text-align: center;
  }
  .held svg {
    margin-bottom: 4px; /* icon to label; the label's own lines touch */
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  /* The skeleton's pulse (App.svelte), on the box's own fill. */
  .preview:has(.pulse) {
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
  .sentence {
    margin: 16px 0 0;
    font: var(--body);
    color: var(--text-secondary);
  }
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
  .meta {
    width: 340px;
    min-width: 0;
    overflow-y: auto;
  }
  h2 {
    margin: 0;
    font: var(--heading);
    color: var(--text);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
  }
  .provider {
    margin: 8px 0 0;
    font: var(--label);
    color: var(--text-secondary);
  }
  dl {
    margin: 16px 0 0;
    display: grid;
    grid-template-columns: 80px minmax(0, 1fr);
    gap: 8px;
    align-items: baseline;
  }
  dt {
    font: var(--label);
    color: var(--text-secondary);
  }
  dd {
    margin: 0;
    min-width: 0;
    font: var(--body);
    color: var(--text);
    overflow-wrap: anywhere;
  }
  .link {
    display: block;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    font: var(--body);
    color: var(--accent);
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  .link:hover {
    text-decoration: underline;
  }
</style>
