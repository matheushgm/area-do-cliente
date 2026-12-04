import { Suspense } from 'react'
import { BrowserRouter, Routes } from 'react-router-dom'
import { AppProvider } from './context/AppContext'
import { publicRoutes } from './routes/publicRoutes'
import { appRoutes } from './routes/appRoutes'
import RouteFallback from './components/UI/RouteFallback'

function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        {publicRoutes}
        {appRoutes}
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  )
}
