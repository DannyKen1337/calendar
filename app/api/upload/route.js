import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { logSystemError } from '@/lib/systemLog';
import { storeImage } from '@/lib/imageStore';

// Az esemény képének feltöltése (Vercel Blob, lib/imageStore.js). Csak szervező, csak kép, legfeljebb 4 MB (a Vercel kéréshatára 4,5 MB).
const MAX_IMAGE = 4 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif']);

export async function POST(request) {
  try {
    const session = await verifyAdmin();
    if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés!' }, { status: 401 });

    const formData = await request.formData();
    const image = formData.get('image');

    if (!image || typeof image === 'string') return NextResponse.json({ error: 'Nincs kép feltöltve!' }, { status: 400 });
    // SVG nem tölthető fel: script lehet benne
    if (!IMAGE_TYPES.has(image.type)) return NextResponse.json({ error: 'Csak képet lehet feltölteni (JPG, PNG, WebP, GIF, HEIC).' }, { status: 400 });
    if (image.size > MAX_IMAGE) return NextResponse.json({ error: 'A kép legfeljebb 4 MB lehet.' }, { status: 400 });

    const saved = await storeImage(image, { folder: 'esemenyek' });
    if (saved.error) return NextResponse.json({ error: saved.error }, { status: saved.error.includes('nincs beállítva') ? 500 : 400 });
    return NextResponse.json({ success: true, url: saved.url });
  } catch (error) {
    console.error('upload error:', error);
    await logSystemError('upload', error);
    return NextResponse.json({ error: 'A feltöltés nem sikerült. Próbáld újra.' }, { status: 500 });
  }
}
