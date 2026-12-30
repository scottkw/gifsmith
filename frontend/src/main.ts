import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { snapshot } from './lib/api'
import { applyTheme } from './lib/theme'

// The runtime raises this itself for a call we cancelled, so no catch on our side can see it.
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.name === 'CancelledRejectionError') e.preventDefault()
})

const initial = await snapshot().catch(() => snapshot()) // one retry, or the window stays blank
applyTheme(initial.theme) // before mount: no white flash in dark mode
mount(App, { target: document.getElementById('app')!, props: { initial } })
