"use client";
import { redirect } from 'next/navigation';
import { useCalendar } from '@/app/useCalendar';
import { useLoaderGate } from '@/lib/loaderGate';
import AdminPage, { AdminLoading } from '@/components/AdminPage';
import PrereleaseAdmin from '@/components/PrereleaseAdmin';

// Pokémon prerelease („Pokémon prerelease” jog): városonként a választási szabály és a közelgő prerelease időpontok (lib/prerelease.js)
export default function PrereleaseAdminPage() {
  const app = useCalendar();
  const waiting = useLoaderGate(app.loading);
  if (waiting) return <AdminLoading name={app.userDisplayName} />;
  if (app.userRole !== 'owner' && !(app.userRole === 'admin' && app.hasFeature('prerelease'))) redirect('/admin');
  return (
    <AdminPage title="Pokémon prerelease" width="narrow">
      {app.contextHolder}
      <PrereleaseAdmin />
    </AdminPage>
  );
}
