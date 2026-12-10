import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/i18n';
import { applyDocumentLang, getLang } from '@/i18n';
import App from '@/App';
import '@fontsource/cairo/400.css';
import '@fontsource/cairo/500.css';
import '@fontsource/cairo/600.css';
import '@fontsource/cairo/700.css';
import '@fontsource/cairo/800.css';
import '@fontsource/cairo/900.css';
import '@/index.css';

applyDocumentLang(getLang());

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root was not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
