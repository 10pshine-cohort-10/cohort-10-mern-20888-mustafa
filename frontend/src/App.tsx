import type { ReactElement } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { RoutePlaceholderPage } from './pages/RoutePlaceholderPage';

export function App(): ReactElement {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route
            path="/"
            element={
              <RoutePlaceholderPage
                title="Cohort Notes Workspace"
                description="Frontend shell is ready. Sign in or create an account to manage your private notes."
                showHealthCheck
              />
            }
          />
          <Route path="/notes" element={<Navigate to="/" replace />} />
          <Route
            path="/login"
            element={
              <RoutePlaceholderPage
                title="Login"
                description="Authentication screens will be implemented in the auth UI branch."
              />
            }
          />
          <Route
            path="/signup"
            element={
              <RoutePlaceholderPage
                title="Sign Up"
                description="Account registration screens will be implemented in the auth UI branch."
              />
            }
          />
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
    </BrowserRouter>
  );
}

export default App;
