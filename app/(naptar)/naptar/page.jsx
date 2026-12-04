import PublicCalendar from '@/components/PublicCalendar';

// A naptár külön is telepíthető, saját névvel és ikonnal
export const metadata = {
  title: 'Eseménynaptár – Tavern',
  manifest: '/naptar.webmanifest',
  appleWebApp: { capable: true, title: 'Tavern Naptár', statusBarStyle: 'black' },
  icons: { apple: '/naptar-icon-180.png' },
};

export default function PublicCalendarPage() {
  return <PublicCalendar />;
}
