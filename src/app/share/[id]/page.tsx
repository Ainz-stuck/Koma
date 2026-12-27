import type { Metadata } from 'next';
import { ShareViewerClient } from '@/components/share/ShareViewerClient';
import { getShareMeta, isValidShareId } from '@/lib/shareStore';

export const dynamic = 'force-dynamic';

type PageProps = {
  params: Promise<{ id: string }>;
};

async function loadShare(id: string) {
  if (!isValidShareId(id)) return null;
  try {
    return await getShareMeta(id);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const share = await loadShare(id);

  if (!share) {
    return {
      title: 'Strip Not Found',
      description: 'This Koma photo strip link has expired or could not be found.',
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const stripTitle = share.title || 'Koma Photo Strip';
  const fullTitle = `${stripTitle} | Koma Studio`;
  const description = `View and download this ${share.mode} photo strip made in Koma Studio${share.dateText ? ` (${share.dateText})` : ''}.`;

  return {
    title: stripTitle,
    description,
    robots: {
      index: false,
      follow: false,
    },
    openGraph: {
      title: fullTitle,
      description,
      type: 'website',
      images: [
        {
          url: share.imageUrl,
          alt: share.title || 'Koma shared photo strip',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      images: [share.imageUrl],
    },
  };
}

export default async function SharePage({ params }: PageProps) {
  const { id } = await params;
  const share = await loadShare(id);
  return <ShareViewerClient initialShare={share} />;
}
