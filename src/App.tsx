import { useState, useEffect } from 'react'
import { LayoutDashboard, Utensils, Dumbbell, Scale, Footprints, Settings, Activity, ListChecks } from 'lucide-react'
import { syncAllFromRemote, backfillScores, exerciseLibraryStore, exerciseStore, splitCalendarStore } from './storage'
import { supabase } from './supabase'
import { checkAccess } from './auth'
import { flush, syncErrors } from './sync'
import { pullGymCommands, uploadToday, notifySynced } from './gymDay'
import { installWeekendSplit } from './weekendSplit'
import { scheduleReminders } from './reminders'
import ReminderOverlay from './components/ReminderOverlay'
import HabitsPage from './pages/HabitsPage'
import Dashboard from './pages/Dashboard'
import CaloriesPage from './pages/CaloriesPage'
import ExercisePage from './pages/ExercisePage'
import WeightPage from './pages/WeightPage'
import StepsPage from './pages/StepsPage'
import SettingsPage from './pages/SettingsPage'
import BodyHubPage from './pages/BodyHubPage'

export type Tab = 'habits' | 'dashboard' | 'calories' | 'exercise' | 'weight' | 'steps' | 'body' | 'settings'

const NAV_TABS: { id: Tab; label: string; Icon: typeof LayoutDashboard }[] = [
  { id: 'habits',    label: 'Hábitos',  Icon: ListChecks },
  { id: 'dashboard', label: 'Resumen',     Icon: LayoutDashboard },
  { id: 'calories',  label: 'Calories', Icon: Utensils },
  { id: 'exercise',  label: 'Exercise', Icon: Dumbbell },
  { id: 'weight',    label: 'Weight',   Icon: Scale },
  { id: 'steps',     label: 'Steps',    Icon: Footprints },
  { id: 'body',      label: 'Body',     Icon: Activity },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('exercise')
  const [rev, setRev] = useState(0) // bumped when the reminder overlay changes data, to refresh the pages

  useEffect(() => {
    scheduleReminders().catch(console.warn)
    exerciseLibraryStore.seedIfEmpty()
    if (!supabase) {
      backfillScores()
      return
    }
    let running = false
    let synced = false // the first sync that gets through is a full one
    const sync = async () => {
      if (running) return
      running = true
      try {
        if (!await checkAccess()) return
        const full = !synced
        if (full) {
          await syncAllFromRemote()
          if (!syncErrors.workout_plans) installWeekendSplit()
          backfillScores()
          uploadToday()
          synced = true
        } else {
          await flush()
          await Promise.all([exerciseStore.syncFromRemote(), splitCalendarStore.syncFromRemote()])
        }
        await pullGymCommands()
      } finally {
        running = false
        notifySynced()
      }
    }
    void sync()
    // pick up what Claude changed while the app was open or in the background
    const refresh = () => { if (document.visibilityState === 'visible') void sync() }
    const timer = setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [])

  const wide = tab === 'habits'

  return (
    <div className="flex h-full">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col w-56 shrink-0 bg-slate-900 border-r border-slate-800 p-3 gap-1">
        <div className="px-3 py-4 text-lg font-bold text-emerald-400">HabitTrack</div>
        {NAV_TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
              tab === id ? 'bg-slate-800 text-emerald-400' : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
            }`}
          >
            <Icon size={18} strokeWidth={tab === id ? 2.5 : 1.8} />
            {label}
          </button>
        ))}
        <button
          onClick={() => setTab('settings')}
          className={`mt-auto flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
            tab === 'settings' ? 'bg-slate-800 text-emerald-400' : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
          }`}
        >
          <Settings size={18} /> Ajustes
        </button>
      </aside>

      <main className="flex-1 overflow-y-auto pb-20 md:pb-8">
        <div key={rev} className={`mx-auto w-full ${wide ? 'max-w-5xl' : 'max-w-lg md:max-w-2xl'}`}>
          {tab === 'habits'    && <HabitsPage />}
          {tab === 'dashboard' && <Dashboard onNavigate={setTab} />}
          {tab === 'calories'  && <CaloriesPage />}
          {tab === 'exercise'  && <ExercisePage />}
          {tab === 'weight'    && <WeightPage />}
          {tab === 'steps'     && <StepsPage />}
          {tab === 'body'      && <BodyHubPage />}
          {tab === 'settings'  && <SettingsPage />}
        </div>
      </main>

      <ReminderOverlay onClose={() => setRev(r => r + 1)} />

      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-slate-900 border-t border-slate-700 flex z-50">
        {NAV_TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex-1 flex flex-col items-center py-2 gap-0.5 text-[10px] transition-colors ${
              tab === id ? 'text-emerald-400' : 'text-slate-400 active:text-slate-200'
            }`}
          >
            <Icon size={20} strokeWidth={tab === id ? 2.5 : 1.8} />
            {label}
          </button>
        ))}
        <button
          onClick={() => setTab('settings')}
          aria-label="Ajustes"
          className={`px-3 flex flex-col items-center py-2 gap-0.5 text-xs transition-colors ${
            tab === 'settings' ? 'text-emerald-400' : 'text-slate-500 active:text-slate-200'
          }`}
        >
          <Settings size={18} strokeWidth={tab === 'settings' ? 2.5 : 1.8} />
        </button>
      </nav>
    </div>
  )
}
