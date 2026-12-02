import { isTestEnv } from '@/lib/testEnv';

// A tesztkörnyezet jelzése minden oldal alján (lib/testEnv.js), hogy ne lehessen összekeverni az élő oldallal.
// A jelzés nem fogja el a kattintást, a mellette lévő link a teszt postafiókot nyitja; élesben nem jelenik meg.
export default function TestBadge() {
  if (!isTestEnv()) return null;
  return (
    <div style={{ position: 'fixed', left: 12, bottom: 12, zIndex: 2147483000, pointerEvents: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
    <div data-tesztkornyezet role="note" style={{ padding: '6px 12px', borderRadius: 999, background: '#d9363e', color: '#fff', font: '800 12px/1.2 system-ui, sans-serif', letterSpacing: '0.08em', textTransform: 'uppercase', boxShadow: '0 4px 14px rgba(0,0,0,0.45)' }}>
      Tesztkörnyezet
    </div>
    {/* a tesztből „kiküldött” levelek (lib/testMailbox.js); új lapon, hogy a megnyitott oldal megmaradjon */}
    <a href="/teszt-posta" target="tavern-teszt-posta" data-teszt-posta-link style={{ pointerEvents: 'auto', padding: '6px 12px', borderRadius: 999, background: '#fff', color: '#7a1216', font: '800 12px/1.2 system-ui, sans-serif', textDecoration: 'none', boxShadow: '0 4px 14px rgba(0,0,0,0.45)' }}>Teszt postafiók</a>
    </div>
  );
}
