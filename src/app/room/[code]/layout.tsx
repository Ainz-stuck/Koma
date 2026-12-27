import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Duo Room',
  description:
    'Live split-screen Duo photobooth session with synchronized countdowns and collaborative strip editing.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function DuoRoomLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
