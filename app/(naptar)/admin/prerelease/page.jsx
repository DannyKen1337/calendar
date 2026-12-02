"use client";
import { redirect } from 'next/navigation';
import { useCalendar } from '@/app/useCalendar';
import { useLoaderGate } from '@/lib/loaderGate';
import AdminPage, { AdminLoading } from '@/components/AdminPage';
import PrereleaseAdmin from '@/components/PrereleaseAdmin';

// Prerelease beállítások: a választási szabály és a közelgő prerelease időpontok (lib/prerelease.js)
export default function PrereleaseAdminPage() {
  const app = useCalendar();
  const waiting = useLoaderGate(app.loading);
  if (waiting) return <AdminLoading name={app.userDisplayName} />;
  if (app.userRole !== 'admin' && app.userRole !== 'owner') redirect('/admin');
  return (
    <AdminPage title="Prerelease" width="narrow">
      {app.contextHolder}
      <PrereleaseAdmin />
    </AdminPage>
  );
}
