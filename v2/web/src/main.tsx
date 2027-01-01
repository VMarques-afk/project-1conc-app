import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import './index.css';
import { StudentSessionProvider } from './context/StudentSessionContext.tsx';
import { appRouter } from './routes/router.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StudentSessionProvider>
      <RouterProvider router={appRouter} />
    </StudentSessionProvider>
  </StrictMode>
);
