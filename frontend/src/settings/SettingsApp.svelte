<script lang="ts">
  // Settings window root (UI-SPEC "Layout"): vertical sidebar tablist + the active pane.
  // The page is never reloaded, so the active pane survives hide/show within a launch.
  import { Events } from '@wailsio/runtime';
  import { onMount, tick, untrack } from 'svelte';
  import { loginItemStatus, snapshot, type SettingsSnapshot } from '../lib/api';
  import AboutPane from './AboutPane.svelte';
  import DownloadsPane from './DownloadsPane.svelte';
  import GeneralPane, { loginToggles, pendingReveal } from './GeneralPane.svelte';
  import HotkeysPane from './HotkeysPane.svelte';
  import KeysPane from './KeysPane.svelte';
  import SearchPane from './SearchPane.svelte';

  let { initial }: { initial: SettingsSnapshot } = $props();

  // UI-SPEC order (General, Keys, Hotkeys, Search, Downloads, About).
  const PANES = [
    { id: 'general', name: 'General', component: GeneralPane },
    { id: 'keys', name: 'Keys', component: KeysPane },
    { id: 'hotkeys', name: 'Hotkeys', component: HotkeysPane },
    { id: 'search', name: 'Search', component: SearchPane },
    { id: 'downloads', name: 'Downloads', component: DownloadsPane },
    { id: 'about', name: 'About', component: AboutPane },
  ];

  let active = $state(0);
  // Every pane follows the latest snapshot. Re-read on each show: the window loads hidden at launch,
  // and Go fills some fields from the OS (login item, a missing download folder).
  let snap = $state(untrack(() => initial));
  let visible = $state(!document.hidden);
  const tabs: HTMLButtonElement[] = [];

  // A read applies only if nothing newer happened while it ran: no settings:changed, no click on
  // Open at login, and no login change still running. A failed read keeps what is shown.
  let changes = 0;
  async function readFresh<T>(read: () => PromiseLike<T>, apply: (v: T) => void) {
    const before = changes + loginToggles.started;
    try {
      const v = await read();
      if (changes + loginToggles.started === before && !loginToggles.open) apply(v);
    } catch {
      // the next read or settings:changed updates it
    }
  }

  // The login item can be switched in System Settings: read it while General is on screen.
  $effect(() => {
    if (PANES[active].id !== 'general' || !visible) return;
    const read = () => readFresh(loginItemStatus, (on) => (snap.launchAtLogin = on));
    read();
    const timer = setInterval(read, 2000);
    window.addEventListener('focus', read);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', read);
    };
  });

  onMount(() => {
    const offChanged = Events.On('settings:changed', (e) => {
      changes++;
      snap = e.data as SettingsSnapshot;
    });
    const offShow = Events.On('settings:show', () => {
      visible = true;
      readFresh(snapshot, (v) => (snap = v));
    });
    const offHide = Events.On('settings:hide', () => (visible = false));
    // The update alerts open Settings at General → Updates; a mounted General scrolls itself.
    const offReveal = Events.On('settings:reveal', () => {
      if (active !== 0) pendingReveal.updates = true;
      active = 0;
    });
    return () => {
      offChanged();
      offShow();
      offHide();
      offReveal();
    };
  });

  // ↑ ↓ move between panes and show them at once, clamped; the selected tab is the only tab stop.
  async function onkeydown(e: KeyboardEvent) {
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    active = Math.min(PANES.length - 1, Math.max(0, active + d));
    await tick();
    tabs[active].focus();
  }
</script>

<div class="window">
  <div class="sidebar" role="tablist" aria-orientation="vertical" aria-label="Settings" tabindex="-1" {onkeydown}>
    {#each PANES as p, i (p.id)}
      <button
        bind:this={tabs[i]}
        role="tab"
        id="tab-{p.id}"
        aria-selected={i === active}
        aria-controls={i === active ? `pane-${p.id}` : undefined}
        tabindex={i === active ? 0 : -1}
        onclick={() => (active = i)}>{p.name}</button
      >
    {/each}
  </div>
  {#each PANES as p, i (p.id)}
    {#if i === active}
      <div class="pane" role="tabpanel" id="pane-{p.id}" aria-labelledby="tab-{p.id}">
        <h1>{p.name}</h1>
        <p.component initial={snap} />
      </div>
    {/if}
  {/each}
</div>

<style>
  .window {
    display: flex;
    height: 100%;
  }
  .sidebar {
    box-sizing: border-box;
    width: 160px;
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px;
    overflow: hidden;
    background: var(--surface);
    border-right: 1px solid var(--hairline);
  }
  .sidebar button {
    height: 32px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text);
    font: var(--body);
    text-align: left;
    cursor: default;
  }
  .sidebar button:hover,
  .sidebar button[aria-selected='true'] {
    background: var(--surface-active);
  }
  .pane {
    box-sizing: border-box;
    width: 480px;
    padding: 24px;
    overflow-y: auto;
    background: var(--bg);
  }
  h1 {
    margin: 0 0 16px;
    font: var(--heading);
    color: var(--text);
  }
</style>
