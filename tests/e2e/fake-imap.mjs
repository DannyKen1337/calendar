// Hamis IMAP-szerver a tesztekhez: egyszerű, titkosítás nélküli postafiók, különleges Gmail-képességek nélkül (ilyen egy
// tárhelyszolgáltató postafiókja is). Csak azt tudja, amit a rendszer használ: belépés, mappák, keresés, letöltés.
//   box: { INBOX: [{ uid, source: Buffer }], Archive: [...] } – a teszt menet közben módosíthatja; log: a kapott parancsok
//   accounts: { felhasználó: box } – több postafiók egy szerveren (ilyenkor a box / user helyett)
import net from 'node:net';

const head = (src) => { const s = src.toString('latin1'); return s.slice(0, s.indexOf('\r\n\r\n')); };
const field = (src, name) => (new RegExp(`^${name}:\\s*((?:.*)(?:\\r\\n[ \\t].*)*)`, 'im').exec(head(src))?.[1] || '').replace(/\r\n[ \t]+/g, ' ').trim();
const q = (v) => (v ? `"${v.replace(/(["\\])/g, '\\$1')}"` : 'NIL');
const person = (v) => { const m = /^(?:"?([^"<]*?)"?\s*<)?([^<>@\s]+)@([^<>\s]+?)>?$/.exec(v); return m ? `((${q((m[1] || '').trim())} NIL ${q(m[2])} ${q(m[3])}))` : 'NIL'; };
const envelope = (s) => `(${q(field(s, 'Date'))} ${q(field(s, 'Subject'))} ${person(field(s, 'From'))} ${person(field(s, 'From'))} ${person(field(s, 'From'))} ${person(field(s, 'To'))} NIL NIL NIL ${q(field(s, 'Message-ID'))})`;

export async function startImap(port, { box, user = 'naptar@teszt.hu', accounts = { [user]: box }, validity = 41 }) {
  const log = [];
  const server = net.createServer((sock) => {
    let buf = ''; let mails = []; let auth = null; let cur = null; // cur: a belépett felhasználó mappái
    const send = (line) => sock.write(`${line}\r\n`);
    const pick = (set) => {
      const max = Math.max(0, ...mails.map(m => m.uid));
      const ranges = set.split(',').map(p => p.split(':').map(x => (x === '*' ? max : Number(x))));
      return mails.filter(m => ranges.some(([a, b = a]) => m.uid >= Math.min(a, b) && m.uid <= Math.max(a, b)));
    };
    const run = (line) => {
      if (auth) { const tag = auth; auth = null; const [, u] = Buffer.from(line, 'base64').toString().split('\0'); cur = accounts[u] || null; return send(cur ? `${tag} OK belépve` : `${tag} NO [AUTHENTICATIONFAILED] hibás`); }
      const [, tag, verb, rest = ''] = /^(\S+) ((?:UID )?\S+) ?(.*)$/i.exec(line) || [];
      if (!tag) return null;
      const cmd = verb.toUpperCase();
      log.push(cmd === 'LOGIN' ? 'LOGIN' : `${cmd} ${rest}`.trim());
      if (cmd === 'CAPABILITY') send('* CAPABILITY IMAP4rev1 AUTH=PLAIN SPECIAL-USE UIDPLUS');
      else if (cmd === 'AUTHENTICATE') { auth = tag; return send('+ '); }
      else if (cmd === 'LOGIN') { cur = accounts[rest.split(' ')[0].replace(/"/g, '')] || null; return send(cur ? `${tag} OK belépve` : `${tag} NO [AUTHENTICATIONFAILED] hibás`); }
      else if (cmd === 'LIST' || cmd === 'LSUB') {
        for (const name of /^\S+ ""$/.test(rest) ? [] : Object.keys(cur || {})) send(`* ${cmd} (\\HasNoChildren${['Archive', 'Trash'].includes(name) ? ` \\${name}` : ''}) "." "${name}"`);
      } else if (cmd === 'SELECT' || cmd === 'EXAMINE') {
        const name = rest.replace(/^"?([^"]*)"?.*$/, '$1');
        if (!cur?.[name]) return send(`${tag} NO nincs ilyen mappa`);
        mails = cur[name];
        send(`* ${mails.length} EXISTS`); send('* FLAGS (\\Seen \\Deleted)'); send(`* OK [UIDVALIDITY ${validity}] ok`);
        send(`* OK [UIDNEXT ${Math.max(0, ...mails.map(m => m.uid)) + 1}] ok`);
        return send(`${tag} OK [READ-WRITE] kész`);
      } else if (cmd === 'UID SEARCH') {
        const id = /HEADER "?MESSAGE-ID"? "?([^"\s]+)"?/i.exec(rest)?.[1];
        const range = /^UID (\S+)/i.exec(rest)?.[1];
        const hits = id ? mails.filter(m => field(m.source, 'Message-ID').includes(id)) : range ? pick(range) : mails;
        send(`* SEARCH ${hits.map(m => m.uid).join(' ')}`.trim());
      } else if (cmd === 'UID FETCH') {
        const [, set, items] = /^(\S+) (.*)$/.exec(rest);
        for (const m of pick(set)) {
          const out = [`UID ${m.uid}`];
          if (/RFC822\.SIZE/i.test(items)) out.push(`RFC822.SIZE ${m.source.length}`);
          if (/INTERNALDATE/i.test(items)) out.push('INTERNALDATE "04-Dec-2026 10:00:00 +0100"');
          if (/ENVELOPE/i.test(items)) out.push(`ENVELOPE ${envelope(m.source)}`);
          if (/BODY(\.PEEK)?\[\]/i.test(items)) { sock.write(`* ${mails.indexOf(m) + 1} FETCH (${out.join(' ')} BODY[] {${m.source.length}}\r\n`); sock.write(m.source); send(')'); }
          else send(`* ${mails.indexOf(m) + 1} FETCH (${out.join(' ')})`);
        }
      } else if (cmd === 'LOGOUT') { send('* BYE'); send(`${tag} OK`); return sock.end(); }
      return send(`${tag} OK kész`);
    };
    sock.on('error', () => {});
    sock.on('data', (d) => { buf += d.toString('latin1'); for (let i; (i = buf.indexOf('\r\n')) >= 0;) { const line = buf.slice(0, i); buf = buf.slice(i + 2); run(line); } });
    send('* OK [CAPABILITY IMAP4rev1 AUTH=PLAIN SPECIAL-USE UIDPLUS] teszt postafiók');
  });
  await new Promise((res, rej) => { server.once('error', rej); server.listen(port, '127.0.0.1', res); });
  return { log, close: () => new Promise(r => { server.close(r); server.closeAllConnections?.(); }) };
}
