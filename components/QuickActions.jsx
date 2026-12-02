"use client";
import Link from 'next/link';
import {
  CopyOutlined, MobileOutlined, ShoppingCartOutlined, TrophyOutlined, BarChartOutlined, TeamOutlined, StarOutlined,
  DashboardOutlined, GlobalOutlined, CalendarOutlined, ContactsOutlined, InboxOutlined } from '@ant-design/icons';
import { GAME_CONFIG } from '@/lib/gameConfig';
import s from './QuickActions.module.css';

const WEBSITE_ADMIN = `${process.env.NEXT_PUBLIC_WEBSITE_URL || '/weblapteszt'}/admin`;

// Az admin gyors gombjai a bejelentkezett felhasználó rangja és jogai szerint:
// mindenkinek Generátor, Check-in, Statisztika, Naptár; a Játékosok annak, aki legalább egy játékot kezel; az Előrendelés, a Pokémon prerelease, a Ligák, a Weboldal és a Felhasználók csak annak,
// akinek a csoportja megadja; a Rendszer csak a tulajdonosnak. Telefonon görgethető sor, gépen egy sorban.
export function quickActionsFor(app) {
  const owner = app.userRole === 'owner';
  const has = (f) => owner || app.hasFeature(f);
  return [
    ['Generátor', '/admin/generator', CopyOutlined],
    ['Check-in', '/admin/checkin', MobileOutlined],
    Object.keys(GAME_CONFIG).some(g => owner || app.canManageGame?.(g)) && ['Játékosok', '/admin/jatekosok', ContactsOutlined],
    has('preorders') && ['Előrendelés', '/admin/elorendeles', ShoppingCartOutlined],
    app.canPrerelease && ['Pokémon prerelease', '/admin/prerelease', StarOutlined],
    has('leagues') && ['Ligák', '/admin/liga', TrophyOutlined],
    has('mailbox') && ['Levelek', '/admin/levelek', InboxOutlined],
    ['Statisztika', '/admin/statisztika', BarChartOutlined],
    has('users') && ['Felhasználók', '/admin/felhasznalok', TeamOutlined],
    owner && ['Rendszer', '/admin/rendszer', DashboardOutlined],
    has('website') && ['Weboldal', WEBSITE_ADMIN, GlobalOutlined, true],
    ['Naptár', '/naptar', CalendarOutlined, true],
  ].filter(Boolean);
}

export default function QuickActions({ app }) {
  const items = quickActionsFor(app);
  return (
    <nav className={`${s.quick} ${s.bar}`} style={{ '--n': items.length }} aria-label="Gyors gombok">
      {items.map(([label, href, Icon, external]) => (external
        ? <a key={href} href={href} className={s.btn}><Icon aria-hidden="true" /><span>{label}</span></a>
        : <Link key={href} href={href} className={s.btn}><Icon aria-hidden="true" /><span>{label}</span></Link>))}
    </nav>
  );
}
