"use client";
import { useState } from 'react';
import { Modal, Input, InputNumber, Select, Button } from 'antd';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import { STORE_NAMES } from '@/lib/permissions';
import { getOpeningHoursWarning } from '@/lib/storeHours';
import { addDays } from '@/lib/eventDates';
import { checkNewDates, firstGroupName, nextGroupName, groupOf, NEW_DATES_MAX, NEW_GROUP_MAX_LENGTH, PRICE_MAX } from '@/lib/prerelease';
import s from './PrereleaseNewDates.module.css';

// Új prerelease időpontok egyszerre, csoportonként (pl. „1. hétvége”: szombat és vasárnap; „2. hétvége”: …). A felhasználó
// kérése (2026-12-02). Ajánl is: az új időpont a csoportban a következő nap, az új csoport az előző egy héttel később. Egy
// gombra mind létrejön (app/api/admin-prerelease, action: 'create'); hiba esetén egyik sem. Egy időponthoz egy sor elég.
// A kitöltött űrlap bezáráskor megmarad, csak a létrehozás után ürül.
const EMPTY_TIME = '10:30'; // a szombati nyitás után fél órával (lib/storeHours.js)
const DEFAULT_MAX = 20;

export default function PrereleaseNewDates({ open, onClose, city, stores, existing, now, messageApi, onCreated }) {
  const used = [...new Set(existing.map(groupOf).filter(Boolean))];
  const fresh = () => ({ name: 'Pokémon Prerelease', description: '', groups: [{ name: firstGroupName(used), dates: [{ date: '', time: EMPTY_TIME, store: stores[0], max: DEFAULT_MAX, price: null }] }] });
  const [draft, setDraft] = useState(null);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const form = draft || fresh();
  const update = (change) => setDraft({ ...form, ...change });
  const setGroup = (gi, change) => update({ groups: form.groups.map((g, i) => (i === gi ? { ...g, ...change } : g)) });
  const setDate = (gi, di, change) => setGroup(gi, { dates: form.groups[gi].dates.map((d, i) => (i === di ? { ...d, ...change } : d)) });

  const addDate = (gi) => {
    const last = form.groups[gi].dates.at(-1);
    setGroup(gi, { dates: [...form.groups[gi].dates, { ...last, date: addDays(last.date, 1) || '' }] });
  };
  const addGroup = () => {
    const last = form.groups.at(-1);
    update({ groups: [...form.groups, { name: nextGroupName(last.name, [...used, ...form.groups.map(g => g.name)]), dates: last.dates.map(d => ({ ...d, date: addDays(d.date, 7) || '' })) }] });
  };
  const removeDate = (gi, di) => {
    const dates = form.groups[gi].dates.filter((_, i) => i !== di);
    // az utolsó időponttal a csoport is eltűnik
    update({ groups: dates.length ? form.groups.map((g, i) => (i === gi ? { ...g, dates } : g)) : form.groups.filter((_, i) => i !== gi) });
  };

  const total = form.groups.reduce((n, g) => n + g.dates.length, 0);
  const { errors } = checkNewDates({ name: form.name, groups: form.groups, stores, existing, now });
  const shown = tried ? errors : {};
  const errorCount = Object.keys(shown).length;

  const create = async () => {
    setTried(true);
    if (Object.keys(errors).length || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin-prerelease', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'create', city, ...form }) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) { messageApi.error(json?.error || 'A létrehozás most nem sikerült. Egyik időpont sem jött létre.'); return; }
      messageApi.success(json.created === 1 ? 'Az időpont létrejött.' : `${json.created} időpont létrejött.`);
      setDraft(null);
      setTried(false);
      onCreated();
    } catch {
      messageApi.error('Hálózati hiba történt. Nézd meg a listában, létrejöttek-e az időpontok.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onCancel={onClose} width={900} mask={{ closable: false }} title="Új prerelease időpontok"
      footer={[
        <Button key="megse" size="large" onClick={onClose}>Bezárás</Button>,
        <Button key="letrehoz" size="large" type="primary" loading={busy} disabled={!total} onClick={create} data-uj-letrehoz>{total > 1 ? `${total} időpont létrehozása` : 'Időpont létrehozása'}</Button>,
      ]}>
      <div className={s.form} data-uj-idopontok>
        <label className={s.field}>
          <span>Az esemény neve</span>
          <Input size="large" maxLength={200} value={form.name} onChange={(e) => update({ name: e.target.value })} status={shown.name ? 'error' : undefined} data-uj-nev />
          {shown.name && <em role="alert">{shown.name}</em>}
        </label>

        {form.groups.map((g, gi) => (
          <fieldset key={gi} className={s.group} data-uj-csoport={gi}>
            <legend className={s.hidden}>{g.name || `${gi + 1}. csoport`}</legend>
            <label className={s.field}>
              <span>Csoport</span>
              <Input size="large" maxLength={NEW_GROUP_MAX_LENGTH} value={g.name} onChange={(e) => setGroup(gi, { name: e.target.value })} placeholder="Nem kötelező, például 1. hétvége" status={shown[`g${gi}`] ? 'error' : undefined} data-uj-csoportnev />
              {shown[`g${gi}`] && <em role="alert">{shown[`g${gi}`]}</em>}
            </label>
            {g.dates.map((d, di) => {
              const error = shown[`${gi}-${di}`];
              const hours = !error && d.date && d.time ? getOpeningHoursWarning(d.store, `${d.date}T${d.time}`) : null;
              const label = `${g.name || `${gi + 1}. csoport`}, ${di + 1}. időpont`;
              return (
                <div key={di} className={s.row} data-uj-sor={`${gi}-${di}`}>
                  <label className={s.field}><span>Dátum</span><Input size="large" type="date" value={d.date} min={now.slice(0, 10)} onChange={(e) => setDate(gi, di, { date: e.target.value })} status={error ? 'error' : undefined} data-uj-datum /></label>
                  <label className={s.field}><span>Kezdés</span><Input size="large" type="time" value={d.time} onChange={(e) => setDate(gi, di, { time: e.target.value })} status={error ? 'error' : undefined} data-uj-ido /></label>
                  <div className={s.field}><span>Bolt</span><Select size="large" aria-label={`Bolt: ${label}`} value={d.store} disabled={stores.length === 1} onChange={(v) => setDate(gi, di, { store: v })} options={stores.map(id => ({ value: id, label: STORE_NAMES[id] }))} /></div>
                  <label className={s.field}><span>Férőhely</span><InputNumber size="large" min={1} max={500} precision={0} value={d.max} onChange={(v) => setDate(gi, di, { max: v })} style={{ width: '100%' }} data-uj-ferohely /></label>
                  <label className={s.field}><span>Ár (Ft)</span><InputNumber size="large" min={1} max={PRICE_MAX} precision={0} value={d.price} onChange={(v) => setDate(gi, di, { price: v })} placeholder="Nem kötelező" formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} parser={(v) => { const n = String(v || '').replace(/\D/g, ''); return n ? Number(n) : null; }} style={{ width: '100%' }} data-uj-ar /></label>
                  <Button size="large" type="text" icon={<DeleteOutlined />} onClick={() => removeDate(gi, di)} disabled={total === 1} aria-label={`Törlés: ${label}`} className={s.remove} data-uj-torol />
                  {error && <em role="alert">{error}</em>}
                  {hours && <p className={s.warn}>{hours}</p>}
                </div>
              );
            })}
            <Button size="large" icon={<PlusOutlined />} onClick={() => addDate(gi)} disabled={total >= NEW_DATES_MAX} className={s.add} data-uj-meg>Még egy időpont ebbe a csoportba</Button>
          </fieldset>
        ))}
        <Button size="large" icon={<PlusOutlined />} onClick={addGroup} disabled={total + form.groups.at(-1).dates.length > NEW_DATES_MAX} data-uj-csoport-gomb>Új csoport, egy héttel később</Button>

        <label className={s.field}>
          <span>Leírás (nem kötelező, mindegyikhez ez kerül)</span>
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 8 }} maxLength={5000} value={form.description} onChange={(e) => update({ description: e.target.value })} data-uj-leiras />
        </label>
        {errorCount > 0 && <p className={s.summary} role="status" data-uj-hiba>{shown.all || `Még ${errorCount} helyen javítani kell.`}</p>}
      </div>
    </Modal>
  );
}
