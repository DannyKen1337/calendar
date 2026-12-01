// Admin műveletek – Felhasználók (régi tulajdonosi műveletek): újdonságok, jogok, fiók, szerep, jelszó.
// (app/api/actions/route.js hívja; a ctx a route közös adatai. Ha nem ismeri a műveletet: null.)
import { NextResponse } from 'next/server';
import { checkEmailDomain } from '@/lib/emailDomain';
import { ObjectId } from 'mongodb';
import bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import { verifyOwner, attachSession, bumpSessionVersion } from '@/lib/auth';
import { isValidEmail } from '@/lib/rateLimit';
import { passwordProblem } from '@/lib/passwordPolicy';
import { sanitizeCategories, sanitizeStores, sanitizeFeatures, FEATURES, STORE_NAMES } from '@/lib/permissions';
import { isValidChangelogId } from '@/lib/changelog';
import { grantLevel1 } from '@/lib/userAccess';
import { TEMP_PASSWORD_TTL_MS, addLog } from '../common';

export async function handle({ actionType, payload, session, db, getQuery }) {
  // --- ÚJDONSÁGOK ABLAK: a bejelentkezett admin megjelöli, hogy elolvasta (felhasználónként, minden eszközön érvényes) ---
  if (actionType === 'MARK_CHANGELOG_SEEN') {
    if (!isValidChangelogId(payload.id)) return NextResponse.json({ error: 'Ismeretlen verzió.' }, { status: 400 });
    await db.collection('users').updateOne({ _id: new ObjectId(String(session.id)) }, { $set: { lastSeenChangelog: payload.id } });
    return NextResponse.json({ success: true });
  }
  // --- SZERVEZŐK JÁTÉK-JOGOSULTSÁGA (OWNER ONLY) ---
  if (actionType === 'SET_ADMIN_CATEGORIES') {
    const ownerSession = await verifyOwner();
    if (!ownerSession) return NextResponse.json({ error: 'Csak a tulajdonos állíthat jogosultságot!' }, { status: 403 });
    const target = await db.collection('users').findOne(getQuery(payload.userId));
    if (!target) return NextResponse.json({ error: 'Felhasználó nem található.' }, { status: 404 });
    if (target.role === 'owner') return NextResponse.json({ error: 'Tulajdonosi fiók nem korlátozható.' }, { status: 403 });

    const categories = sanitizeCategories(payload.categories); // null = minden játék
    await db.collection('users').updateOne({ _id: target._id }, categories === null ? { $unset: { allowedCategories: '' } } : { $set: { allowedCategories: categories } });
    let featureText = '';
    // Kezelhető boltok (null = minden bolt)
    if (Object.hasOwn(payload, 'stores')) {
      const stores = sanitizeStores(payload.stores);
      await db.collection('users').updateOne({ _id: target._id }, stores === null ? { $unset: { allowedStores: '' } } : { $set: { allowedStores: stores } });
      featureText += `; boltok: ${stores === null ? 'minden bolt' : (stores.map(s => STORE_NAMES[s]).join(', ') || 'egyik sem')}`;
    }
    // Külön engedélyhez kötött modulok (előrendelés, liga)
    if (Array.isArray(payload.features)) {
      const features = sanitizeFeatures(payload.features);
      await db.collection('users').updateOne({ _id: target._id }, { $set: { features } });
      featureText += `; modulok: ${features.map(f => FEATURES[f]).join(', ') || 'nincs'}`;
    }
    await addLog(db, session.username, 'JOGOSULTSÁG', `${target.username} kezelhető játékai: ${categories === null ? 'minden játék' : (categories.join(', ') || 'egyik sem')}${featureText}`);
    return NextResponse.json({ success: true });
  }
  // --- ÚJ FELHASZNÁLÓ LÉTREHOZÁSA ideiglenes, egyszer használatos jelszóval (OWNER ONLY) ---
  if (actionType === 'CREATE_USER') {
    const ownerSession = await verifyOwner();
    if (!ownerSession) return NextResponse.json({ error: 'Csak Tulajdonos hozhat létre felhasználót!' }, { status: 403 });

    const newUsername = typeof payload?.username === 'string' ? payload.username.trim() : '';
    const newEmail = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const newRole = payload?.role === 'customer' ? 'customer' : 'admin';

    if (!/^[\p{L}\p{N}._-]{3,32}$/u.test(newUsername)) {
      return NextResponse.json({ error: 'A felhasználónév 3-32 karakter lehet, és csak betűt, számot, pontot, aláhúzást vagy kötőjelet tartalmazhat.' }, { status: 400 });
    }
    if (!isValidEmail(newEmail)) {
      return NextResponse.json({ error: 'Érvényes e-mail címet adj meg.' }, { status: 400 });
    }
    { const mail = await checkEmailDomain(newEmail); if (!mail.ok) return NextResponse.json({ error: mail.error, field: 'email', ...(mail.suggestion && { suggestion: mail.suggestion }) }, { status: 400 }); }

    const usersColl = db.collection('users');
    const dupEmail = await usersColl.findOne({ email: newEmail });
    const dupName = await usersColl.findOne({ username: newUsername }, { collation: { locale: 'en', strength: 2 } });
    if (dupEmail || dupName) {
      return NextResponse.json({ error: 'Ez az e-mail vagy felhasználónév már foglalt!' }, { status: 400 });
    }

    const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    let tempPassword = '';
    for (let i = 0; i < 12; i++) tempPassword += ALPHABET[randomInt(ALPHABET.length)];

    const expiresAt = new Date(Date.now() + TEMP_PASSWORD_TTL_MS);
    await usersColl.insertOne({
      username: newUsername,
      email: newEmail,
      password: await bcrypt.hash(tempPassword, 10),
      role: newRole,
      // minden új szervező megkapja a személyes adatok 1. szintjét (név + üzenet)
      ...(newRole === 'admin' && { features: ['personalBasic'] }),
      mustChangePassword: true,
      tempPasswordExpires: expiresAt,
      createdAt: new Date(),
      createdBy: ownerSession.username,
    });
    await addLog(db, session.username, 'ÚJ FELHASZNÁLÓ', `Létrehozta: ${newUsername} (${newRole === 'admin' ? 'Admin' : 'Játékos'}), ideiglenes jelszóval.`);
    return NextResponse.json({ success: true, username: newUsername, email: newEmail, tempPassword, expiresAt });
  }
  // --- FELHASZNÁLÓK (OWNER ONLY) ---
  if (actionType === 'TOGGLE_ROLE' || actionType === 'DELETE_USER') {
    const ownerSession = await verifyOwner();
    if (!ownerSession) return NextResponse.json({ error: 'Csak Tulajdonos módosíthatja a fiókokat!' }, { status: 403 });

    // Tulajdonosi fiókot (a sajátot sem) nem lehet innen visszafokozni vagy törölni, különben elveszhet az egyetlen tulajdonos
    const target = await db.collection('users').findOne(getQuery(actionType === 'TOGGLE_ROLE' ? payload.targetUserId : payload.userId));
    if (!target) return NextResponse.json({ error: 'Felhasználó nem található.' }, { status: 404 });
    if (target.role === 'owner') return NextResponse.json({ error: 'Tulajdonosi fiók nem módosítható.' }, { status: 403 });

    if (actionType === 'TOGGLE_ROLE') {
      await db.collection('users').updateOne(getQuery(payload.targetUserId), { $set: { role: payload.makeAdmin ? 'admin' : 'customer' } });
      if (payload.makeAdmin) await grantLevel1(db, target._id);
      await addLog(db, session.username, 'JOGOSULTSÁG', `Jogosultságot módosított egy felhasználónál.`);
    } else {
      await db.collection('users').deleteOne(getQuery(payload.userId));
      await addLog(db, session.username, 'FIÓK TÖRLÉS', `Törölt egy fiókot.`);
    }
    return NextResponse.json({ success: true });
  }
  if (actionType === 'CHANGE_USER_PASSWORD') {
    const ownerSession = await verifyOwner();
    if (!ownerSession) return NextResponse.json({ error: 'Csak Tulajdonos cserélhet jelszót!' }, { status: 403 });
    const target = await db.collection('users').findOne(getQuery(payload.userId));
    if (!target) return NextResponse.json({ error: 'Felhasználó nem található.' }, { status: 404 });
    if (target.role === 'owner') return NextResponse.json({ error: 'Tulajdonosi fiók jelszava itt nem módosítható.' }, { status: 403 });
    const weakNew = passwordProblem(payload.newPassword, { username: target.username, email: target.email });
    if (weakNew) return NextResponse.json({ error: weakNew }, { status: 400 });

    const hashedPassword = await bcrypt.hash(payload.newPassword, 10);
    await db.collection('users').updateOne(getQuery(payload.userId), { $set: { password: hashedPassword }, $unset: { mustChangePassword: '', tempPasswordExpires: '' }, ...bumpSessionVersion }); // a régi belépései érvénytelenek
    await addLog(db, session.username, 'JELSZÓ CSERE', `Kicserélte egy fiók jelszavát.`);
    return NextResponse.json({ success: true });
  }
  if (actionType === 'CHANGE_OWN_PASSWORD') {
    const ownerSession = await verifyOwner();
    if (!ownerSession) {
      return NextResponse.json({ error: 'Csak Admin2 módosíthatja a saját jelszavát.' }, { status: 403 });
    }

    const { currentPassword, newPassword } = payload;
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
      return NextResponse.json({ error: 'A jelenlegi és az új jelszó megadása kötelező.' }, { status: 400 });
    }
    const user = await db.collection('users').findOne(getQuery(ownerSession.id));
    if (!user) return NextResponse.json({ error: 'Felhasználó nem található.' }, { status: 404 });
    const weakOwn = passwordProblem(newPassword, { username: user.username, email: user.email });
    if (weakOwn) return NextResponse.json({ error: weakOwn }, { status: 400 });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return NextResponse.json({ error: 'A jelenlegi jelszó hibás.' }, { status: 400 });

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    // A többi eszközön kilépteti, ezen az eszközön új sütit ad (bent marad)
    const updated = await db.collection('users').findOneAndUpdate({ _id: user._id }, { $set: { password: hashedPassword }, ...bumpSessionVersion }, { returnDocument: 'after' });
    await addLog(db, session.username, 'SAJÁT JELSZÓ CSERE', 'Megváltoztatta a saját jelszavát.');
    return attachSession(NextResponse.json({ success: true }), updated);
  }
  return null;
}
