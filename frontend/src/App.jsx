import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import LoginPage from './pages/LoginPage'
import HomePage from './pages/HomePage'
import EventPage from './pages/EventPage'
import SearchPage from './pages/SearchPage'
import PeoplePage from './pages/PeoplePage'
import AdminPhotoPage from './pages/AdminPhotoPage'
import AdminUsersPage from './pages/AdminUsersPage'
import AdminTagsPage from './pages/AdminTagsPage'
import AdminRegisterPersonPage from './pages/AdminRegisterPersonPage'

function PrivateRoute({ children, requireEditor, requireAdmin }) {
  const { user, isEditor, isAdmin } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  if (requireAdmin && !isAdmin) return <Navigate to="/" replace />
  if (requireEditor && !isEditor) return <Navigate to="/" replace />
  return children
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<PrivateRoute><HomePage /></PrivateRoute>} />
      <Route path="/event/:id" element={<PrivateRoute><EventPage /></PrivateRoute>} />
      <Route path="/search" element={<PrivateRoute><SearchPage /></PrivateRoute>} />
      <Route path="/people" element={<PrivateRoute><PeoplePage /></PrivateRoute>} />
      <Route path="/admin/photo/:id" element={<PrivateRoute requireEditor><AdminPhotoPage /></PrivateRoute>} />
      <Route path="/admin/users" element={<PrivateRoute requireAdmin><AdminUsersPage /></PrivateRoute>} />
      <Route path="/admin/tags" element={<PrivateRoute requireAdmin><AdminTagsPage /></PrivateRoute>} />
      <Route path="/admin/register-person" element={<PrivateRoute requireAdmin><AdminRegisterPersonPage /></PrivateRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  )
}