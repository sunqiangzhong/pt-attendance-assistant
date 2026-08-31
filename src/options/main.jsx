import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.jsx'
import { watchReload } from '../shared/reload.js'

createRoot(document.getElementById('root')).render(<App />)

if (__DEV__) {
  watchReload(() => chrome.runtime.sendMessage({ type: 'DEV_RELOAD' }).catch(() => {}))
}
