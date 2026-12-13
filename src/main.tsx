import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Tier-1 Google Maps Platform quota & auth failure detection (Demo Key defense)
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origError = console.error;
console.error = (...args: unknown[]) => {
  origError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (
    msg.includes('OverQuotaMapError') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('RESOURCE_EXHAUSTED')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

// Prevent transient third-party SDK rejections (e.g., aborted map tiles or clipboard denial) from crashing the app
window.addEventListener('unhandledrejection', (event) => {
  const reasonMsg =
    event.reason instanceof Error ? event.reason.message : String(event.reason ?? '');
  if (
    reasonMsg.includes('OverQuotaMapError') ||
    reasonMsg.includes('QuotaExceededError') ||
    reasonMsg.includes('RESOURCE_EXHAUSTED')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
  event.preventDefault();
});

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
