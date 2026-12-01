import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { consumeRateLimit } from '@/lib/rateLimit';
import { logSystemError } from '@/lib/systemLog';
import { toObjectId } from '@/lib/preorderData';
import { validToken, cancelBlockReason } from '@/lib/preorderCancel';
import { refreshPublic, TAG } from '@/lib/publicCache';

export const dynamic = 'force-dynamic';

// Az előrendelés lemondása a levélben kapott linkkel (lib/preorderCancel.js). A sor törlődik, a darab felszabadul.
export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const token = body?.token;
    if (!validToken(token)) return NextResponse.json({ error: 'Érvénytelen link.' }, { status: 400 });
    const db = await getTavernDb();
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    if (!(await consumeRateLimit(db, `preorder-cancel-ip:${ip}`, 30, 60 * 60 * 1000))) return NextResponse.json({ error: 'Túl sok próbálkozás. Próbáld újra később.' }, { status: 429 });
    const row = await db.collection('preorders').findOne({ cancelToken: token });
    if (!row) return NextResponse.json({ error: 'Ez a link már nem érvényes (lehet, hogy már lemondtad).' }, { status: 404 });
    const blocked = cancelBlockReason(row);
    if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
    const oid = toObjectId(row.productId);
    const product = oid ? await db.collection('preorder_products').findOne({ _id: oid }, { projection: { name: 1, category: 1 } }) : null;
    const del = await db.collection('preorders').deleteOne({ _id: row._id, handedOverAt: { $exists: false }, paidAt: { $exists: false } });
    if (del.deletedCount !== 1) return NextResponse.json({ error: 'Ez a link már nem érvényes (lehet, hogy már lemondtad).' }, { status: 404 });
    await db.collection('audit_logs').insertOne({ adminName: 'Vásárló', action: 'ELŐRENDELÉS LEMONDVA', details: `${row.name} lemondta: ${product?.name || 'törölt termék'} (${row.quantity} db) – a visszaigazoló levél linkjével`, date: new Date() });
    refreshPublic(TAG.elorendeles);
    return NextResponse.json({ success: true, productName: product?.name || '' });
  } catch (error) {
    console.error('preorder cancel error:', error);
    await logSystemError('preorder cancel', error);
    return NextResponse.json({ error: 'A lemondás most nem sikerült. Próbáld újra később.' }, { status: 500 });
  }
}
