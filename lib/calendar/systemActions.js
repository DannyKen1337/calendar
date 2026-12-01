// Az admin / naptár hook (app/useCalendar.js) műveletei: karbantartás, feketelista, adatbázis-mentés, takarítás.
// Saját hook: a useCalendar a végén hívja (a ctx a hook állapota és közös függvényei, név szerint); a viselkedés a régi hookéval azonos.


export function useSystemActions({ setIsMaintenance, blacklistForm, messageApi, fetchData, postAction }) {
  const toggleMaintenance = async (newState) => {
    if (!(await postAction('TOGGLE_MAINTENANCE', { isMaintenance: newState }))) return;
    setIsMaintenance(newState); messageApi.success(newState ? "Karbantartás BEKAPCSOLVA." : "Karbantartás KIKAPCSOLVA."); fetchData(true);
  };

  // Napi telítettség: a modul és a férőhelyek beállítása (tulajdonos), kézi helyfoglalás mentése / törlése

  const handleBanEmail = async (values) => {
    if (!(await postAction('BAN_EMAIL', { email: values.email, reason: values.reason }))) return;
    messageApi.success("E-mail cím feketelistára téve."); blacklistForm.resetFields(); fetchData(true);
  };

  const handleUnbanEmail = async (email) => {
    if (!(await postAction('UNBAN_EMAIL', { email }))) return;
    messageApi.success("Tiltás feloldva."); fetchData(true);
  };

  const handleExportDB = () => window.location.href = '/api/export-db';

  const handleCleanupOldEvents = async () => {
    try {
      const response = await fetch('/api/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'CLEANUP_OLD_EVENTS', payload: {} }) });
      const result = await response.json();
      if (result.error) messageApi.error(result.error);
      else { messageApi.success(`${result.count} db régi esemény törölve!`); fetchData(true); }
    } catch { messageApi.error("Hálózati hiba történt."); }
  };

  return { toggleMaintenance, handleBanEmail, handleUnbanEmail, handleExportDB, handleCleanupOldEvents };
}
