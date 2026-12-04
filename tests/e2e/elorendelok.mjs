// Az előrendelők ablaka az adminban (components/PreorderOrders.jsx): állapot szerinti szűrők, egy gomb a következő teendőre
// (Fizetve, Átadás), a többi művelet lenyitva, keresés, bolt szerinti szűrés, egy játék összes előrendelője; telefonon teljes képernyő.
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'Tulaj', 'owner');
const products = Object.values((await db.collection('preorder_products').insertMany(['Nagy doboz', 'Kis doboz'].map(name => ({ name, category: 'Pokémon TCG', price: 10000, isOpen: true, pickupChoice: true, perPersonLimit: 2, createdAt: new Date() })))).insertedIds).map(String);
const at = (h) => new Date(Date.now() - h * 3600e3);
const names = ['Alma Anna', 'Barna Béla', 'Cseh Csaba', 'Dudás Dóra', 'Erdei Edit', 'Fodor Flóra', 'Gál Gergő'];
await db.collection('preorders').insertMany([
  ...names.map((name, i) => ({ productId: products[0], name, email: `e${i}@pelda.hu`, phone: `+36 30 111 200${i}`, quantity: 1 + (i % 2), pickupStore: i % 2 ? 'miskolc' : 'debrecen', date: at(50 - i), ...(i === 2 && { paidAt: at(5), paidBy: 'Tulaj' }), ...(i === 0 && { paidAt: at(6), paidBy: 'Tulaj', handedOverAt: at(4), handedOverBy: 'Tulaj' }) })),
  { productId: products[1], name: 'Hajdú Hédi', email: 'h@pelda.hu', phone: '+36 20 999 8888', quantity: 1, date: at(3) },
]);

const b = await browser();
const errs = [];
try {
  for (const [w, h] of [[402, 874], [1280, 900]]) {
    const p = await page(b, tok, w, h);
    const where = w < 500 ? 'telefon' : 'gép';
    const open = async (sel) => { await p.evaluate((q) => document.querySelector(q).click(), sel); await p.waitForSelector('[data-elorendelok-ablak]', { timeout: 10000 }); await wait(500); };
    const rows = () => p.$$eval('[data-elorendelo]', els => els.map(e => e.querySelector('b').textContent));
    const counts = () => p.$$eval('[data-szuro] b', els => els.map(e => e.textContent).join('/'));
    const inRow = (name, text) => p.evaluate((n, t) => { const li = [...document.querySelectorAll('[data-elorendelo]')].find(e => e.querySelector('b').textContent === n); [...li.querySelectorAll('button')].find(x => x.textContent.trim() === t || x.getAttribute('aria-label') === t).click(); }, name, text);
    const yes = async () => { await wait(400); await p.evaluate(() => [...document.querySelectorAll('.ant-popover button')].filter(x => x.offsetParent).find(x => x.textContent.trim() === 'Igen').click()); };
    const becomes = (name, want) => p.waitForFunction((n, s) => [...document.querySelectorAll('[data-elorendelo]')].find(e => e.querySelector('b').textContent === n)?.dataset.allapot === s, { timeout: 8000 }, name, want).then(() => true, () => false);

    await p.goto(`${BASE}/admin/elorendeles`, { waitUntil: 'networkidle2', timeout: 240000 });
    await p.waitForSelector(`[data-jelentkezok="${products[0]}"]`, { timeout: 30000 });
    await open(`[data-jelentkezok="${products[0]}"]`);
    ok((await counts()) === '7/5/1/1' && (await rows()).at(-1) === 'Alma Anna', `${where}: a szűrők számai, az átadott alul (${await counts()})`);
    const look = await p.evaluate(() => { const win = document.querySelector('[data-elorendelok-ablak]'); return { table: !!win.querySelector('table'), wide: win.scrollWidth - win.clientWidth, page: document.documentElement.scrollWidth - innerWidth, small: [...win.querySelectorAll('button, a')].filter(e => e.offsetParent && (e.offsetHeight < 40 || e.offsetWidth < 40)).length, next: Math.max(...[...win.querySelectorAll('[data-elorendelo]')].map(e => [...e.querySelectorAll('button')].filter(x => /^(Fizetve|Átadás)$/.test(x.textContent.trim())).length)) }; });
    ok(!look.table && look.wide <= 0 && look.page <= 0 && !look.small && look.next === 1, `${where}: oldalra görgetés nélkül, soronként egy teendő gomb (${JSON.stringify(look)})`);
    await p.screenshot({ path: `${SHOTS}elorendelok-${where === 'gép' ? 'gep' : where}.jpg`, quality: 70 });

    await inRow('Barna Béla', 'Fizetve');
    ok(await becomes('Barna Béla', 'hand') && (await counts()) === '7/4/2/1', `${where}: Fizetve után átvételre vár`);
    await inRow('Barna Béla', 'Átadás');
    ok(await becomes('Barna Béla', 'done') && (await db.collection('preorders').findOne({ name: 'Barna Béla' })).handedOverAt instanceof Date, `${where}: Átadás után kész`);
    await inRow('Barna Béla', 'Barna Béla: részletek'); await wait(300);
    const details = await p.$eval('[data-reszletek]', e => e.innerText);
    ok(/Leadva/.test(details) && /Fizetve/.test(details) && /Átadva/.test(details) && /111 2001/.test(details) && /e1@pelda\.hu/.test(details), `${where}: lenyitva az időpontok és az elérhetőség`);
    await inRow('Barna Béla', 'Átadás visszavonása'); await yes(); await becomes('Barna Béla', 'hand');
    await inRow('Barna Béla', 'Fizetés visszavonása'); await yes();
    ok(await becomes('Barna Béla', 'pay'), `${where}: mindkettő visszavonható`);

    await p.click('[data-szuro="hand"]'); await wait(200);
    ok((await rows()).join() === 'Cseh Csaba', `${where}: szűrés az átvételre várókra`);
    await p.click('[data-szuro="all"]');
    await p.type('[data-elorendelok-ablak] input[type=search]', '111 2004'); await wait(200);
    ok((await rows()).join() === 'Erdei Edit', `${where}: keresés telefonszámra`);
    await p.keyboard.press('Escape'); await wait(500);
    ok(!(await p.$('[data-elorendelok-ablak]')), `${where}: Escape bezárja`);

    await open('[data-jatek-szakasz="Pokémon TCG"] h5 button');
    const all = await p.evaluate(() => document.querySelector('[data-elorendelok-ablak]').innerText);
    ok((await rows()).length === 8 && /Kis doboz/.test(all) && /Nagy doboz/.test(all), `${where}: a játékra koppintva minden termék előrendelője, a termék nevével`);
    errs.push(...p.errs);
    await p.close();
  }
  ok(!errs.length, `nincs böngészőhiba (${errs.join(' | ') || 'nincs'})`);
} finally {
  await b.close();
  await client.close();
}
summary();
