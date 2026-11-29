import { NextResponse } from 'next/server';
import { logSystemError } from '@/lib/systemLog';
import { getTavernDb } from '@/lib/mongodb';
import { verifyOwner } from '@/lib/auth';
import { buildDbDump } from '@/lib/dbDump';
import { saveBackup, backupConfigured, downloadBackup } from '@/lib/backupStore';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// „Mentés most” (Rendszer oldal, csak a tulajdonos): a teljes adatbázis (jelszavak és titkos kulcsok nélkül) egy JSON-fájlba
// a zárt mentési tárhelyre (lib/backupStore.js).
export async function POST() {
  try {
    const session = await verifyOwner();
    if (!session) return NextResponse.json({ error: 'Csak a tulajdonos menthet.' }, { status: 403 });
    if (!backupConfigured()) return NextResponse.json({ error: 'A mentés tárhelye nincs beállítva (BACKUP_BLOB_READ_WRITE_TOKEN).' }, { status: 400 });
    const db = await getTavernDb();
    const name = `tavern-teljes-mentes-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
    let saved;
    try {
      saved = await saveBackup(db, name, await buildDbDump(db));
    } catch (err) {
      await logSystemError('mentés', err);
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'ADATBÁZIS MENTÉS', details: `Teljes mentés: ${saved.name}`, date: new Date() });
    return NextResponse.json({ success: true, ...saved });
  } catch (error) {
    console.error('admin-backup error:', error);
    await logSystemError('admin-backup', error);
    return NextResponse.json({ error: 'A mentés most nem sikerült.' }, { status: 500 });
  }
}

// Egy mentés letöltése (?letolt=<útvonal>, csak a tulajdonos): a zárt tárhelyről, a böngészőnek letöltésként
export async function GET(request) {
  const session = await verifyOwner();
  if (!session) return NextResponse.json({ error: 'Csak a tulajdonos töltheti le.' }, { status: 403 });
  const path = new URL(request.url).searchParams.get('letolt') || '';
  try {
    const file = await downloadBackup(path);
    if (!file?.stream) return NextResponse.json({ error: 'Nincs ilyen mentés.' }, { status: 404 });
    const name = path.split('/').pop().replace(/[^\w.-]/g, '_');
    return new Response(file.stream, { headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } });
  } catch (err) {
    await logSystemError('mentés letöltése', err);
    return NextResponse.json({ error: 'A mentés most nem tölthető le.' }, { status: 502 });
  }
}
