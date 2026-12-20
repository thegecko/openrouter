import { useEffect, useRef, useState } from 'preact/hooks';

// ==========================================
// DYNAMIC SINGLE-FILE PWA INJECTION
// Ported verbatim from the original app: manifest and service worker
// are generated via Blob URLs so the build stays a single HTML file.
// ==========================================
export function setupSingleFilePWA(): void {
  try {
    // 1. Generate an SVG Icon for the App
    const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" fill="#101010"/><rect x="64" y="64" width="384" height="384" rx="96" fill="#1A1A1A" stroke="#2A2A2A" stroke-width="16"/><path d="M160 352 L256 256 L352 352 M160 160 L256 256 L352 160" stroke="#0A84FF" stroke-width="48" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="256" cy="256" r="32" fill="#30D158"/></svg>`;
    const iconDataUrl =
      'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgIcon)));

    // 2. Dynamically Generate manifest.json Blob
    const manifest = {
      name: 'OpenRouter Modern',
      short_name: 'OR Chat',
      start_url: window.location.href.split('?')[0],
      display: 'standalone',
      background_color: '#101010',
      theme_color: '#1A1A1A',
      icons: [
        { src: iconDataUrl, sizes: '512x512', type: 'image/svg+xml', purpose: 'any maskable' },
      ],
    };
    const manifestBlob = new Blob([JSON.stringify(manifest)], {
      type: 'application/manifest+json',
    });
    (document.getElementById('manifestLink') as HTMLLinkElement).href =
      URL.createObjectURL(manifestBlob);

    // 3. Dynamically Generate Service Worker Blob
    const swCode = `
                self.addEventListener('install', (e) => self.skipWaiting());
                self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
                self.addEventListener('fetch', (e) => {
                    e.respondWith(fetch(e.request).catch(() => new Response('Offline Mode - Check Connection.')));
                });
            `;
    const swBlob = new Blob([swCode], { type: 'application/javascript' });
    const swUrl = URL.createObjectURL(swBlob);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register(swUrl)
        .catch((err) => console.log('SW registration skipped (Context restricted)'));
    }
  } catch (e) {
    console.log('PWA setup skipped:', e);
  }
}

// --- PWA INSTALL PROMPT HANDLING ---
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function usePWAInstall(): { canInstall: boolean; install: () => Promise<void> } {
  const [canInstall, setCanInstall] = useState(false);
  const deferredPrompt = useRef<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      deferredPrompt.current = e as BeforeInstallPromptEvent;
      setCanInstall(true);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const install = async () => {
    if (!deferredPrompt.current) return;
    await deferredPrompt.current.prompt();
    const { outcome } = await deferredPrompt.current.userChoice;
    if (outcome === 'accepted') {
      setCanInstall(false);
    }
    deferredPrompt.current = null;
  };

  return { canInstall, install };
}
