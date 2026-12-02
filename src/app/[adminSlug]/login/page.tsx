import React from 'react';
import { notFound } from 'next/navigation';
import { getAdminPortalPath, isValidAdminSlugCandidate } from '@/lib/adminRoute';
import AdminLoginClient from '@/components/admin/AdminLoginClient';

export const dynamic = 'force-dynamic';

export default async function SecretAdminLoginPage({
  params,
}: {
  params: Promise<{ adminSlug: string }>;
}) {
  const { adminSlug } = await params;
  if (!isValidAdminSlugCandidate(adminSlug)) {
    notFound();
  }

  return <AdminLoginClient portalPath={getAdminPortalPath()} />;
}
