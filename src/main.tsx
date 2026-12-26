import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import LoginPage from './pages/LoginPage'
import { withoutPush } from './sync'
import { needsLogin, hasSession } from './auth'
import { supabase } from './supabase'
import { installWeekendSplit } from './weekendSplit'

// Before the first render, so today's routine is there on first open.
// When signed in, App does it after the first sync so it can't overwrite a plan edited elsewhere.
if (!supabase || !hasSession()) withoutPush(installWeekendSplit)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {needsLogin() ? <LoginPage /> : <App />}
  </StrictMode>
)
