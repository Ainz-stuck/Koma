import type { NextConfig } from 'next';

// Keep next.config.ts free of runtime imports so Next 15 skips its TS hook (which breaks Node 22 ESM loading for Tailwind v4).
const PHASE_DEVELOPMENT_SERVER = 'phase-development-server';

export default function nextConfig(phase: string): NextConfig {
  return {
    // Isolate dev artifacts from `next build` so running a production build never breaks a live dev server.
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    images: {
      formats: ['image/avif', 'image/webp'],
      deviceSizes: [640, 768, 1024, 1280, 1536],
    },
    experimental: {
      optimizePackageImports: ['@phosphor-icons/react'],
    },
    async headers() {
      return [
        {
          source: '/(.*)',
          headers: [
            {
              key: 'X-Content-Type-Options',
              value: 'nosniff',
            },
            {
              key: 'X-Frame-Options',
              value: 'DENY',
            },
            {
              key: 'Referrer-Policy',
              value: 'no-referrer',
            },
            {
              key: 'Permissions-Policy',
              value: 'camera=(self), microphone=(self), geolocation=()',
            },
          ],
        },
        {
          source: '/images/:path*',
          headers: [
            {
              key: 'Cache-Control',
              value: 'public, max-age=31536000, immutable',
            },
          ],
        },
      ];
    },
  };
}
