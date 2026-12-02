import { notFound } from 'next/navigation';
import { isMaintenanceOn } from '@/lib/events';
import { loadPrereleasePage } from '@/lib/prereleaseData';
import { PRERELEASE_CITIES, cityFromSlug } from '@/lib/prerelease';
import PrereleasePage from '@/components/PrereleasePage';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const city = cityFromSlug((await params).slug);
  if (!city) return {};
  const title = `Pokémon Prerelease ${PRERELEASE_CITIES[city].name} – Tavern`;
  const description = `Jelentkezz a Pokémon Prerelease-re: ${PRERELEASE_CITIES[city].name}! / Register for the Pokémon Prerelease in ${PRERELEASE_CITIES[city].name}.`;
  // a linket a szervezők osztják meg a helyi közösséggel: a keresőkben ne jelenjen meg
  return { title, description, robots: { index: false, follow: false }, openGraph: { title, description } };
}

// Pokémon prerelease jelentkezés városonként (lib/prerelease.js): /pokemon/prerelease-debrecen, /pokemon/prerelease-miskolc.
// Az időpontok a naptár „Prerelease” típusú Pokémon eseményei; mindig friss (a létszám miatt).
export default async function Page({ params }) {
  const city = cityFromSlug((await params).slug);
  if (!city) notFound();
  if (await isMaintenanceOn().catch(() => false)) return <PrereleasePage city={city} maintenance />;
  const data = await loadPrereleasePage(city).catch((err) => { console.error('prerelease page error:', err); return null; });
  if (!data) return <PrereleasePage city={city} loadError />;
  return <PrereleasePage city={city} events={data.events} settings={data.settings} />;
}
