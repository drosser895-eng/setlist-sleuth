import { createRoot } from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router-dom';
import './styles/base.css';
import './styles/app.css';
import { AuthProvider } from './lib/auth.jsx';
import { routes } from './App.jsx';

createRoot(document.getElementById('root')).render(
  <AuthProvider>
    <RouterProvider router={createBrowserRouter(routes)} />
  </AuthProvider>,
);
