import PrereleaseConfirm from '@/components/PrereleaseConfirm';
import { isCity } from '@/lib/prerelease';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Jelentkezés megerősítése – Tavern', robots: { index: false, follow: false } };

// A prerelease jelentkezés megerősítése az e-mailben kapott gombbal (components/PrereleaseConfirm.jsx)
export default async function ConfirmPage({ searchParams }) {
  const { token, hely } = await searchParams;
  return <PrereleaseConfirm token={typeof token === 'string' ? token : ''} city={isCity(hely) ? hely : null} />;
}
