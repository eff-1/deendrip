import React from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { ADMIN_COOKIE_NAME } from '@/lib/auth';
import { getAdminLoginPath, isValidAdminSlugCandidate } from '@/lib/adminRoute';
import { verifyLiveAdminSession } from '@/lib/enterpriseDb';
import { ROLE_DEFINITIONS } from '@/lib/adminRbac';
import AdminDashboardClient from '@/components/admin/AdminDashboardClient';

export const dynamic = 'force-dynamic';

export default async function SecretAdminPage({
  params,
}: {
  params: Promise<{ adminSlug: string }>;
}) {
  const { adminSlug } = await params;
  if (!isValidAdminSlugCandidate(adminSlug)) {
    notFound();
  }

  const loginPath = getAdminLoginPath();
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;

  if (!token) {
    redirect(loginPath);
  }

  const admin = await verifyLiveAdminSession(token);
  if (!admin) {
    redirect(loginPath);
  }

  return (
    <AdminDashboardClient
      loginPath={loginPath}
      initialAdmin={{
        id: admin.id,
        email: admin.email,
        name: admin.name,
        role: admin.role,
        roleLabel: ROLE_DEFINITIONS[admin.role]?.label || admin.role,
        permissions: admin.permissions,
        mfaEnabled: admin.mfaEnabled,
        iat: admin.iat,
      }}
    />
  );
}
