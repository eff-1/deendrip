import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isValidAdminSlugCandidate } from '@/lib/adminRoute';

export const metadata: Metadata = {
  title: 'Deen Drip Operations',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default async function SecretAdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ adminSlug: string }>;
}) {
  const { adminSlug } = await params;
  if (!isValidAdminSlugCandidate(adminSlug)) {
    notFound();
  }

  return <>{children}</>;
}
