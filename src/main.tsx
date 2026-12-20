import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {DeviceLayoutProvider} from './contexts/DeviceLayoutContext';
import {LanguageProvider} from './contexts/LanguageContext';
import './index.css';

if ('serviceWorker' in navigator) {
  const updateSW = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          registration.update().catch(() => {});
        }
      });
    },
  });
  void updateSW;
}

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <DeviceLayoutProvider>
      <App />
    </DeviceLayoutProvider>
  </LanguageProvider>
);
