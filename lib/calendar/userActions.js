// Az admin / naptár hook (app/useCalendar.js) műveletei: felhasználók, jelszavak, jogok, újdonságok.
// Saját hook: a useCalendar a végén hívja (a ctx a hook állapota és közös függvényei, név szerint); a viselkedés a régi hookéval azonos.


export function useUserActions({ setLastSeenChangelog, setIsPasswordModalOpen, selectedUserForPassword, setSelectedUserForPassword, setIsOwnPasswordModalOpen, setIsCreateUserModalOpen, setCreatedCredentials, setIsCreatingUser, passwordForm, ownPasswordForm, createUserForm, messageApi, fetchData, postAction }) {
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

  const setAdminCategories = async (userId, categories, userFeatures, stores) => {
    if (!(await postAction('SET_ADMIN_CATEGORIES', { userId: String(userId), categories, ...(Array.isArray(userFeatures) && { features: userFeatures }), ...(stores !== undefined && { stores }) }))) return false;
    messageApi.success('Jogosultság mentve.');
    fetchData(true);
    return true;
  };

  // Újdonságok ablak bezárásakor: azonnal elrejtjük, és elmentjük, hogy ez a verzió már olvasott
  const markChangelogSeen = async (id) => {
    setLastSeenChangelog(id);
    await postAction('MARK_CHANGELOG_SEEN', { id });
  };

  return { toggleUserRole, initiatePasswordChange, submitPasswordChange, submitOwnPasswordChange, handleDeleteUser, closeCreateUserModal, submitCreateUser, setAdminCategories, markChangelogSeen };
}
