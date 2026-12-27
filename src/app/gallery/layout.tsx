import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Film Roll',
  description:
    'Your locally saved Koma photo strips, ready to re-edit, export, or share.',
};

export default function GalleryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
