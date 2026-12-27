import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Koma Studio',
    short_name: 'Koma',
    description:
      'Same photo strip, anywhere. Solo & real-time Duo online photobooth studio with synchronized split-screen capture, AR face props, and instant 300 DPI prints.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAFAFA',
    theme_color: '#CC3222',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
      {
        src: '/apple-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  };
}
