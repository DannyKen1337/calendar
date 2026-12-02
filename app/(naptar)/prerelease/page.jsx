import { isMaintenanceOn } from '@/lib/events';
import { loadPrereleasePage } from '@/lib/prereleaseData';
import PrereleasePage from '@/components/PrereleasePage';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Pokémon Prerelease – Tavern',
  description: 'Jelentkezz a Pokémon Prerelease-re a Tavernben! / Register for the Pokémon Prerelease at Tavern.',
  openGraph: { title: 'Pokémon Prerelease – Tavern', description: 'Nyisd ki elsőként az új szettet! / Open the new set first!' },
};

// Prerelease jelentkezés (lib/prerelease.js). Az időpontok a naptár „Prerelease” típusú eseményei; mindig friss (a létszám miatt).
export default async function Page() {
  if (await isMaintenanceOn().catch(() => false)) return <PrereleasePage maintenance />;
  const data = await loadPrereleasePage().catch((err) => { console.error('prerelease page error:', err); return null; });
  if (!data) return <PrereleasePage loadError />;
  return <PrereleasePage events={data.events} settings={data.settings} />;
}
