export interface BootConfig {
  baseUrl: string;
  apiBase: string;
  siteName: string;
  siteTagline: string;
  brandPrimary: string;
  brandAccent: string;
  realtimeUrl: string;
  csrf: string;
  authenticated: boolean;
}

declare global {
  interface Window {
    __ITAMEET__?: BootConfig;
  }
}

const fallback: BootConfig = {
  baseUrl: 'http://localhost/ITAVIDEO',
  apiBase: 'http://localhost/ITAVIDEO/api',
  siteName: 'ITA Meet',
  siteTagline: 'Meet smarter. Together.',
  brandPrimary: '#0f766e',
  brandAccent: '#fb7185',
  realtimeUrl: 'http://localhost:3001',
  csrf: '',
  authenticated: false,
};

export const boot: BootConfig = window.__ITAMEET__ ?? fallback;

export const appBase = (() => {
  try {
    const path = new URL(boot.baseUrl).pathname.replace(/\/+$/, '');
    return path === '' ? '/' : path;
  } catch {
    return '/ITAVIDEO';
  }
})();

export function apiBase(): string {
  return boot.apiBase.replace(/\/+$/, '');
}
