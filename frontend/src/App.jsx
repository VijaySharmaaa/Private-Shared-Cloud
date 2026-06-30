import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './store/authStore'
import ErrorBoundary from './components/ErrorBoundary'
import Login from './pages/Login'
import SetName from './pages/SetName'
import SetPassword from './pages/SetPassword'
import Timeline from './pages/Timeline'
import Collections from './pages/Collections'
import CollectionDetail from './pages/CollectionDetail'
import People from './pages/People'
import PersonDetail from './pages/PersonDetail'
import Admin from './pages/Admin'
import Projects from './pages/Projects'
import Layout from './components/Layout'
import NotFound from './pages/NotFound'

function App() {
  const { isAuthenticated } = useAuthStore()

  return (
    <BrowserRouter>
      <ErrorBoundary>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/set-name" element={<SetName />} />
        <Route path="/set-password" element={<SetPassword />} />
        <Route
          path="/"
          element={
            isAuthenticated ? <Layout /> : <Navigate to="/login" replace />
          }
        >
          <Route index element={<Timeline />} />
          <Route path="collections" element={<Collections />} />
          <Route path="collections/:id" element={<CollectionDetail />} />
          <Route path="people" element={<People />} />
          <Route path="people/:id" element={<PersonDetail />} />
          <Route path="projects" element={<Projects />} />
          <Route path="admin" element={<Admin />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
      </ErrorBoundary>
    </BrowserRouter>
  )
}

export default App

