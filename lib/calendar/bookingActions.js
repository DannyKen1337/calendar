// Az admin / naptár hook (app/useCalendar.js) műveletei: napi telítettség, kézi helyfoglalás, asztalfoglalási döntés.
// Saját hook: a useCalendar a végén hívja (a ctx a hook állapota és közös függvényei, név szerint); a viselkedés a régi hookéval azonos.


export function useBookingActions({ setOccupancy, setBookings, fetchData, postAction }) {
  // Napi telítettség: a modul és a férőhelyek beállítása (tulajdonos), kézi helyfoglalás mentése / törlése
  const saveOccupancy = async (changes) => {
    const res = await postAction('SET_OCCUPANCY', changes);
    if (!res) return false;
    if (res.occupancy) setOccupancy(res.occupancy);
    fetchData(true);
    return true;
  };

  const saveBooking = async (booking) => {
    const res = await postAction('SAVE_BOOKING', booking);
    if (!res) return false;
    await fetchData(true);
    return true;
  };

  const decideTableBooking = async (id, decision, extra = {}) => {
    const res = await postAction('TABLE_BOOKING_DECIDE', { id, decision, ...extra });
    if (res) await fetchData(true);
    return res;
  };

  const deleteBooking = async (id) => {
    if (!(await postAction('DELETE_BOOKING', { id }))) return false;
    setBookings(list => list.filter(b => b._id !== id));
    fetchData(true);
    return true;
  };

  return { saveOccupancy, saveBooking, decideTableBooking, deleteBooking };
}
