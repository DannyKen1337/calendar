"use client";
import { redirect } from 'next/navigation';
import { useCalendar } from '@/app/useCalendar';
import { useLoaderGate } from '@/lib/loaderGate';
import AdminPage, { AdminLoading } from '@/components/AdminPage';
import BroadcastAdmin from '@/components/BroadcastAdmin';

// Telefonos értesítés küldése a látogatóknak („Értesítés küldése” jog; lib/broadcast.js)
export default function BroadcastPage() {
  const app = useCalendar();
  const waiting = useLoaderGate(app.loading);
  if (waiting) return <AdminLoading name={app.userDisplayName} />;
  if (app.userRole !== 'owner' && !(app.userRole === 'admin' && app.hasFeature('broadcast'))) redirect('/admin');
  return (
    <AdminPage title="Értesítés küldése">
      {app.contextHolder}
      <BroadcastAdmin app={app} />
    </AdminPage>
  );
}
