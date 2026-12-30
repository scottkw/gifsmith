<script lang="ts">
  // Keys pane (UI-SPEC "Keys"): GIPHY then Klipy. Status comes from Go (last 4 characters at most)
  // and is re-read on open, on providers:changed (save, remove, a rejected key) and on settings:show.
  // The request estimate follows budget:changed, and is re-read each minute while Keys is on screen.
  import { Events } from '@wailsio/runtime';
  import { onMount } from 'svelte';
  import { keyStatus, requestsLeft, type KeyStatus, type RequestsLeft, type SettingsSnapshot } from '../lib/api';
  import { GIPHY_KEY_URL, KLIPY_KEY_URL } from '../lib/providers';
  import { watchVisible } from './GeneralPane.svelte';
  import KeyRow from './KeyRow.svelte';

  const CARDS = [
    {
      provider: 'giphy',
      label: 'GIPHY',
      description: 'Used for GIPHY and GIPHY Clips. Free keys allow 100 requests per hour.',
      consequence: 'GIPHY and Clips search stop working until you add a key again.',
      keyUrl: GIPHY_KEY_URL,
    },
    {
      provider: 'klipy',
      label: 'Klipy',
      description: 'Used for Klipy. Free keys allow 100 requests per hour.',
      consequence: 'Klipy search stops working until you add a key again.',
      keyUrl: KLIPY_KEY_URL,
    },
  ] as const;

  // Every pane gets the snapshot; key state is not in it (no key ever crosses in a snapshot).
  let {}: { initial: SettingsSnapshot } = $props();

  // null until the first read: a card never shows Not set / Add Key… for a key that is saved.
  let statuses = $state<Record<string, KeyStatus> | null>(null);
  let loadError = $state('');

  async function load() {
    try {
      statuses = Object.fromEntries((await keyStatus()).map((s) => [s.provider, s]));
      loadError = '';
    } catch {
      loadError = "Couldn't read your keys from the macOS Keychain. Open Keys again to retry.";
    }
  }

  // One estimate for both cards; a slower read never overwrites a newer budget:changed.
  let requests = $state<RequestsLeft | null>(null);
  let budgetEvents = 0;
  function readRequests() {
    const seen = budgetEvents;
    requestsLeft().then((l) => seen === budgetEvents && (requests = l), () => {});
  }

  onMount(() => {
    load();
    readRequests();
    const offChanged = Events.On('providers:changed', load);
    const offShow = Events.On('settings:show', () => {
      load();
      readRequests();
    });
    const offBudget = Events.On('budget:changed', (e) => {
      budgetEvents++;
      requests = e.data as RequestsLeft;
    });
    let visible = !document.hidden;
    const offVisible = watchVisible((v) => (visible = v));
    const timer = setInterval(() => visible && readRequests(), 60_000);
    return () => {
      offChanged();
      offShow();
      offBudget();
      offVisible();
      clearInterval(timer);
    };
  });
</script>

{#if loadError}
  <p class="load-error" role="alert">{loadError}</p>
{/if}
<div class="cards">
  {#each CARDS as c (c.provider)}
    <KeyRow {...c} status={statuses?.[c.provider] ?? null} left={requests?.[c.provider]} />
  {/each}
</div>

<style>
  .load-error {
    margin: 0 0 16px;
    font: var(--label);
    color: var(--destructive);
  }
  .cards {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
</style>
