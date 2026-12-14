import { QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { AppLayout, BareLayout } from './components/AppLayout'
import { PasswordRecoveryScreen } from './components/PasswordRecoveryScreen'
import { AuthProvider } from './hooks/auth'
import { RealtimeSync } from './hooks/data'
import { queryClient } from './lib/queryClient'
import CalendarPage from './pages/CalendarPage'
import CollectionsPage from './pages/CollectionsPage'
import HomePage from './pages/HomePage'
import JoinPage from './pages/JoinPage'
import LoginPage from './pages/LoginPage'
import MapPage from './pages/MapPage'
import OnboardingPage from './pages/OnboardingPage'
import ProfilePage from './pages/ProfilePage'
import RoulettePage from './pages/RoulettePage'
import ShareReceivePage from './pages/ShareReceivePage'
import SharedPlacesPage from './pages/SharedPlacesPage'
import VisitDetailPage from './pages/VisitDetailPage'
import VisitFormPage from './pages/VisitFormPage'

// GitHub Pages 에서는 /ttogallae/ 아래에서 돈다 (vite.config.ts 의 base)
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'

const router = createBrowserRouter(
  [
    {
      element: <AppLayout />,
      children: [
        { path: '/', element: <HomePage /> },
        { path: '/map', element: <MapPage /> },
        { path: '/calendar', element: <CalendarPage /> },
        { path: '/collections', element: <CollectionsPage /> },
        { path: '/profile', element: <ProfilePage /> },
      ],
    },
    {
      element: <BareLayout />,
      children: [
        { path: '/new', element: <VisitFormPage /> },
        { path: '/places/:id', element: <VisitDetailPage /> },
        { path: '/places/:id/edit', element: <VisitFormPage /> },
        { path: '/shared', element: <SharedPlacesPage /> },
        { path: '/roulette', element: <RoulettePage /> },
        { path: '/share', element: <ShareReceivePage /> },
        { path: '/shared/:id/edit', element: <ShareReceivePage /> },
      ],
    },
    {
      element: <BareLayout requireCouple={false} />,
      children: [
        { path: '/login', element: <LoginPage /> },
        { path: '/onboarding', element: <OnboardingPage /> },
        { path: '/join', element: <JoinPage /> },
      ],
    },
    { path: '*', element: <Navigate to="/" replace /> },
  ],
  { basename },
)

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RealtimeSync />
        <RouterProvider router={router} />
        <PasswordRecoveryScreen />
      </AuthProvider>
    </QueryClientProvider>
  )
}
