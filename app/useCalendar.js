"use client";
import { useState, useEffect, useRef } from "react";
import { rememberWelcomeName } from '@/lib/displayName';
import { resetLoginDice } from '@/lib/loaderGate';
import { message, Form, Modal } from "antd";
import { getGameColor } from "@/lib/gameConfig";
import { resolveAttendance } from "@/lib/attendance";
import { canManageEvent, canManageCategory, canManageStore as userCanManageStore, hasFeature as userHasFeature } from "@/lib/permissions";
import { sanitizeEventType, getEventType } from "@/lib/eventTypes";
import useLiveRefresh from "@/lib/useLiveRefresh";
import { findHostConflicts } from "@/lib/hostConflicts";
import { getOpeningHoursWarning } from "@/lib/storeHours";
import { budapestDateTime } from "@/lib/eventDates";
import { seriesMembers, seriesChanges } from "@/lib/series";

// eager: a nyilvános adat a munkamenet-ellenőrzéssel párhuzamosan töltődik (a nyilvános naptár így egy kéréssel
// hamarabb jelenik meg); ha kiderül, hogy szervező van belépve, az admin adat a háttérben váltja le
export const useCalendar = ({ eager = false } = {}) => {
  const [tournaments, setTournaments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState(null);
  const [sessionChecked, setSessionChecked] = useState(false); // lefutott-e már a munkamenet-ellenőrzés (eager módban kell)
  const [userName, setUserName] = useState("");
  const [userDisplayName, setUserDisplayName] = useState(""); // a teljes név, ha meg van adva (különben a felhasználónév)
  const [userEmail, setUserEmail] = useState("");
  const [userId, setUserId] = useState(null);
  const [allowedCategories, setAllowedCategories] = useState(null); // null = minden játék (lásd lib/permissions.js)
  const [allowedStores, setAllowedStores] = useState(null); // null = minden bolt
  const [features, setFeatures] = useState([]); // külön engedélyhez kötött modulok (előrendelés, liga)
  const [rgnData, setRgnData] = useState({ registrations: [], history: [] }); // Riftbound (külső oldalas) jelentkezők
  const [selectedRgnEventId, setSelectedRgnEventId] = useState(null);
  const [rgnSyncing, setRgnSyncing] = useState(false);
  // A szerver órája és a gép órája közti eltérés (ms): a "most" a szerver szerint, magyar időben számít
  const serverOffsetRef = useRef(0);
  const [lastSeenChangelog, setLastSeenChangelog] = useState(null); // az utoljára elolvasott újdonság (lib/changelog.js)
  const [usersList, setUsersList] = useState([]);
  const [staffList, setStaffList] = useState([]); // adminok és tulajdonosok: az esemény szervezőjének választhatók
  
  // A legutóbb választott helyszín. Szerveren null – ez nem okoz hidratálási eltérést, mert betöltés közben a helyszínt még semmi nem jeleníti meg.
  // Beágyazott (harmadik féltől származó) iframe-ben a böngésző letilthatja a localStorage-ot: ilyenkor kivételt dob
  const [selectedStore, setSelectedStore] = useState(() => {
    try { return typeof window !== 'undefined' ? localStorage.getItem('tavern_selected_store') : null; } catch { return null; }
  });
  
  const [logs, setLogs] = useState([]);
  const [blacklist, setBlacklist] = useState([]);
  const [isMaintenance, setIsMaintenance] = useState(false);
  // Napi telítettség (lib/occupancy.js): a beállítás és a kézi foglalások (adminnak), illetve a nyilvános összesítés
  const [occupancy, setOccupancy] = useState({ enabled: false, public: false, capacity: {} });
  const [bookings, setBookings] = useState([]);
  // Asztalfoglalás (lib/tableBookings.js): a kérések a jogosult adminnak, név nélküli időpontok a nyilvános naptárnak
  const [tableBookings, setTableBookings] = useState([]);
  // Szervezői üzenetek: { personalData (2. szint), send, replies, unread } (app/api/admin-data, lib/messages.js)
  const [messaging, setMessaging] = useState({ personalData: false, send: false, replies: false, unread: 0 });
  const [inbox, setInbox] = useState(null); // az új levelek száma (a „Beérkezett levelek” joggal): az admin felhívásához
  const [fetchedPublicTableBookings, setPublicTableBookings] = useState([]);
  const [publicOccupancy, setPublicOccupancy] = useState(null);
  const [isBlacklistModalOpen, setIsBlacklistModalOpen] = useState(false);

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [isUsersModalOpen, setIsUsersModalOpen] = useState(false);
  const [isExternalForm, setIsExternalForm] = useState(false);
  const [editingEventId, setEditingEventId] = useState(null);
  const [editingSeries, setEditingSeries] = useState(null); // { all, following } – ismétlődő esemény szerkesztésekor
  const [isCopyingEvent, setIsCopyingEvent] = useState(false); // az űrlap egy meglévő esemény másolatát tartalmazza
  const [isUploading, setIsUploading] = useState(false);
  
  const [isEventDetailsModalOpen, setIsEventDetailsModalOpen] = useState(false);
  const [selectedEventDetails, setSelectedEventDetails] = useState(null);
  
  const [selectedEventToJoin, setSelectedEventToJoin] = useState(null);
  const [isUnsubscribeModalOpen, setIsUnsubscribeModalOpen] = useState(false);
  
  const [isAttendeesModalOpen, setIsAttendeesModalOpen] = useState(false);
  const [selectedEventIdForAttendees, setSelectedEventIdForAttendees] = useState(null);
  const [registrations, setRegistrations] = useState([]);
  const [attendanceStats, setAttendanceStats] = useState({}); // e-mail => { attended, noShow }

  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [selectedUserForPassword, setSelectedUserForPassword] = useState(null);
  const [isOwnPasswordModalOpen, setIsOwnPasswordModalOpen] = useState(false);
  const [canRegister, setCanRegister] = useState(false);
  const [isCreateUserModalOpen, setIsCreateUserModalOpen] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState(null);
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [togglingGateId, setTogglingGateId] = useState(null);
  const [isUnsubscribing, setIsUnsubscribing] = useState(false);
  
  const [passwordForm] = Form.useForm();
  const [ownPasswordForm] = Form.useForm();
  const [eventForm] = Form.useForm();
  const seriesScope = Form.useWatch('seriesScope', eventForm); // a mentés hatóköre ismétlődő eseménynél
  const [unsubscribeForm] = Form.useForm();
  const [authForm] = Form.useForm();
  const [blacklistForm] = Form.useForm();
  const [createUserForm] = Form.useForm();
  const [messageApi, messageHolder] = message.useMessage();
  const [modalApi, modalHolder] = Modal.useModal();
  const contextHolder = <>{messageHolder}{modalHolder}</>;

  // Munkamenet betöltése: bejelentkezve az admin, egyébként a nyilvános adatok töltődnek be.
  // Promise-lánc (nem async/await), hogy indításkor az effektből hívva se tűnjön szinkron állapotállításnak.
  const checkSession = () => fetch('/api/auth/session')
    .then((res) => res.json())
    .then((data) => {
      setSessionChecked(true);
      if (data.user) {
        setUserName(data.user.username);
        setUserDisplayName(data.user.displayName || data.user.username);
        // csak szervezőnél / tulajdonosnál: a következő betöltéskor az üdvözlő képernyő rögtön a nevét mutatja
        if (data.user.role === 'admin' || data.user.role === 'owner') rememberWelcomeName(data.user.displayName || data.user.username);
        setUserId(data.user.id ? String(data.user.id) : null);
        setUserEmail(data.user.email);
        setUserRole(data.user.role);
        setAllowedCategories(Array.isArray(data.user.allowedCategories) ? data.user.allowedCategories : null);
        setAllowedStores(Array.isArray(data.user.allowedStores) ? data.user.allowedStores : null);
        setFeatures(Array.isArray(data.user.features) ? data.user.features : []);
        setLastSeenChangelog(data.user.lastSeenChangelog || null);
        fetchAdminData(eager);
      } else if (!eager) {
        fetchPublicData(false);
      }
    })
    .catch(() => { setSessionChecked(true); if (!eager) fetchPublicData(false); });

  const handleSelectStore = (storeId) => {
    setSelectedStore(storeId);
    try {
      if (storeId) localStorage.setItem('tavern_selected_store', storeId);
      else localStorage.removeItem('tavern_selected_store');
    } catch {}
  };

  const fetchPublicData = async (isBackground = false) => {
    if (!isBackground) setLoading(true);
    try {
      // A Vercel CDN 15 mp-ig tárolja a választ (lib/publicCache.js); a saját írás utáni percben (tavern_friss süti,
      // proxy.js) egyedi címmel a friss adatot kéri
      const fresh = typeof document !== 'undefined' && /(?:^|;\s*)tavern_friss=/.test(document.cookie);
      const response = await fetch(fresh ? `/api/public-data?friss=${Date.now()}` : '/api/public-data');
      const data = await response.json();
      if (data.tournaments) {
        const coloredTournaments = data.tournaments.map(t => ({
          ...t,
          color: getGameColor(t)
        }));
        setTournaments(coloredTournaments);
      }
      if (typeof data.isMaintenance !== 'undefined') setIsMaintenance(data.isMaintenance);
      if ('occupancy' in data) setPublicOccupancy(data.occupancy || null);
      if (Array.isArray(data.tableBookings)) setPublicTableBookings(data.tableBookings);
      if (typeof data.serverTime === 'number') serverOffsetRef.current = data.serverTime - Date.now();
      if (data.error && !isBackground) messageApi.error('Nem sikerült betölteni az eseményeket.');
    } catch {
      if (!isBackground) messageApi.error('Hálózati hiba az események betöltésekor.');
    }
    if (!isBackground) setLoading(false);
  };

  // A még folyamatban lévő (vagy a lekérés indulása után befejezett) helyi jelölések rátétele a szerver adatára
  const pendingMarks = useRef(new Map()); // "<jelentkezés>:<mező>" => { id, field, value, doneAt }
  const withPendingMarks = (list, startedAt) => {
    if (!pendingMarks.current.size) return list;
    const marks = [];
    for (const [key, m] of pendingMarks.current) {
      if (m.doneAt && startedAt > m.doneAt) pendingMarks.current.delete(key); // ez a válasz már tartalmazza
      else marks.push(m);
    }
    if (!marks.length) return list;
    return list.map(r => {
      const mine = marks.filter(m => m.id === String(r._id || r.id));
      return mine.length ? mine.reduce((acc, m) => ({ ...acc, [m.field]: m.value ?? undefined }), r) : r;
    });
  };

  const fetchAdminData = async (isBackground = false) => {
    if (!isBackground) setLoading(true);
    const startedAt = Date.now(); // a helyben jelölt, még be nem érkezett változások ennél régebbi válaszban nincsenek benne
    try {
      const response = await fetch(`/api/admin-data?t=${Date.now()}`);
      if (response.status === 401) {
         setUserRole(null);
         fetchPublicData(isBackground);
         return;
      }
      const data = await response.json();
      if (data.tournaments) {
        const coloredTournaments = data.tournaments.map(t => ({
          ...t,
          color: getGameColor(t)
        }));
        setTournaments(coloredTournaments);
      }
      if (data.registrations) setRegistrations(withPendingMarks(data.registrations, startedAt));
      if (data.rgn) setRgnData(data.rgn);
      if (data.attendanceStats) setAttendanceStats(data.attendanceStats);
      if (data.users) setUsersList(data.users);
      if (data.staff) setStaffList(data.staff);
      if (data.logs) setLogs(data.logs);
      if (data.blacklist) setBlacklist(data.blacklist);
      if (typeof data.isMaintenance !== 'undefined') setIsMaintenance(data.isMaintenance);
      if (data.occupancy) setOccupancy(data.occupancy);
      if (Array.isArray(data.bookings)) setBookings(data.bookings);
      if (Array.isArray(data.tableBookings)) setTableBookings(data.tableBookings);
      if (data.messaging) setMessaging(data.messaging);
      if ('inbox' in data) setInbox(data.inbox);
      if (typeof data.serverTime === 'number') serverOffsetRef.current = data.serverTime - Date.now();
      if (data.error && !isBackground) messageApi.error(data.error);
    } catch {
      if (!isBackground) messageApi.error('Hálózati hiba az admin adatok betöltésekor.');
      fetchPublicData(isBackground);
    }
    if (!isBackground) setLoading(false);
  };

  // Indításkor: munkamenet és adatok betöltése (a függvények után, hogy deklarálva legyenek)
  useEffect(() => {
    if (eager) fetchPublicData(false);
    checkSession();
    fetch('/api/auth')
      .then((res) => res.json())
      .then((data) => setCanRegister(!!data.canRegister))
      .catch(() => setCanRegister(false));
  }, []);

  const fetchData = (isBackground = false) => {
    if (userRole === 'admin' || userRole === 'owner') {
      return fetchAdminData(isBackground);
    }
    return fetchPublicData(isBackground);
  };

  // Élő frissítés: az új jelentkezések, események oldalfrissítés nélkül megjelennek.
  // Szervezőknek sűrűbben (jelentkezők, check-in), a látogatóknak ritkábban, hogy a szervert ne terhelje.
  const isStaffUser = userRole === 'admin' || userRole === 'owner';
  useLiveRefresh(() => fetchData(true), isStaffUser ? 10000 : 30000, !loading);

  // everywhere: a többi eszközön (telefon, másik gép) is kijelentkeztet
  const handleLogout = async (everywhere = false) => {
    await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ everywhere: everywhere === true }) });
    rememberWelcomeName(""); resetLoginDice(); setUserRole(null); setUserName(""); setUserDisplayName(""); setUserEmail(""); setUserId(null); setAllowedCategories(null); setAllowedStores(null); setFeatures([]);
    fetchPublicData(false);
  };

  const handleAuthSubmit = async (values) => {
    const action = isRegistering ? 'register' : 'login';
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...values }) });
      const data = await response.json();
      if (data.error) messageApi.error(data.error);
      else if (action === 'login' && data.mustChangePassword) {
        messageApi.info('Első belépés: az ideiglenes jelszó lecseréléséhez használd az /admin oldalt.');
      } else if (action === 'login') {
        messageApi.success(`Üdvözlünk, ${data.user.username}!`);
        setIsAuthModalOpen(false); authForm.resetFields();
        checkSession(); // a játék-jogosultságokat is betölti
      } else {
        messageApi.success('Sikeres regisztráció! Most jelentkezz be.');
        setIsRegistering(false);
        authForm.resetFields();
      }
    } catch { messageApi.error("Szerver hiba történt."); }
  };

  // Admin művelet küldése; hiba esetén üzenetet mutat és null-t ad vissza, így sikert csak valódi siker után jelzünk
  const postAction = async (actionType, payload) => {
    try {
      const response = await fetch('/api/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType, payload }) });
      let result = null;
      try { result = await response.json(); } catch { result = null; }
      if (!response.ok || !result || result.error) {
        messageApi.error((result && result.error) || 'A művelet nem sikerült.');
        return null;
      }
      return result;
    } catch {
      messageApi.error('Hálózati hiba történt.');
      return null;
    }
  };

  const toggleMaintenance = async (newState) => {
    if (!(await postAction('TOGGLE_MAINTENANCE', { isMaintenance: newState }))) return;
    setIsMaintenance(newState); messageApi.success(newState ? "Karbantartás BEKAPCSOLVA." : "Karbantartás KIKAPCSOLVA."); fetchData(true);
  };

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

  const toggleUserRole = async (targetUser) => {
    const makeAdmin = targetUser.role !== 'admin';
    const targetId = String(targetUser._id || targetUser.id);
    if (!(await postAction('TOGGLE_ROLE', { targetUserId: targetId, makeAdmin }))) return;
    fetchData(true);
  };

  const initiatePasswordChange = (user) => { setSelectedUserForPassword(user); passwordForm.resetFields(); setIsPasswordModalOpen(true); };
  
  const submitPasswordChange = async (values) => {
    const uId = String(selectedUserForPassword._id || selectedUserForPassword.id);
    try {
      const response = await fetch('/api/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType: 'CHANGE_USER_PASSWORD', payload: { userId: uId, newPassword: values.newPassword } }) });
      const result = await response.json();
      if (result.error) { messageApi.error(result.error); return; }
      messageApi.success("Jelszó sikeresen felülírva!"); setIsPasswordModalOpen(false);
    } catch { messageApi.error("Hálózati hiba történt."); }
  };

  const submitOwnPasswordChange = async (values) => {
    try {
      const response = await fetch('/api/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actionType: 'CHANGE_OWN_PASSWORD',
          payload: { currentPassword: values.currentPassword, newPassword: values.newPassword },
        }),
      });
      const result = await response.json();
      if (result.error) { messageApi.error(result.error); return; }
      messageApi.success("Saját jelszavad sikeresen megváltozott!");
      setIsOwnPasswordModalOpen(false);
      ownPasswordForm.resetFields();
    } catch { messageApi.error("Hálózati hiba történt."); }
  };

  const handleDeleteUser = async (userId) => {
    if (!(await postAction('DELETE_USER', { userId: String(userId) }))) return;
    messageApi.success("Felhasználó törölve."); fetchData(true);
  };

  const handleImageUpload = async (info, targetForm) => {
    const file = info.file.originFileObj || info.file; if (!file) return;
    setIsUploading(true);
    try {
      // A böngésző tömöríti (a telefonos fotó is 4 MB alá kerül, a HEIC JPEG lesz), mint a weboldal képfeltöltéseinél
      let image = file;
      try { const { compressImage } = await import('@/weblap/lib/compressImage'); image = await compressImage(file); } catch (err) { messageApi.error(err.message); setIsUploading(false); return; }
      const formData = new FormData(); formData.append('image', image);
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (data.success) { targetForm.setFieldsValue({ imageUrl: data.url }); messageApi.success('Kép feltöltve!'); } 
      else { messageApi.error(`Hiba: ${data.error}`); }
    } catch { messageApi.error('Hálózati hiba a feltöltésnél.'); }
    setIsUploading(false);
  };

  // A jelenlegi időpont a szerver órája szerint, magyar helyi időben ("YYYY-MM-DDTHH:mm"), a gép órájától függetlenül
  const serverNow = () => budapestDateTime(Date.now() + serverOffsetRef.current);

  const saveEvent = async (values) => {
    const formValues = values || eventForm.getFieldsValue();
    // Az űrlapon nem szereplő mezők (kép, egyedi szín) szerkesztéskor a meglévő eseményből maradnak meg
    const existing = editingEventId ? tournaments.find(t => String(t._id || t.id) === String(editingEventId)) : null;
    try {
      const eventColor = getGameColor({
        category: formValues.category,
        name: formValues.name,
        game: formValues.game,
        color: formValues.category === 'Egyéb' ? (formValues.color ?? existing?.color) : undefined,
      });

      const { isOpenAttendance, max_players: resolvedMaxPlayers } = resolveAttendance(formValues.max_players, formValues.isOpenAttendance);
      const payload = { 
        ...formValues, 
        max_players: resolvedMaxPlayers, 
        external_url: isOpenAttendance ? "" : (formValues.external_url || ""), 
        imageUrl: formValues.imageUrl || existing?.imageUrl || "",
        isExternalEvent: isOpenAttendance ? false : !!formValues.external_url,
        isOpenAttendance,
        isFeatured: !!formValues.isFeatured,
        decklistEnabled: !!formValues.decklistEnabled,
        eventType: sanitizeEventType(formValues.eventType),
        hosts: Array.isArray(formValues.hosts) ? formValues.hosts : [],
        color: eventColor 
      };
      
      // Mentés előtti figyelmeztetések (a mentést nem tiltják, csak rákérdezünk):
      // - nyitvatartás: nyitás előtt / nyitás után 30 percen belül / zárás után / zárva tartó napon kezdődik.
      //   Szerkesztéskor csak akkor, ha az időpont vagy a helyszín változott, hogy a régi eseményeknél ne zavarjon.
      // - szervezői ütközés: ugyanaz a szervező egy időben másik eseményt is tart
      const timeChanged = !existing || existing.date !== payload.date || (existing.store || 'debrecen') !== (payload.store || 'debrecen');
      const hoursWarning = timeChanged ? getOpeningHoursWarning(payload.store, payload.date) : null;
      // Elmúlt időpont: a szerver ideje dönt (a gép rosszul beállított órája vagy időzónája nem számít)
      const pastWarning = timeChanged && payload.date && payload.date < serverNow() ? 'Ez az időpont már elmúlt.' : null;
      const conflicts = findHostConflicts(tournaments, { id: editingEventId, date: payload.date, hosts: payload.hosts });
      const warningCount = [hoursWarning, pastWarning, conflicts.length > 0].filter(Boolean).length;
      if (warningCount > 0) {
        const confirmed = await modalApi.confirm({
          title: warningCount > 1 ? 'Figyelmeztetések' : pastWarning ? 'Elmúlt időpont' : hoursWarning ? 'Nyitvatartáson kívüli időpont' : 'Szervezői ütközés',
          content: (
            <div>
              {pastWarning && <p>{pastWarning}</p>}
              {hoursWarning && <p>{hoursWarning}</p>}
              {conflicts.length > 0 && (
                <>
                  <p>Szervezői ütközés, ebben az időpontban már másik eseményt is tart:</p>
                  <ul style={{ paddingLeft: 18 }}>
                    {conflicts.map(({ hostId, event }) => (
                      <li key={`${hostId}-${event._id || event.id}`}><b>{(staffList.find(u => u.id === hostId)?.name || staffList.find(u => u.id === hostId)?.username) || 'Ismeretlen'}</b>: {event.name} ({formatEventDate(event.date)})</li>
                    ))}
                  </ul>
                </>
              )}
              <p>Mégis mented?</p>
            </div>
          ),
          okText: 'Mentés így is',
          cancelText: 'Vissza',
          okButtonProps: { style: { color: '#000', fontWeight: 'bold' } },
        });
        if (!confirmed) return;
      }

      // Ismétlődő esemény: a kiválasztott hatókörben a többi alkalomra is átvisszük, ami változott
      // (előbb ezeket, mert a sorozatot a még változatlan adatok alapján ismeri fel a szerver)
      const { seriesScope, ...eventPayload } = payload;
      let seriesUpdated = 0;
      if (existing && seriesScope && seriesScope !== 'one') {
        const { changes, time } = seriesChanges(existing, eventPayload);
        if (Object.keys(changes).length || time) {
          const res = await fetch('/api/actions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ actionType: 'EDIT_TOURNAMENT_SERIES', payload: { id: editingEventId, scope: seriesScope, changes, time } }),
          });
          const r = await res.json().catch(() => ({}));
          if (!res.ok || r.error) { messageApi.error(r.error || 'A sorozat többi alkalmát nem sikerült módosítani.'); return; }
          seriesUpdated = r.updated || 0;
          if (r.skipped) messageApi.warning(`${r.skipped} alkalom kimaradt, mert ahhoz nincs jogosultságod.`);
        }
      }

      const actionType = editingEventId ? 'EDIT_TOURNAMENT' : 'ADD_TOURNAMENT';
      const actionPayload = editingEventId ? { id: editingEventId, ...eventPayload } : eventPayload;
      const response = await fetch('/api/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actionType, payload: actionPayload }),
      });
      const result = await response.json();
      if (result.error || !response.ok) {
        messageApi.error(result.error || 'Mentés sikertelen.');
        return;
      }
      messageApi.success(editingEventId ? (seriesUpdated ? `Frissítve: ez és további ${seriesUpdated} alkalom.` : 'Frissítve!') : 'Létrehozva!');
      
      setIsEventModalOpen(false); eventForm.resetFields(); setEditingEventId(null); setIsExternalForm(false); 
      fetchData(true); 
    } catch {
      messageApi.error('Nem sikerült menteni az eseményt.');
    }
  };

  // Az űrlap mezői egy meglévő eseményből (szerkesztéshez és másoláshoz)
  const eventFormValues = (evt) => ({
    name: evt.name, store: evt.store || 'debrecen', category: evt.category, date: evt.date,
    max_players: evt.isOpenAttendance ? undefined : (evt.max_players || 8), external_url: evt.external_url || '', description: evt.description || '',
    isFeatured: !!evt.isFeatured, isOpenAttendance: !!evt.isOpenAttendance, eventType: getEventType(evt), decklistEnabled: !!evt.decklistEnabled,
    reservedSeats: evt.reservedSeats || undefined,
    hosts: (evt.hosts || []).map(String).filter(id => eligibleHosts(evt.category, evt.store).some(u => u.id === id)),
  });

  const openEditEvent = (evt) => {
    eventForm.resetFields();
    eventForm.setFieldsValue({ ...eventFormValues(evt), seriesScope: 'one' });
    setEditingSeries(findSeries(evt));
    setEditingEventId(String(evt._id || evt.id)); setIsCopyingEvent(false); setIsExternalForm(!!evt.external_url); setIsEventModalOpen(true);
  };

  // Másolás: ugyanazokkal az adatokkal új esemény, csak az időpontot kell megadni
  // Új eseménynél előre kitölthető bolt: a kért bolt, ha kezelheti; ha csak egy boltot kezel, akkor az
  const defaultStoreFor = (store) => {
    const current = { role: userRole, allowedCategories, allowedStores, features };
    if (store && userCanManageStore(current, store)) return store;
    return Array.isArray(allowedStores) && allowedStores.length === 1 && userRole !== 'owner' ? allowedStores[0] : undefined;
  };

  const openCopyEvent = (evt) => {
    eventForm.resetFields();
    eventForm.setFieldsValue({ ...eventFormValues(evt), store: defaultStoreFor(evt.store || 'debrecen'), date: undefined });
    setEditingEventId(null); setIsCopyingEvent(true); setIsExternalForm(!!evt.external_url); setIsEventModalOpen(true);
  };

  const handleDeleteTournament = async (tournamentId) => { 
     if (!(await postAction('DELETE_TOURNAMENT', { tournamentId: String(tournamentId), id: String(tournamentId) }))) return;
     messageApi.success("Esemény törölve."); 
     fetchData(true); 
   };

  // A szerkesztett esemény sorozatának jövőbeli alkalmai (legalább kettő kell, hogy sorozatnak számítson);
  // a szerkesztés megnyitásakor számoljuk ki
  const findSeries = (evt) => {
    const today = serverNow().slice(0, 10);
    const all = seriesMembers(tournaments, evt, 'all', today);
    return all.length < 2 ? null : { all, following: seriesMembers(tournaments, evt, 'following', today) };
  };

  const handleDeleteSeries = async (scope) => {
    const res = await postAction('DELETE_TOURNAMENT_SERIES', { id: editingEventId, scope });
    if (!res) return;
    messageApi.success(`${res.deleted} alkalom törölve.${res.skipped ? ` ${res.skipped} kimaradt (nincs jogosultság).` : ''}`);
    setIsEventModalOpen(false); eventForm.resetFields(); setEditingEventId(null); setEditingSeries(null);
    fetchData(true);
  };

  const initiateJoin = (tournament) => {
    setIsEventDetailsModalOpen(false);
    if (tournament.isOpenAttendance) return; // kötetlen létszámú eseményre nincs jelentkezés
    if (tournament.external_url) { window.open(tournament.external_url, '_blank', 'noopener,noreferrer'); return; }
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

  const closeCreateUserModal = () => {
    setIsCreateUserModalOpen(false);
    setCreatedCredentials(null);
    createUserForm.resetFields();
  };

  const submitCreateUser = async (values) => {
    setIsCreatingUser(true);
    try {
      const response = await fetch('/api/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actionType: 'CREATE_USER', payload: { username: values.username, email: values.email, role: values.role } }),
      });
      const result = await response.json();
      if (result.error || !response.ok) { messageApi.error(result.error || 'A felhasználó létrehozása sikertelen.'); }
      else {
        setCreatedCredentials({ username: result.username, email: result.email, tempPassword: result.tempPassword, expiresAt: result.expiresAt });
        messageApi.success('Felhasználó létrehozva!');
        fetchData(true);
      }
    } catch { messageApi.error('Hálózati hiba történt.'); }
    setIsCreatingUser(false);
  };

  // Játék-jogosultság a felületen (a szerver is ellenőrzi): a tulajdonos mindent, a korlátozott szervező csak a saját játékait kezelheti
  // Bejelentkezett admin az admin adatokat tölti: a nyilvános naptárba a saját listájából kerül a foglalás
  const publicTableBookings = isStaffUser ? bookings.filter(b => b.tableBookingId) : fetchedPublicTableBookings;
  const currentUser = { role: userRole, allowedCategories, allowedStores, features };
  const canManageStore = (store) => userCanManageStore(currentUser, store);
  const hasFeature = (feature) => userHasFeature(currentUser, feature);
  const canManage = (evt) => canManageEvent(currentUser, evt);
  const canManageGame = (category) => canManageCategory(currentUser, category);
  // Az esemény szervezőjének választható adminok: akik az adott játékot kezelhetik
  // Azok a szervezők, akik az adott játékú (és boltú) eseményt kezelhetik
  const eligibleHosts = (category, store) => staffList.filter(u => canManageEvent(u, { category, store }));
  // Az eseményt tartó szervezők neve (a közben törölt fiókok kimaradnak)
  const hostNames = (evt) => (Array.isArray(evt?.hosts) ? evt.hosts : []).map(id => (staffList.find(u => u.id === String(id))?.name || staffList.find(u => u.id === String(id))?.username)).filter(Boolean);

  // Újdonságok ablak bezárásakor: azonnal elrejtjük, és elmentjük, hogy ez a verzió már olvasott
  const markChangelogSeen = async (id) => {
    setLastSeenChangelog(id);
    await postAction('MARK_CHANGELOG_SEEN', { id });
  };

  const setAdminCategories = async (userId, categories, userFeatures, stores) => {
    if (!(await postAction('SET_ADMIN_CATEGORIES', { userId: String(userId), categories, ...(Array.isArray(userFeatures) && { features: userFeatures }), ...(stores !== undefined && { stores }) }))) return false;
    messageApi.success('Jogosultság mentve.');
    fetchData(true);
    return true;
  };

  const formatEventDate = (dateString) => {
    if (!dateString) return "Hamarosan"; 
    const d = new Date(dateString); if (isNaN(d.getTime())) return dateString; 
    return (d.toLocaleDateString('hu-HU', { month: 'short', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' })).replace(/^\w/, c => c.toUpperCase());
  };

  return {
    tournaments, setTournaments, loading, userRole, userName, userDisplayName, userEmail, userId, usersList, staffList, openEditEvent, openCopyEvent,
    allowedCategories, allowedStores, canManageStore, defaultStoreFor, serverNow, rgnData, selectedRgnEventId, setSelectedRgnEventId, rgnSyncing, syncRgn, features, hasFeature, canManage, canManageGame, eligibleHosts, hostNames, setAdminCategories, lastSeenChangelog, markChangelogSeen, sessionChecked,
    selectedStore, handleSelectStore, 
    isMaintenance, toggleMaintenance, occupancy, bookings, publicOccupancy, saveOccupancy, saveBooking, deleteBooking, tableBookings, decideTableBooking, publicTableBookings, messaging, setMessaging, inbox, logs, blacklist, isBlacklistModalOpen, setIsBlacklistModalOpen, handleBanEmail, handleUnbanEmail, blacklistForm, handleExportDB, handleCleanupOldEvents,
    isAuthModalOpen, setIsAuthModalOpen, isRegistering, setIsRegistering, authForm, handleAuthSubmit, handleLogout, toggleUserRole,
    isPasswordModalOpen, setIsPasswordModalOpen, selectedUserForPassword, passwordForm, initiatePasswordChange, submitPasswordChange,
    isOwnPasswordModalOpen, setIsOwnPasswordModalOpen, ownPasswordForm, submitOwnPasswordChange, handleDeleteUser,
    isEventModalOpen, setIsEventModalOpen, isUsersModalOpen, setIsUsersModalOpen, isExternalForm, setIsExternalForm, editingEventId, setEditingEventId, isCopyingEvent, setIsCopyingEvent, eventForm, saveEvent, handleDeleteTournament, editingSeries, handleDeleteSeries, seriesScope,
    isUploading, handleImageUpload, isEventDetailsModalOpen, setIsEventDetailsModalOpen, selectedEventDetails, setSelectedEventDetails,
    selectedEventToJoin, initiateJoin,
    isUnsubscribeModalOpen, setIsUnsubscribeModalOpen, unsubscribeForm, initiateUnsubscribe, submitUnsubscribe, isUnsubscribing,
    isAttendeesModalOpen, setIsAttendeesModalOpen, selectedEventIdForAttendees, setSelectedEventIdForAttendees, registrations, handleRemoveRegistration, attendanceStats, setAttendance, setDecklist, adminAddRegistration,
    messageApi, contextHolder, formatEventDate, fetchData, canRegister, handleToggleGate, togglingGateId,
    isCreateUserModalOpen, setIsCreateUserModalOpen, createUserForm, createdCredentials, isCreatingUser, submitCreateUser, closeCreateUserModal
  };
};