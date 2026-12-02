"use client";
import { redirect } from 'next/navigation';
import { useCalendar } from '@/app/useCalendar';
import { useLoaderGate } from '@/lib/loaderGate';
import AdminPage, { AdminLoading } from '@/components/AdminPage';
import PrereleaseAdmin from '@/components/PrereleaseAdmin';
import { AdminModals } from '@/components/calendar/AdminModals';

// Pokémon prerelease („Pokémon prerelease” és Pokémon TCG jog): városonként az időpontok és a jelentkezési szabály
// (lib/prerelease.js). Az új időpont, a szerkesztés és a jelentkezők ugyanazok az ablakok, mint az Események oldalon.
export default function PrereleaseAdminPage() {
  const app = useCalendar();
  const waiting = useLoaderGate(app.loading);
  if (waiting) return <AdminLoading name={app.userDisplayName} />;
  if (!app.canPrerelease) redirect('/admin');
  return (
    <AdminPage title="Pokémon prerelease">
      {app.contextHolder}
      <PrereleaseAdmin app={app} />
      <AdminModals app={app} prerelease />
    </AdminPage>
  );
}
