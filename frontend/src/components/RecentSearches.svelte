<script lang="ts">
  // Recent-search chips (UI-SPEC "Recent-search chip row", D-12, SRCH-10): the past searches matching
  // the box, above the grid. Keyboard selection lives in App (the input's aria-activedescendant);
  // hover never moves it.
  import { untrack } from 'svelte';
  import { matchOf } from '../lib/searches';

  let {
    searches,
    query,
    selected,
    onrun,
  }: {
    searches: string[];
    query: string; // the box, for the bold part and the Tab hint
    selected: number; // -1 = none
    onrun: (q: string) => void;
  } = $props();

  // With text in the box and no chip selected, Tab runs the first one.
  const tabTarget = $derived(query.trim() && selected < 0 ? 0 : -1);
  let row: HTMLDivElement;

  // New matches start at the left, where the Tab target is.
  $effect(() => {
    searches;
    if (untrack(() => selected) < 0) row.scrollLeft = 0;
  });
  $effect(() => {
    document.getElementById(`chip-${selected}`)?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  });
</script>

<div class="chips" role="listbox" aria-label="Recent searches" bind:this={row}>
  {#each searches as q, i (q)}
    {@const [before, match, after] = matchOf(q, query)}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div
      class="chip"
      id="chip-{i}"
      role="option"
      tabindex="-1"
      aria-selected={i === selected}
      aria-label="Search again for {q}"
      aria-keyshortcuts={i === tabTarget ? 'Tab' : undefined}
      title={q}
      onclick={() => onrun(q)}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6.25" />
        <path d="M8 4.75V8l2.25 1.5" />
      </svg>
      <span class="label">{before}<b>{match}</b>{after}</span>
      {#if i === tabTarget}
        <span aria-hidden="true">⇥</span>
      {/if}
    </div>
  {/each}
</div>

<style>
  /* 32px in the layout; the 4px below overlaps the grid's top padding so the selection ring is not clipped. */
  .chips {
    box-sizing: border-box;
    flex: none;
    height: 36px;
    margin-bottom: -4px;
    padding: 8px 16px 4px;
    display: flex;
    gap: 8px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
  }
  .chips::-webkit-scrollbar {
    display: none;
  }
  .chip {
    box-sizing: border-box;
    flex: none;
    height: 24px;
    padding: 0 8px;
    border-radius: 12px;
    background: var(--surface);
    display: flex;
    align-items: center;
    gap: 4px;
    font: var(--label);
    color: var(--text-secondary);
    cursor: pointer;
  }
  .chip:hover {
    background: var(--surface-active);
  }
  .chip[aria-selected='true'] {
    background: var(--surface-active);
    color: var(--text);
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  svg {
    width: 12px;
    height: 12px;
    flex: none;
    fill: none;
    stroke: var(--text-tertiary);
    stroke-width: 1.5;
    stroke-linecap: round;
  }
  .label {
    max-width: 160px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  b {
    font-weight: 600;
    color: var(--text);
  }
</style>
