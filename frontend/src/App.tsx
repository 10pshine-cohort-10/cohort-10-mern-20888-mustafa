import type { ReactElement } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ProtectedRoute, PublicOnlyRoute } from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { NoteEditorPage } from './pages/NoteEditorPage';
import { NotesDashboardPage } from './pages/NotesDashboardPage';
import { ProfilePage } from './pages/ProfilePage';
import { RoutePlaceholderPage } from './pages/RoutePlaceholderPage';
import { SignupPage } from './pages/SignupPage';

export function App(): ReactElement {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route
              path="/"
              element={
                <RoutePlaceholderPage
                  title="Paper Notes"
                  description="Your thoughts, written beautifully. Sign in or create an account to keep your private journal."
                  showHealthCheck
                />
              }
            />
            <Route element={<ProtectedRoute />}>
              <Route path="/notes" element={<NotesDashboardPage />} />
              <Route path="/notes/new" element={<NoteEditorPage />} />
              <Route path="/notes/:id/edit" element={<NoteEditorPage />} />
              <Route path="/profile" element={<ProfilePage />} />
            </Route>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
            </Route>
            <Route
              path="*"
              element={
                <RoutePlaceholderPage
                  title="Page Not Found"
                  description="The requested route does not exist."
                />
              }
            />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
