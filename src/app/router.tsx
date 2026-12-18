import { createBrowserRouter, Navigate } from 'react-router';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { LandingRoute } from '@/routes/LandingRoute';
import { LocaleLayout } from '@/routes/LocaleLayout';
import { NotFoundRoute } from '@/routes/NotFoundRoute';
import { PageRoute } from '@/routes/PageRoute';
import { RouteError } from '@/routes/RouteError';
import { SceneRoute } from '@/routes/SceneRoute';
import { SceneTextRoute } from '@/routes/SceneTextRoute';

export const router = createBrowserRouter([
  {
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <Navigate to={`/${DEFAULT_LOCALE}`} replace /> },
      {
        path: ':locale',
        element: <LocaleLayout />,
        children: [
          { index: true, element: <LandingRoute /> },
          { path: 'scenes/:slug', element: <SceneRoute /> },
          { path: 'scenes/:slug/text', element: <SceneTextRoute /> },
          { path: ':slug', element: <PageRoute /> },
          { path: '*', element: <NotFoundRoute /> },
        ],
      },
    ],
  },
]);
