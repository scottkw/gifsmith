import { mount } from 'svelte';
import { Events } from '@wailsio/runtime';
import '../app.css';
import SettingsApp from './SettingsApp.svelte';
import { snapshot, type SettingsSnapshot } from '../lib/api';
import { applyTheme } from '../lib/theme';

const s = await snapshot().catch(() => snapshot()); // one retry, or the window stays blank
applyTheme(s.theme); // before mount: no white flash in dark mode
Events.On('settings:changed', (e) => applyTheme((e.data as SettingsSnapshot).theme));
mount(SettingsApp, { target: document.getElementById('app')!, props: { initial: s } });
