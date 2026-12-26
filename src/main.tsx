import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { syncAllFromRemote } from './storage'
import { installWeekendSplit } from './weekendSplit'

// before the first render, so today's routine is there on first open
installWeekendSplit()

syncAllFromRemote()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
