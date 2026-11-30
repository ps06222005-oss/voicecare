import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Recover once automatically if a lazy-loaded chunk hash changed across deployments
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  try {
    const key = 'voicecare_chunk_reload_attempted';
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
});

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

function runWhenIdle(task: () => void, timeoutMs = 2500): void {
  const idleWindow = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof idleWindow.requestIdleCallback === 'function') {
    idleWindow.requestIdleCallback(task, { timeout: timeoutMs });
  } else {
    window.setTimeout(task, Math.min(timeoutMs, 1500));
  }
}

function isEmbeddedOrPreviewHost(): boolean {
  try {
    if (window.self !== window.top) return true;
    const host = window.location.hostname.toLowerCase();
    // Avoid registering a Service Worker on Google AI Studio preview/shared origins where
    // platform auth redirects can conflict with SW navigation interception.
    if (/^ais-(dev|pre)-.*\.run\.app$/i.test(host)) return true;
    return false;
  } catch {
    // Accessing window.top in a cross-origin iframe throws SecurityError
    return true;
  }
}

// Defer non-critical enhancements (web fonts & service worker) until after initial dashboard paint
const runPostLoadEnhancements = () => {
  // 1. Load Inter + Devanagari web fonts asynchronously without blocking initial render or violating CSP
  runWhenIdle(() => {
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (document.getElementById('vc-google-fonts')) return;
      const link = document.createElement('link');
      link.id = 'vc-google-fonts';
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap';
      document.head.appendChild(link);
    } catch {
      // System fonts remain active seamlessly
    }
  }, 1800);

  // 2. Service Worker: unregister on preview/iframe origins, register lazily on standalone HTTPS hosts
  if ('serviceWorker' in navigator && window.isSecureContext) {
    runWhenIdle(() => {
      if (isEmbeddedOrPreviewHost()) {
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister())))
          .catch(() => {});
        return;
      }
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .catch(() => {
          // Service worker registration may be restricted in private browsing or sandboxed contexts
        });
    }, 2500);
  }
};

if (document.readyState === 'complete') {
  runPostLoadEnhancements();
} else {
  window.addEventListener('load', runPostLoadEnhancements, { once: true });
}
