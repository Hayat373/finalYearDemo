import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Kiosk from './kiosk/Kiosk'
import { Home } from './pages/Home'
import { AuthProvider } from './staff/auth'
import { Queue } from './staff/Queue'
import { Records } from './staff/Records'
import { Login, StaffLayout } from './staff/StaffLayout'

const Manager = lazy(() => import('./staff/Manager').then((m) => ({ default: m.Manager })))

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/kiosk" element={<Kiosk />} />
          <Route path="/staff/login" element={<Login />} />
          <Route path="/staff" element={<StaffLayout />}>
            <Route index element={<Navigate to="queue" replace />} />
            <Route path="queue" element={<Queue />} />
            <Route path="records" element={<Records />} />
            <Route path="manager" element={<Suspense fallback={null}><Manager /></Suspense>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
