import type { NextConfig } from 'next';
const config: NextConfig = {
  serverExternalPackages: [
    '@napi-rs/keyring',
    'better-sqlite3',
    '@react-pdf/renderer',
    'pdfjs-dist',
    'jsdom',
  ],
  experimental: { serverActions: { bodySizeLimit: '12mb' } },
};
export default config;
