import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { supabase } from './supabase'
import { installWeekendSplit } from './weekendSplit'

// Before the first render, so today's routine is there on first open.
// When connected, App does it after the first sync so it can't overwrite a plan edited elsewhere.
if (!supabase) installWeekendSplit()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
