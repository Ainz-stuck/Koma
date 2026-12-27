import type { Metadata, Viewport } from 'next';
import { Caveat, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { Navbar } from '@/components/Navbar';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

const caveat = Caveat({
  subsets: ['latin'],
  variable: '--font-caveat',
  display: 'swap',
  preload: false,
});

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('koma:theme');var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

function resolveMetadataBase(): URL {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (raw) {
    try {
      return new URL(raw);
    } catch {
      // Fall back to localhost when NEXT_PUBLIC_SITE_URL is malformed
    }
  }
  return new URL('http://localhost:3000');
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: {
    default: 'Koma · Same Photo Strip, Anywhere',
    template: '%s | Koma Studio',
  },
  description:
    'Same photo strip, anywhere. Solo & real-time Duo online photobooth studio with synchronized split-screen capture, AR face props, collaborative strip editing, and instant 300 DPI prints.',
  twitter: {
    card: 'summary_large_image',
  },
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FAFAFA' },
    { media: '(prefers-color-scheme: dark)', color: '#0E0E10' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} ${caveat.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="overflow-x-clip bg-canvas text-ink antialiased selection:bg-accent/20 selection:text-ink">
        <a href="#main-content" className="koma-skip-link">
          Skip to main content
        </a>
        <div className="flex min-h-[100dvh] flex-col">
          <Navbar />
          <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
