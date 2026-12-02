"use client";
import { useEffect, useState } from 'react';
import { InputNumber, Switch, Button, Tag, message } from 'antd';
import { LinkOutlined, SaveOutlined } from '@ant-design/icons';

// Pokémon prerelease (app/(naptar)/admin/prerelease): városonként a jelentkezési szabály (legfeljebb hány időpontra jelentkezhet
// egy ember, 0 = korlátlan; csoportonként csak egy-e), az oldal linkje és a közelgő időpontok.
const panel = 'rounded-2xl border p-4 md:p-5 bg-[#1f1719] border-[#3a2a2d] flex flex-col gap-3';
const label = { color: '#E0D6C8', fontWeight: 700, fontSize: 15 };
const muted = { color: '#9a8a8c', fontSize: 13 };
const fmt = (d) => { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleString('hu-HU', { month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' }); };

function City({ city, msg }) {
  const [saved, setSaved] = useState(city.settings);
  const [form, setForm] = useState(city.settings);
  const [saving, setSaving] = useState(false);
  const changed = form.maxChoices !== saved.maxChoices || form.onePerGroup !== saved.onePerGroup;
  const canSave = changed && Number.isInteger(form.maxChoices);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin-prerelease', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ city: city.id, ...form }) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) { msg.error(json?.error || 'A mentés most nem sikerült.'); return; }
      msg.success('Mentve. Az oldalon azonnal így működik.');
      setSaved(json.settings); setForm(json.settings);
    } catch {
      msg.error('Hálózati hiba történt.');
    } finally {
      setSaving(false);
    }
  };
  const copy = async () => {
    const url = `${window.location.origin}${city.path}`;
    try { await navigator.clipboard.writeText(url); msg.success('A link a vágólapon.'); } catch { msg.info(url); }
  };

  return (
    <section className={panel} aria-labelledby={`pre-${city.id}`} data-pre-varos={city.id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`pre-${city.id}`} style={{ ...label, fontSize: 18, margin: 0 }}>{city.name}</h2>
        <Button icon={<LinkOutlined />} onClick={copy} style={{ minHeight: 44 }} data-pre-link>Link másolása</Button>
      </div>
      <span style={muted}>{city.stores} · <a href={city.path} target="_blank" rel="noopener noreferrer" style={{ color: '#E5B15D' }}>www.tavern.hu{city.path}</a></span>

      <label className="flex flex-wrap items-center gap-3" style={label}>
        <span>Legfeljebb hány időpontra jelentkezhet egy ember?</span>
        <InputNumber min={0} max={20} precision={0} value={form.maxChoices} onChange={(v) => setForm(f => ({ ...f, maxChoices: v }))} size="large" style={{ width: 96 }} data-pre-max />
      </label>
      <span style={muted}>0 = korlátlan. A már meglévő jelentkezései is beleszámítanak (ugyanazzal az e-mail címmel).</span>
      <label className="flex items-center gap-3" style={{ ...label, minHeight: 44, cursor: 'pointer' }}>
        <Switch checked={form.onePerGroup} onChange={(on) => setForm(f => ({ ...f, onePerGroup: on }))} data-pre-csoport />
        <span>Csoportonként csak egy időpont</span>
      </label>
      <span style={muted}>A csoportot az eseménynél adod meg (pl. „1. hétvége”). Csoport nélküli időpontokra ez nem vonatkozik.</span>
      <Button type="primary" icon={<SaveOutlined />} onClick={save} loading={saving} disabled={!canSave} style={{ alignSelf: 'flex-start', color: canSave ? '#000' : '#9a8a8c', fontWeight: 'bold', minHeight: 44 }} data-pre-mentes>Mentés</Button>

      <h3 style={{ ...label, margin: '8px 0 0' }}>Közelgő időpontok</h3>
      {city.events.length === 0 ? <span style={muted} data-pre-ures>Most nincs közelgő prerelease.</span> : (
        <ul className="flex flex-col gap-2" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
          {city.events.map(e => (
            <li key={e.id} className="rounded-xl p-3 bg-[#2a2022] flex flex-wrap items-center gap-x-3 gap-y-1" data-pre-esemeny={e.id}>
              <b style={{ color: '#E0D6C8' }}>{e.name}</b>
              <span style={muted}>{fmt(e.date)} · {e.storeName}</span>
              {e.group && <Tag style={{ margin: 0 }}>{e.group}</Tag>}
              <Tag color={e.isOpen ? 'green' : 'default'} style={{ margin: 0 }}>{e.isOpen ? 'Nyitott' : 'Lezárva'}</Tag>
              <span style={{ color: '#baaaac', fontSize: 13 }}>{e.active} / {e.max}{e.queue ? ` · várólista: ${e.queue}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function PrereleaseAdmin() {
  const [cities, setCities] = useState(null);
  const [error, setError] = useState('');
  const [msg, ctx] = message.useMessage();

  useEffect(() => {
    let alive = true;
    fetch('/api/admin-prerelease', { cache: 'no-store' })
      .then(async (res) => ({ ok: res.ok, json: await res.json().catch(() => null) }))
      .then(({ ok, json }) => { if (!alive) return; if (ok && json?.cities) setCities(json.cities); else setError(json?.error || 'Most nem tölthető be.'); })
      .catch(() => { if (alive) setError('Hálózati hiba történt.'); });
    return () => { alive = false; };
  }, []);

  if (error) return <div className={panel}><span style={{ color: '#ff7875' }}>{error}</span></div>;
  if (!cities) return <div className={panel}><span style={muted}>Betöltés…</span></div>;
  return (
    <div className="flex flex-col gap-4" data-prerelease-admin>
      {ctx}
      <p style={{ ...muted, margin: 0 }}>Új időpontot a naptárban veszel fel: Új esemény, játék: Pokémon TCG, típus: Prerelease. A bolt dönti el, melyik város oldalán jelenik meg. A naptárban nem lehet rá jelentkezni, csak ezeken az oldalakon.</p>
      {cities.length === 0 && <div className={panel}><span style={muted}>Egyik prerelease bolt eseményeit sem kezelheted.</span></div>}
      {cities.map(c => <City key={c.id} city={c} msg={msg} />)}
    </div>
  );
}
