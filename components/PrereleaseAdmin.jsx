"use client";
import { useEffect, useState } from 'react';
import { InputNumber, Switch, Button, Tag, message } from 'antd';
import { LinkOutlined, SaveOutlined } from '@ant-design/icons';

// Prerelease beállítások (app/(naptar)/admin/prerelease): legfeljebb hány időpontra jelentkezhet egy ember (0 = korlátlan),
// és csoportonként csak egy-e. Alatta a közelgő prerelease időpontok (a naptárban „Prerelease” típusú események).
const panel = 'rounded-2xl border p-4 md:p-5 bg-[#1f1719] border-[#3a2a2d] flex flex-col gap-3';
const label = { color: '#E0D6C8', fontWeight: 700, fontSize: 15 };
const muted = { color: '#9a8a8c', fontSize: 13 };
const fmt = (d) => { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleString('hu-HU', { month: 'short', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' }); };

export default function PrereleaseAdmin() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, ctx] = message.useMessage();

  const load = async () => {
    const res = await fetch('/api/admin-prerelease', { cache: 'no-store' });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) { setError(json?.error || 'Most nem tölthető be.'); return; }
    setData(json); setForm(json.settings);
  };
  // Az első betöltés külső rendszerből (API) szinkronizál, ezért effektben fut
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, []);

  if (error && !data) return <div className={panel}><span style={{ color: '#ff7875' }}>{error}</span></div>;
  if (!data || !form) return <div className={panel}><span style={muted}>Betöltés…</span></div>;
  const changed = form.maxChoices !== data.settings.maxChoices || form.onePerGroup !== data.settings.onePerGroup;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const save = async () => {
    setSaving(true);
    const res = await fetch('/api/admin-prerelease', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    const json = await res.json().catch(() => null);
    setSaving(false);
    if (!res.ok || !json?.success) { msg.error(json?.error || 'A mentés most nem sikerült.'); return; }
    msg.success('Mentve. A prerelease oldalon azonnal így működik.');
    setData(d => ({ ...d, settings: json.settings })); setForm(json.settings);
  };
  const copy = async () => { try { await navigator.clipboard.writeText(`${origin}/prerelease`); msg.success('A link a vágólapon.'); } catch { msg.info(`${origin}/prerelease`); } };

  return (
    <div className="flex flex-col gap-4" data-prerelease-admin>
      {ctx}
      <section className={panel} aria-labelledby="pre-szabaly">
        <h2 id="pre-szabaly" style={{ ...label, fontSize: 17, margin: 0 }}>Jelentkezési szabály</h2>
        <label className="flex flex-wrap items-center gap-3" style={label}>
          <span>Legfeljebb hány időpontra jelentkezhet egy ember?</span>
          <InputNumber min={0} max={20} value={form.maxChoices} onChange={(v) => setForm(f => ({ ...f, maxChoices: Number.isInteger(v) ? v : 0 }))} disabled={!data.canEdit} size="large" style={{ width: 96 }} data-pre-max />
        </label>
        <span style={muted}>0 = korlátlan. A már meglévő jelentkezései is beleszámítanak (ugyanazzal az e-mail címmel).</span>
        <label className="flex items-center gap-3" style={{ ...label, minHeight: 44, cursor: data.canEdit ? 'pointer' : 'default' }}>
          <Switch checked={form.onePerGroup} onChange={(on) => setForm(f => ({ ...f, onePerGroup: on }))} disabled={!data.canEdit} data-pre-csoport />
          <span>Csoportonként csak egy időpont</span>
        </label>
        <span style={muted}>A csoportot az eseménynél adod meg (pl. „1. hétvége”). Csoport nélküli időpontokra ez nem vonatkozik.</span>
        {data.canEdit
          ? <Button type="primary" icon={<SaveOutlined />} onClick={save} loading={saving} disabled={!changed} style={{ alignSelf: 'flex-start', color: '#000', fontWeight: 'bold', minHeight: 44 }} data-pre-mentes>Mentés</Button>
          : <span style={muted}>A szabályt az állíthatja, aki Pokémon eseményeket kezelhet.</span>}
      </section>

      <section className={panel} aria-labelledby="pre-idopontok">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="pre-idopontok" style={{ ...label, fontSize: 17, margin: 0 }}>Közelgő prerelease időpontok</h2>
          <Button icon={<LinkOutlined />} onClick={copy} style={{ minHeight: 44 }} data-pre-link>Az oldal linkje</Button>
        </div>
        <span style={muted}>Új időpontot a naptárban veszel fel: Új esemény › típus: „Prerelease”. A jelentkezés a <a href="/prerelease" target="_blank" rel="noopener noreferrer" style={{ color: '#E5B15D' }}>www.tavern.hu/prerelease</a> oldalon van, két nyelven.</span>
        {data.events.length === 0 ? <span style={muted} data-pre-ures>Most nincs közelgő prerelease.</span> : (
          <ul className="flex flex-col gap-2" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            {data.events.map(e => (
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
    </div>
  );
}
