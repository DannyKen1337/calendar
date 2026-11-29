// Weboldal, Hírek kiemelése időtartammal: alapból a legújabb hír áll elöl (nagyban); a weblap adminban kiemelt hír a
// választott ideig (1 nap … 1 hónap, vagy amíg le nem veszik) áll elöl, utána magától visszaáll a legújabb. A hír
// űrlapján is megadható. A kiemelés levételekor a lejárat is törlődik.
import { openDb, token, browser, page, ok, summary, wait, BASE } from './lib.mjs';

const { client, db } = await openDb();
const DAY = 86400000;
const owner = (await db.collection('users').insertOne({ username: 'KiemeloTulaj', email: 'kt@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'KiemeloTulaj', 'owner');
// a kirakott (éles) hírek; a staging jelző megvan, hogy a munkapéldány ne másolódjon át
await db.collection('website_content').updateOne({ _id: 'staging' }, { $setOnInsert: { at: new Date() } }, { upsert: true });
const old = (await db.collection('website_posts_live').insertOne({ title: 'Régebbi kiemelt hír', text: 'régi', date: new Date(Date.now() - 3 * DAY), published: true, pinned: true, pinnedUntil: new Date(Date.now() - 60000), createdAt: new Date() })).insertedId;
await db.collection('website_posts_live').insertOne({ title: 'Legújabb hír', text: 'új', date: new Date(Date.now() - 3600000), published: true, pinned: false, createdAt: new Date() });

const bigTitle = async (p) => {
  await p.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 240000 });
  return p.$eval('#hirek a[class*="newsBig"]', el => el.innerText).catch(() => '');
};

const b = await browser();
try {
  const p = await page(b, null);
  // 1. lejárt kiemelés: a legújabb áll elöl
  ok(/Legújabb hír/.test(await bigTitle(p)), 'lejárt kiemelésnél a legújabb hír áll elöl (nagyban)');
  // 2. élő kiemelés: a kiemelt áll elöl
  await db.collection('website_posts_live').updateOne({ _id: old }, { $set: { pinnedUntil: new Date(Date.now() + DAY) } });
  ok(/Régebbi kiemelt hír/.test(await bigTitle(p)), 'a lejáratig a kiemelt hír áll elöl');
  // 3. lejárat nélküli kiemelés is működik
  await db.collection('website_posts_live').updateOne({ _id: old }, { $set: { pinnedUntil: null } });
  ok(/Régebbi kiemelt hír/.test(await bigTitle(p)), '„amíg le nem veszem” kiemelés is elöl áll');

  // 4. admin: kiemelés a választott ideig (a munkapéldányban)
  const work = (await db.collection('website_posts').insertOne({ title: 'Kiemelendő hír', text: 'x', date: new Date(Date.now() - 2 * DAY), published: true, pinned: false, createdAt: new Date() })).insertedId;
  const a = await page(b, tok);
  await a.goto(`${BASE}/weblapteszt/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
  const formSel = `form[data-kiemeles]:has(input[value="manual:${work}"])`;
  const opts = await a.$$eval(`${formSel} select option`, os => os.map(o => o.textContent));
  ok(opts.join('|') === '1 nap|3 nap|1 hét|2 hét|1 hónap|Amíg le nem veszem' && await a.$eval(`${formSel} select`, s => s.value) === '7', `időtartam-választó a Kiemelés gomb mellett, alapból 1 hét (${opts.join(', ')})`);
  await a.select(`${formSel} select`, '3');
  await Promise.all([a.waitForNavigation({ waitUntil: 'networkidle2' }), a.click(`${formSel} button`)]);
  const doc = await db.collection('website_posts').findOne({ _id: work });
  const diff = doc.pinnedUntil ? new Date(doc.pinnedUntil).getTime() - Date.now() : 0;
  ok(doc.pinned && Math.abs(diff - 3 * DAY) < 10 * 60000, `3 napra kiemelve (lejárat ${doc.pinnedUntil?.toISOString?.()})`);
  const flag = await a.evaluate((id) => [...document.querySelectorAll('li')].find(li => li.innerHTML.includes(`manual:${id}`))?.querySelector('[data-kiemelve]')?.textContent || '', String(work));
  ok(/^Kiemelt, .+ \d{2}:\d{2}-ig$/.test(flag), `a listában látszik a lejárat („${flag}”)`);
  // 5. kiemelés levétele: a lejárat is törlődik
  const unpin = `form:has(input[value="manual:${work}"]):has(input[name="field"][value="pinned"]):not([data-kiemeles])`;
  await Promise.all([a.waitForNavigation({ waitUntil: 'networkidle2' }), a.click(`${unpin} button`)]);
  const doc2 = await db.collection('website_posts').findOne({ _id: work });
  ok(!doc2.pinned && !doc2.pinnedUntil, 'a kiemelés levételekor a lejárat is törlődik');

  // 6. a hír űrlapja: a „Kiemelt” pipa mellett is megadható
  ok(!(await a.$('[data-kiemeles-ideje]')), 'pipa nélkül nincs időtartam-választó');
  await a.click('input[name=pinned]');
  await a.waitForSelector('[data-kiemeles-ideje] select', { timeout: 5000 });
  await a.type('input[name=title]', 'Űrlapon kiemelt hír');
  await a.select('[data-kiemeles-ideje] select', '1');
  await Promise.all([a.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {}), a.evaluate(() => [...document.querySelectorAll('button')].find(x => x.textContent.includes('Hír mentése az előnézetbe')).click())]);
  await wait(800);
  const doc3 = await db.collection('website_posts').findOne({ title: 'Űrlapon kiemelt hír' });
  const diff3 = doc3?.pinnedUntil ? new Date(doc3.pinnedUntil).getTime() - Date.now() : 0;
  ok(doc3?.pinned && Math.abs(diff3 - DAY) < 10 * 60000, `az űrlapon 1 napra kiemelve (${doc3?.pinnedUntil?.toISOString?.()})`);
  console.log('  böngészőhibák:', [...p.errs, ...a.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
