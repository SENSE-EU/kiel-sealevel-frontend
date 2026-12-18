import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { router } from '@/app/router';
import '@/i18n';
import { isLocale } from '@/i18n/locales';
import '@/index.css';

// index.html can only say one language. Set the page's own before anything renders: browsers decide on
// load whether to offer (or auto-run) translation, and an English page marked German gets translated,
// mangling names like "Kolberger Heide". LocaleLayout keeps it in step afterwards.
const urlLocale = window.location.pathname.split('/')[1];
if (isLocale(urlLocale)) document.documentElement.lang = urlLocale;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
