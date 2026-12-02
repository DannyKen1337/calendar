// Az admin / naptár hook (app/useCalendar.js) műveletei: jelentkezés, leiratkozás, kézi versenyző, megjelenés, decklist, Riftbound.
// Saját hook: a useCalendar a végén hívja (a ctx a hook állapota és közös függvényei, név szerint); a viselkedés a régi hookéval azonos.

import { isPokemonPrerelease } from '@/lib/eventTypes';
import { prereleasePath } from '@/lib/prerelease';

export function useRegistrationActions({ setTournaments, userEmail, setRgnSyncing, setIsEventDetailsModalOpen, selectedEventToJoin, setSelectedEventToJoin, setIsUnsubscribeModalOpen, registrations, setRegistrations, togglingGateId, setTogglingGateId, isUnsubscribing, setIsUnsubscribing, unsubscribeForm, messageApi, pendingMarks, fetchData, postAction }) {
  const initiateJoin = (tournament) => {
    setIsEventDetailsModalOpen(false);
    if (tournament.isOpenAttendance) return; // kötetlen létszámú eseményre nincs jelentkezés
    if (tournament.external_url) { window.open(tournament.external_url, '_blank', 'noopener,noreferrer'); return; }
    // prerelease: a saját oldalán (több időpont egyszerre, lib/prerelease.js)
    if (isPokemonPrerelease(tournament)) { window.location.href = prereleasePath(tournament); return; }
    // Jelentkezés külön, játékhoz tematikus oldalon. Beágyazva (webshop iframe) az iframe-en belül nyílik meg, kompakt nézetben.
    const embedded = document.documentElement.classList.contains('tavern-embed');
    window.location.href = `/jelentkezes/${encodeURIComponent(String(tournament._id || tournament.id))}${embedded ? '?embed=1' : ''}`;
  };

  const initiateUnsubscribe = (tournament) => {
    setIsEventDetailsModalOpen(false); setSelectedEventToJoin(tournament); unsubscribeForm.resetFields();
    if (userEmail) unsubscribeForm.setFieldsValue({ email: userEmail });
    setIsUnsubscribeModalOpen(true);
  };

  const submitUnsubscribe = async (values) => {
    if (isUnsubscribing || !selectedEventToJoin) return; // dupla kattintás ellen
    const eId = String(selectedEventToJoin._id || selectedEventToJoin.id);
    const email = String(values.email || '').trim().toLowerCase();
    setIsUnsubscribing(true);
    try {
      const response = await fetch('/api/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'UNSUBSCRIBE_BY_EMAIL', payload: { tournamentId: eId, email } }) });
      let result = null;
      try { result = await response.json(); } catch { result = null; }
      if (!response.ok || !result || result.error) { messageApi.error((result && result.error) || 'A leiratkozás most nem sikerült. Kérlek próbáld újra.'); return; }
      if (result.emailSent) messageApi.success({ content: "Ha erről a címről van jelentkezés, elküldtük e-mailben a leiratkozó linket. Nézd meg a postafiókod (a spam mappát is)!", duration: 8 });
      else messageApi.success("Sikeresen lejelentkeztél az eseményről.");
      setIsUnsubscribeModalOpen(false); unsubscribeForm.resetFields();
      fetchData(true);
    } catch { messageApi.error("Hálózati hiba történt."); }
    finally { setIsUnsubscribing(false); }
  };

  // Versenyző hozzáadása az admin által (helyszíni / telefonos jelentkezés). Sikerkor true.

  // Versenyző hozzáadása az admin által (helyszíni / telefonos jelentkezés). Sikerkor true.
  const adminAddRegistration = async (tournamentId, values) => {
    const result = await postAction('ADMIN_ADD_REGISTRATION', { tournamentId: String(tournamentId), ...values });
    if (!result) return false;
    messageApi.success(result.isQueue ? 'Versenyző hozzáadva a várólistához.' : 'Versenyző hozzáadva.');
    fetchData(true);
    return true;
  };

  // Check-in: azonnal (optimistán) jelöljük, hiba esetén visszaállítjuk; utána frissítjük a statisztikát
  // Megjelenés / decklist jelölése: azonnal látszik (optimista), és amíg a mentés nincs kész, a közben beérkező
  // háttérfrissítés (amely még a mentés előtti állapotot hozza) nem veheti ki a pipát. A jelölés csak akkor
  // adja át a helyét a szerver adatának, ha az a mentés befejezése UTÁN indult lekérésből jön.

  // Check-in: azonnal (optimistán) jelöljük, hiba esetén visszaállítjuk; utána frissítjük a statisztikát
  // Megjelenés / decklist jelölése: azonnal látszik (optimista), és amíg a mentés nincs kész, a közben beérkező
  // háttérfrissítés (amely még a mentés előtti állapotot hozza) nem veheti ki a pipát. A jelölés csak akkor
  // adja át a helyét a szerver adatának, ha az a mentés befejezése UTÁN indult lekérésből jön.
  const markSet = (registrationId, field, value, actionType) => {
    const id = String(registrationId);
    const key = `${id}:${field}`;
    const prev = registrations.find(r => String(r._id || r.id) === id)?.[field];
    const apply = (v) => setRegistrations(list => list.map(r => String(r._id || r.id) === id ? { ...r, [field]: v ?? undefined } : r));
    const mark = { id, field, value, doneAt: null };
    pendingMarks.current.set(key, mark);
    apply(value);
    postAction(actionType, { registrationId: id, [field]: value }).then((ok) => {
      if (pendingMarks.current.get(key) !== mark) return; // közben újra kattintott: az újabb jelölés számít
      if (!ok) { pendingMarks.current.delete(key); apply(prev); return; }
      mark.doneAt = Date.now();
      if (field === 'attended') fetchData(true); // a megbízhatósági statisztika frissítéséhez
    });
  };

  const setAttendance = (registrationId, attended) => markSet(registrationId, 'attended', attended, 'SET_ATTENDANCE');

  const setDecklist = (registrationId, decklist) => markSet(registrationId, 'decklist', decklist, 'SET_DECKLIST');

  // Riftbound jelentkezők azonnali frissítése a Riftbound oldalról

  // Riftbound jelentkezők azonnali frissítése a Riftbound oldalról
  const syncRgn = async (tournamentId) => {
    setRgnSyncing(true);
    const ok = await postAction('RGN_SYNC', { tournamentId: String(tournamentId) });
    setRgnSyncing(false);
    if (ok) { messageApi.success('Jelentkezők frissítve a Riftbound oldalról.'); fetchData(true); }
  };

  const handleRemoveRegistration = async (registrationId) => {
    if (!(await postAction('REMOVE_REGISTRATION', { registrationId }))) return;
    messageApi.success("Jelentkező törölve.");
    fetchData(true);
  };

  const handleToggleGate = async (tournamentId, newState) => {
    const id = String(tournamentId);
    if (togglingGateId === id) return; // dupla kattintás ellen
    const isTarget = (t) => String(t._id || t.id) === id;
    const setOpen = (value) => setTournaments(prev => prev.map(t => isTarget(t) ? { ...t, is_open: value } : t));
    setTogglingGateId(id);
    // Azonnali (optimista) frissítés: nincs teljes oldalas betöltés, a szűrők, a keresés és a görgetés megmarad
    setOpen(newState);
    try {
      const response = await fetch('/api/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'TOGGLE_GATE', payload: { tournamentId: id, newState } }) });
      const result = await response.json();
      if (result.error || !response.ok) {
        setOpen(!newState);
        messageApi.error(result.error || 'A művelet nem sikerült.');
      } else {
        messageApi.success(newState ? 'Jelentkezés megnyitva.' : 'Jelentkezés lezárva.');
        fetchData(true);
      }
    } catch {
      setOpen(!newState);
      messageApi.error('Hálózati hiba történt.');
    }
    setTogglingGateId(null);
  };

  return { initiateJoin, initiateUnsubscribe, submitUnsubscribe, adminAddRegistration, markSet, setAttendance, setDecklist, syncRgn, handleRemoveRegistration, handleToggleGate };
}
