"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarOutlined, MailOutlined, InboxOutlined, RightOutlined } from '@ant-design/icons';
import s from './AdminAlerts.module.css';

// Az admin tetején nagy felhívás, ha új dolog vár (2026-11-30, a felhasználó kérése; UI UX Pro Max: ikon + szöveg, nem csak
// szín; 44 px fölötti, egész soros linkek; nem lebeg a tartalom fölött; a felolvasónak teljes mondatban, aria-live):
// új asztalfoglalási kérés (az „Asztalfoglalás” joggal), új válasz a saját üzeneteimre, új levél a postafiókban (a
// „Beérkezett levelek” joggal). A „Később” elrejti, amíg nem jön újabb (a darabszámok szerint, böngészőlaponként).
// persistent: ez a sor nem rejthető el (a tulajdonos beállítása a fióknál, pl. a levelekhez: amíg meg nem nyitja vagy
// valaki nem válaszol rá); ha csak ilyen sor van, nincs „Később” gomb.
// items: [{ key, count, text, hint, href, onClick?, persistent? }] – csak a count > 0 sorok látszanak.
const ICONS = { foglalas: CalendarOutlined, uzenet: MailOutlined, level: InboxOutlined };
const HIDE_KEY = 'tavern-felhivas-rejtve';

export default function AdminAlerts({ items }) {
  const active = items.filter(i => i.count > 0);
  const hideable = active.filter(i => !i.persistent);
  const sig = hideable.map(i => `${i.key}:${i.count}`).join('|');
  const [hidden, setHidden] = useState(null);
  // a böngészőlap tárolója csak a böngészőben olvasható: első rajzolás után
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { try { setHidden(sessionStorage.getItem(HIDE_KEY)); } catch { setHidden(''); } }, []);
  // egy új dolog (nagyobb darabszám) újra megjeleníti: a rejtés csak pontosan erre az állapotra szól
  const dismissed = hidden !== null && sig !== '' && hidden === sig;
  const shown = dismissed ? active.filter(i => i.persistent) : active;
  const total = shown.reduce((n, i) => n + i.count, 0);
  const summary = shown.map(i => i.text).join(', ');

  const hide = () => { try { sessionStorage.setItem(HIDE_KEY, sig); } catch { /* */ } setHidden(sig); };

  return (
    <div aria-live="polite" aria-atomic="true">
      {shown.length > 0 && (
        <section className={s.box} aria-label={`Új teendők: ${summary}`} data-felhivas>
          <header className={s.head}>
            <span className={s.dot} aria-hidden="true" />
            <h2 className={s.title}>{total === 1 ? 'Új teendő vár rád' : `${total} új teendő vár rád`}</h2>
            {!dismissed && hideable.length > 0 && <button type="button" className={s.later} onClick={hide} data-felhivas-kesobb>Később</button>}
          </header>
          <ul className={s.list}>
            {shown.map(i => {
              const Icon = ICONS[i.key] || InboxOutlined;
              const inner = (
                <>
                  <span className={s.icon} aria-hidden="true"><Icon /></span>
                  <span className={s.text}><b>{i.text}</b>{i.hint && <span>{i.hint}</span>}</span>
                  <span className={s.count} aria-hidden="true">{i.count}</span>
                  <RightOutlined className={s.chev} aria-hidden="true" />
                </>
              );
              return (
                <li key={i.key}>
                  <Link href={i.href} className={s.row} data-felhivas-sor={i.key}
                    onClick={i.onClick ? (ev) => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button !== 0) return; ev.preventDefault(); i.onClick(); } : undefined}>
                    {inner}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
