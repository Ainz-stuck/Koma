import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Solo Studio',
  description:
    'Private browser photobooth with countdown capture, upload craft mode, AR face props, and instant 300 DPI strips.',
};

export default function SoloLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
