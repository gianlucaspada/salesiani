'use strict';
(() => {
const STATI = ['Da fare', 'Parziale', 'Ripassare', 'Fatto'];
const CLASSE = { 'Da fare': 'dafare', Parziale: 'parziale', Ripassare: 'ripassare', Fatto: 'fatto' };
const GG = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MM = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
let D = null, scheda = null, offline = false, mostraFatti = false, inCorso = 0;
const radice = document.getElementById('app');

/* ---------- elementi ---------- */
function h(tag, attr, ...figli) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...figli.flat(9).filter(x => x != null && x !== false));
  return e;
}
function conLink(t) {
  return t.split(/(https:\/\/[^\s)]+)/).map((p, i) => i % 2 ? h('a', { href: p, target: '_blank', rel: 'noopener noreferrer' }, p.replace(/^https:\/\//, '').split('/')[0]) : p);
}

/* ---------- date (testo aaaa-mm-gg, ora locale) ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const data = s => { const [a, m, g] = s.split('-').map(Number); return new Date(a, m - 1, g, 12); };
const piu = (s, n) => { const d = data(s); d.setDate(d.getDate() + n); return iso(d); };
const giorni = (a, b) => Math.round((data(b) - data(a)) / 864e5);
const oggi = () => iso(new Date());
const breve = s => { const d = data(s); return `${GG[d.getDay()].slice(0, 3)} ${d.getDate()} ${MM[d.getMonth()].slice(0, 3)}`; };
const lunga = s => { const d = data(s); return `${GG[d.getDay()]} ${d.getDate()} ${MM[d.getMonth()]}`; };
const quando = s => { const d = new Date(s); return `${breve(iso(d))}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const relativa = s => { const n = giorni(oggi(), s); return n === 0 ? 'oggi' : n === 1 ? 'domani' : n > 1 ? `tra ${n} giorni` : n === -1 ? 'ieri' : `${-n} giorni fa`; };
const scuola = s => { const g = data(s).getDay(); return g > 0 && g < 6 && !D.senza_scuola.includes(s) && s <= D.fine_anno; };
function prossimo(s) { for (let i = 1; i < 60; i++) if (scuola(piu(s, i))) return piu(s, i); return null; }
function giorniScuola(n) { const r = []; let g = scuola(oggi()) ? oggi() : null; if (g) r.push(g); g = oggi(); for (let i = 0; i < n; i++) { g = prossimo(g); if (!g) break; r.push(g); } return r; }
// La mattina prima delle 8 lo zaino è ancora quello di oggi.
const giornoZaino = () => scuola(oggi()) && new Date().getHours() < 8 ? oggi() : prossimo(oggi());

/* ---------- stati ---------- */
const genitore = () => D.ruolo === 'genitore';
const verificaValida = a => a.genitori && (!a.lollo || Date.parse(a.genitori.il) >= Date.parse(a.lollo.il));
// Un'attività archiviata dall'Excel resta modificabile fino al giorno della consegna.
const bloccata = a => !!a.archiviata && a.consegna < oggi();
const daVerificare = a => !bloccata(a) && a.lollo && a.lollo.stato !== 'Da fare' && !verificaValida(a);
// Un compito rimandato si riapre per Lollo; ai genitori resta visibile ciò che aveva segnato.
const dichiarato = a => a.rinviata && !genitore() ? 'Da fare' : a.lollo ? a.lollo.stato : a.archiviata ? 'Fatto' : 'Da fare';
const effettivo = a => genitore() && verificaValida(a) ? a.genitori.stato : dichiarato(a);
const chiusa = a => bloccata(a) || effettivo(a) === 'Fatto';
const prova = a => a.tipo === 'Verifica' || a.tipo === 'Interrogazione';
const inRitardo = a => !bloccata(a) && (a.tipo !== 'Materiale' || a.rinviata) && a.consegna < oggi() && ['Da fare', 'Parziale'].includes(effettivo(a));

// a.rinviata manca finché il database non conosce il rinvio: in quel caso il pulsante non compare.
const rimandabile = a => typeof a.rinviata === 'boolean' && !bloccata(a) && verificaValida(a) && a.genitori.stato !== 'Fatto' && !!(a.lollo || a.archiviata);

/* ---------- salvataggi ---------- */
async function salva(modifica, invia) {
  if (offline) { avviso('Senza rete non si può salvare. Riprova quando torna la connessione.'); return; }
  const prima = JSON.stringify(D);
  modifica(); disegna(); inCorso++;
  try { await invia(); } catch (e) {
    if (e.message === 'accesso') { inCorso--; return ingresso('Questo collegamento non è più valido.'); }
    D = JSON.parse(prima); avviso('Modifica non salvata. Controlla la connessione e riprova.');
  }
  inCorso--;
  if (!inCorso) await aggiorna();
}
function cambiaStato(a, stato) {
  const v = { stato, autore: D.nome, il: new Date().toISOString() };
  return salva(() => {
    const x = trova(a.id);
    x[genitore() ? 'genitori' : 'lollo'] = v;
    if (x.rinviata && (!genitore() || stato === 'Fatto')) x.rinviata = false;
    if (x.storia) x.storia.push({ livello: D.ruolo, ...v });
  }, () => API.stato(a.id, stato));
}
const trova = id => D.attivita.find(x => x.id === id);

/* ---------- riga attività ---------- */
const simbolo = s => h('span', { class: 'segno ' + CLASSE[s], 'aria-hidden': 'true' });
function riga(a, opz = {}) {
  const s = effettivo(a), info = [];
  if (prova(a) && a.presunta) info.push(h('span', { class: 'dubbio' }, 'data da confermare'));
  if (a.procurare && s !== 'Fatto') info.push(h('span', { class: 'procura' }, 'da procurare'));
  if (opz.consegna) info.push(h('span', {}, `per ${breve(a.consegna)}`));
  if (a.pianificata && s !== 'Fatto' && !opz.nelPiano) info.push(h('span', {}, `lo ${genitore() ? 'fa' : 'faccio'} ${breve(a.pianificata)}`));
  if (a.rinviata) info.push(h('span', { class: 'dubbio' }, genitore() ? 'rimandato a Lollo' : 'da rivedere con mamma e papà'));
  if (genitore() && !bloccata(a) && (a.lollo || a.genitori)) {
    if (a.lollo) info.push(h('span', {}, `Lollo: ${dichiarato(a).toLowerCase()}`));
    if (a.genitori) info.push(h('span', { class: verificaValida(a) ? 'ok' : 'dubbio' }, verificaValida(a) ? `verificato: ${a.genitori.stato.toLowerCase()}` : 'da verificare di nuovo'));
  } else if (!genitore() && (s === 'Parziale' || s === 'Ripassare')) info.push(h('span', { class: 't-' + CLASSE[s] }, s === 'Parziale' ? 'fatto in parte' : 'da ripassare'));
  const nome = `${a.materia}, ${a.tipo.toLowerCase()}`;
  return h('li', { class: 'riga' + ((s === 'Fatto' || bloccata(a)) && !(genitore() && daVerificare(a)) ? ' chiusa' : '') },
    genitore() || bloccata(a) ? h('span', { class: 'spunta ferma' }, simbolo(bloccata(a) ? 'Fatto' : s))
      : h('button', { class: 'spunta', 'aria-pressed': String(s === 'Fatto'), 'aria-label': `${nome}: ${s === 'Fatto' ? 'riapri' : 'segna fatto'}`, onclick: () => cambiaStato(a, s === 'Fatto' ? 'Da fare' : 'Fatto') }, simbolo(s)),
    h('button', { class: 'corpo', onclick: () => dettaglio(a.id) },
      h('span', { class: 'titolo' }, opz.senzaMateria ? null : h('b', {}, a.materia), a.tipo !== 'Compito' ? h('span', { class: 'tipo' + (prova(a) ? ' prova' : '') }, a.tipo) : null),
      h('span', { class: 'testo' }, a.descrizione.replace(/https:\/\/\S+/g, m => m.split('/')[2])),
      info.length ? h('span', { class: 'info' }, info) : null),
    opz.azioni || null);
}
const lista = (r, opz) => h('ul', { class: 'lista' }, r.map(a => riga(a, typeof opz === 'function' ? opz(a) : opz)));
const vuoto = t => h('p', { class: 'vuoto' }, t);
const sezione = (t, ...c) => h('section', { class: 'sezione' }, h('h2', {}, t), c);

/* ---------- settimana ---------- */
function vSettimana() {
  const scol = giorniScuola(7), fine = scol.at(-1) || oggi(), prossimoG = prossimo(oggi());
  const piani = D.attivita.filter(a => a.pianificata && !chiusa(a));
  const extra = [...new Set(piani.map(a => a.pianificata).filter(g => g >= oggi() && g <= fine && !scol.includes(g)))];
  const tutti = [...scol, ...extra].sort(), out = [];
  const tardi = D.attivita.filter(inRitardo);
  if (tardi.length) out.push(sezione('Da recuperare', lista(tardi, { consegna: true })));
  let saltoDetto = false;
  tutti.forEach((g, i) => {
    const da = i ? tutti[i - 1] : piu(oggi(), -1);
    // vacanza fra il giorno precedente e questo (o attorno a questo, se si studia in vacanza)
    if (!saltoDetto) {
      let p = null; for (let x = piu(da, 1); x <= g; x = piu(x, 1)) if (D.senza_scuola.includes(x) && x >= oggi()) { p = x; break; }
      if (p) {
        let u = p; while (!scuola(piu(u, 1)) && piu(u, 1) <= D.fine_anno) u = piu(u, 1);
        out.push(h('p', { class: 'vacanza' }, p === u ? `Niente scuola ${lunga(p)}` : `Niente scuola fino a ${lunga(u)}`)); saltoDetto = true;
      }
    }
    if (scuola(g)) saltoDetto = false;
    const consegne = D.attivita.filter(a => a.consegna === g), faccio = piani.filter(a => a.pianificata === g);
    const d = data(g), forte = g === oggi() || g === prossimoG;
    const eti = g === oggi() ? 'Oggi' : g === piu(oggi(), 1) ? 'Domani' : g === prossimoG ? 'Prossimo giorno di scuola' : null;
    out.push(h('section', { class: 'giorno' + (forte ? ' forte' : '') + (scuola(g) ? '' : ' casa') },
      h('header', {}, h('span', { class: 'numero' }, String(d.getDate())),
        h('h2', {}, GG[d.getDay()], h('small', {}, MM[d.getMonth()])), eti ? h('span', { class: 'eti' }, eti) : null),
      faccio.length ? [h('h3', {}, genitore() ? 'Lollo pensa di fare' : 'Ho deciso di fare'), lista(faccio, { consegna: true, nelPiano: true })] : null,
      scuola(g) ? [faccio.length ? h('h3', {}, 'Da consegnare') : null, consegne.length ? lista(consegne) : vuoto('Niente da consegnare.')] : null));
  });
  if (!tutti.length) out.push(vuoto('Non ci sono altri giorni di scuola quest’anno.'));
  return out;
}

/* ---------- zaino ---------- */
function vociZaino(g) {
  const mat = [...new Set(D.orario.filter(o => o.giorno === data(g).getDay()).sort((a, b) => a.ora - b.ora).map(o => o.materia))];
  const cart = mat.filter(m => D.materie.find(x => x.nome === m)?.cartellina);
  const v = D.attivita.filter(a => a.tipo === 'Materiale' && a.consegna === g).map(a => ({ k: 'att:' + a.id, t: a.descrizione, m: a.materia, procura: a.procurare, imp: true }));
  if (cart.length) v.push({ k: 'cartellina', t: `Cartellina di ${cart.join(' e ')}`, m: 'Col materiale dentro', imp: true });
  mat.forEach(m => v.push({ k: 'mat:' + m, t: m, m: m === 'Educazione motoria' ? 'Scarpe e tuta' : 'Libri e quaderno' }));
  const messe = new Set(D.zaino.filter(z => z.data === g).map(z => z.voce));
  v.forEach(x => { x.messo = messe.has(x.k); });
  return v;
}
// Mettere nello zaino un materiale lo segna anche come fatto: una spunta sola.
function mettiNelloZaino(g, x) {
  const a = !x.messo && x.k.startsWith('att:') ? trova(x.k.slice(4)) : null, segna = a && dichiarato(a) !== 'Fatto';
  return salva(() => {
    D.zaino = x.messo ? D.zaino.filter(z => !(z.data === g && z.voce === x.k)) : [...D.zaino, { data: g, voce: x.k }];
    if (segna) trova(a.id).lollo = { stato: 'Fatto', autore: D.nome, il: new Date().toISOString() };
  }, async () => { await API.zaino(g, x.k, !x.messo); if (segna) await API.stato(a.id, 'Fatto'); });
}
function materialeProssimo(dopo) {
  const lim = giorniScuola(7).at(-1) || dopo;
  return D.attivita.filter(a => a.tipo === 'Materiale' && a.consegna > dopo && a.consegna <= lim && !chiusa(a));
}
function vZaino() {
  const g = giornoZaino(); if (!g) return [vuoto('Non ci sono altri giorni di scuola quest’anno.')];
  const v = vociZaino(g), n = v.filter(x => x.messo).length;
  const voce = x => h('li', { class: 'riga' + (x.messo ? ' chiusa' : '') }, h('button', {
    class: 'intera', role: 'checkbox', 'aria-checked': String(x.messo),
    onclick: () => mettiNelloZaino(g, x)
  }, h('span', { class: 'spunta' }, simbolo(x.messo ? 'Fatto' : 'Da fare')), h('span', { class: 'corpo' }, h('span', { class: 'titolo' }, h('b', {}, x.t)), h('span', { class: 'info' }, h('span', {}, x.m), x.procura ? h('span', { class: 'procura' }, 'da procurare') : null))));
  const imp = v.filter(x => x.imp), altre = v.filter(x => !x.imp), dopo = materialeProssimo(g);
  return [
    h('div', { class: 'testa' }, h('p', { class: 'conta' }, h('b', {}, String(n)), ` su ${v.length}`), h('p', {}, n === v.length ? `Zaino pronto per ${lunga(g)}.` : `Zaino per ${lunga(g)}`)),
    imp.length ? sezione('Da non dimenticare', h('ul', { class: 'lista' }, imp.map(voce))) : null,
    sezione('Materie del giorno', h('ul', { class: 'lista' }, altre.map(voce))),
    dopo.length ? sezione('Materiale per i giorni dopo', lista(dopo, { consegna: true })) : null];
}

/* ---------- verifiche ---------- */
function vVerifiche() {
  const p = D.attivita.filter(prova), pros = p.filter(a => a.consegna >= oggi()), pass = p.filter(a => !pros.includes(a)).reverse();
  return [
    pros.length ? pros.map(a => h('section', { class: 'giorno' }, h('header', {}, h('span', { class: 'numero' }, String(data(a.consegna).getDate())),
      h('h2', {}, GG[data(a.consegna).getDay()], h('small', {}, MM[data(a.consegna).getMonth()])), h('span', { class: 'eti' }, relativa(a.consegna))), lista([a])))
      : vuoto('Nessuna verifica o interrogazione in vista.'),
    pass.length ? h('details', {}, h('summary', {}, `Passate (${pass.length})`), lista(pass, { consegna: true })) : null];
}

/* ---------- materie ---------- */
function vMaterie() {
  const att = D.attivita.filter(a => mostraFatti || (!chiusa(a) && !(a.consegna < oggi() && effettivo(a) === 'Ripassare')));
  const gr = new Map(); att.forEach(a => gr.set(a.materia, [...(gr.get(a.materia) || []), a]));
  const ord = [...gr].map(([m, r]) => [m, r.sort((a, b) => a.consegna.localeCompare(b.consegna))]).sort((a, b) => mostraFatti ? a[0].localeCompare(b[0]) : a[1][0].consegna.localeCompare(b[1][0].consegna));
  return [
    h('label', { class: 'interruttore' }, h('input', { type: 'checkbox', checked: mostraFatti, onchange: e => { mostraFatti = e.target.checked; disegna(); } }), 'Mostra anche i completati'),
    ord.length ? ord.map(([m, r]) => sezione(m, lista(r, { consegna: true, senzaMateria: true }))) : vuoto('Tutto fatto, in tutte le materie.')];
}

/* ---------- voti ---------- */
const num = v => String(v).replace('.', ',');
function vVoti() {
  const gr = new Map(); D.voti.forEach(v => gr.set(v.materia, [...(gr.get(v.materia) || []), v]));
  return [
    [...gr].map(([m, r]) => h('details', { class: 'materia' }, h('summary', {}, h('b', {}, m), h('span', { class: 'voti' }, r.map(v => h('span', {}, num(+v.voto)))),
      h('span', { class: 'media' }, num((r.reduce((s, v) => s + +v.voto, 0) / r.length).toFixed(1)))),
      h('ul', { class: 'lista' }, [...r].reverse().map(v => h('li', { class: 'voto' }, h('b', {}, num(+v.voto)), h('div', {}, h('p', {}, v.descrizione), h('p', { class: 'info' }, h('span', {}, breve(v.data)), h('span', {}, v.tipo)))))))),
    h('p', { class: 'vuoto' }, 'A destra la media semplice dei voti: quella del registro può essere diversa.'),
    D.annotazioni.length ? sezione('Annotazioni', h('ul', { class: 'lista' }, D.annotazioni.map(n => h('li', { class: 'voto' }, h('div', {}, h('p', {}, h('b', {}, n.materia), ` ${n.significato}`), n.descrizione ? h('p', {}, n.descrizione) : null, h('p', { class: 'info' }, h('span', {}, breve(n.data)))))))) : null];
}

/* ---------- controllo (genitori) ---------- */
function vControllo() {
  const g = prossimo(oggi()), ver = D.attivita.filter(daVerificare), out = [];
  const conf = a => ({ consegna: true, azioni: h('div', { class: 'azioni' }, h('button', { class: 'primario', onclick: () => cambiaStato(a, dichiarato(a)) }, `Confermo: ${dichiarato(a).toLowerCase()}`), h('button', { onclick: () => dettaglio(a.id) }, 'Correggo')) });
  out.push(sezione('Da verificare', ver.length ? lista(ver, conf) : vuoto('Lollo non ha segnato niente di nuovo.')));
  if (g) {
    const ap = D.attivita.filter(a => a.consegna === g && !chiusa(a) && a.tipo !== 'Materiale');
    out.push(sezione(`Ancora aperto per ${lunga(g)}`, ap.length ? lista(ap) : vuoto('È tutto fatto.')));
    const z = giornoZaino(), v = vociZaino(z), no = v.filter(x => !x.messo);
    out.push(sezione(`Zaino per ${lunga(z)}`, h('p', { class: 'riepilogo' }, no.length ? `${v.length - no.length} su ${v.length}. Manca: ${no.map(x => x.t.replace(/\.$/, '')).join('; ')}.` : 'Pronto, ha spuntato tutto.')));
    const d = [...D.attivita.filter(a => a.tipo === 'Materiale' && a.consegna === z && a.procurare && !chiusa(a)), ...materialeProssimo(z)];
    if (d.length) out.push(sezione('Materiale in arrivo', lista(d, { consegna: true })));
  }
  const t = D.attivita.filter(inRitardo);
  if (t.length) out.push(sezione('Scadute e non completate', lista(t, { consegna: true })));
  return out;
}

/* ---------- dettaglio ---------- */
function dettaglio(id) {
  document.querySelector('dialog')?.remove();
  const a = trova(id), gen = genitore(), attuale = gen ? (verificaValida(a) ? a.genitori.stato : null) : dichiarato(a);
  const dlg = h('dialog', { 'aria-label': 'Dettaglio attività', onclose: () => dlg.remove(), onclick: e => { if (e.target === dlg) dlg.close(); } });
  const fai = f => { dlg.close(); f(); };
  const campo = h('input', { type: 'date', id: 'piano', value: a.pianificata || '', min: oggi(), max: a.consegna, onchange: e => { const v = e.target.value || null; if (!v || e.target.checkValidity()) fai(() => salva(() => { trova(id).pianificata = v; }, () => API.pianifica(id, v))); else e.target.reportValidity(); } });
  const nota = gen ? h('textarea', { id: 'nota', rows: '3', maxlength: '2000' }, a.nota?.testo || '') : null;
  dlg.append(h('div', { class: 'foglio' },
    h('div', { class: 'alto' }, h('h2', {}, a.materia), h('button', { class: 'chiudi', 'aria-label': 'Chiudi', onclick: () => dlg.close() }, '✕')),
    h('p', { class: 'info' }, h('span', {}, a.tipo), h('span', {}, `per ${lunga(a.consegna)}`), a.presunta ? h('span', { class: 'dubbio' }, 'data da confermare') : null, a.assegnata ? h('span', {}, `assegnato ${breve(a.assegnata)}`) : null),
    h('p', { class: 'pieno' }, conLink(a.descrizione)),
    bloccata(a) ? h('p', { class: 'info' }, `Completata e archiviata ${breve(a.archiviata)}`) : [
      gen ? h('p', { class: 'riepilogo' }, a.lollo ? `Lollo ha segnato: ${a.lollo.stato.toLowerCase()} (${quando(a.lollo.il)}).` : 'Lollo non ha ancora segnato niente.') : null,
      h('h3', {}, gen ? 'La vostra verifica' : 'A che punto sei?'),
      h('div', { class: 'scelte' }, STATI.map(s => h('button', { class: CLASSE[s], 'aria-pressed': String(s === attuale), onclick: () => fai(() => cambiaStato(a, s).then(() => { if (D && gen && s !== 'Fatto' && rimandabile(trova(id)) && !document.querySelector('dialog')) dettaglio(id); })) }, simbolo(s), s))),
      !gen && a.rinviata ? h('p', { class: 'riepilogo' }, 'Da rivedere con mamma e papà. Quando l’hai completato, segnalo di nuovo.') : null,
      gen && rimandabile(a) ? h('div', { class: 'rinvio' }, h('p', {}, a.rinviata ? 'Rimandato: Lollo lo vede riaperto.' : 'Lollo lo vede ancora come l’ha segnato lui.'), h('button', { class: a.rinviata ? null : 'primario', onclick: () => { const v = !a.rinviata; fai(() => salva(() => { trova(id).rinviata = v; }, () => API.rimanda(id, v))); } }, a.rinviata ? 'Annulla il rinvio' : 'Rimanda a Lollo')) : null,
      !gen && a.consegna > oggi() ? [h('h3', {}, h('label', { for: 'piano' }, 'Lo farò il')), h('div', { class: 'piano' }, campo, a.pianificata ? h('button', { onclick: () => fai(() => salva(() => { trova(id).pianificata = null; }, () => API.pianifica(id, null))) }, 'Togli') : null)] : null,
      a.tipo === 'Materiale' ? h('label', { class: 'interruttore' }, h('input', { type: 'checkbox', checked: a.procurare, onchange: e => { const v = e.target.checked; fai(() => salva(() => { trova(id).procurare = v; }, () => API.procurare(id, v))); } }), 'Da procurare (non ce l’abbiamo in casa)') : null],
    gen && a.avvertenza ? h('p', { class: 'riepilogo' }, `Dal registro: ${a.avvertenza}`) : null,
    gen ? [h('h3', {}, h('label', { for: 'nota' }, 'Nota riservata ai genitori')), nota,
      h('div', { class: 'azioni' }, h('button', { class: 'primario', onclick: () => { const t = nota.value.trim(); fai(() => salva(() => { trova(id).nota = t ? { testo: t, autore: D.nome, il: new Date().toISOString() } : null; }, () => API.nota(id, t))); } }, 'Salva nota')),
      a.storia?.length ? h('details', {}, h('summary', {}, 'Storia degli stati'), h('ul', { class: 'storia' }, [...a.storia].reverse().map(s => h('li', {}, `${quando(s.il)}: ${s.autore}, ${s.livello === 'rinvio' ? s.stato : s.stato.toLowerCase()}`)))) : null] : null));
  document.body.append(dlg); dlg.showModal();
}

/* ---------- premi ---------- */
const euro = v => `${String(+v).replace('.', ',')} €`;
const ESITI = { ok: 'a posto', persa: 'non riuscita', assente: 'assente, non si conta', annullata: 'tolta da mamma e papà' };
function vPremi() {
  const P = D.premi; if (!P) return null;
  const gen = genitore(), a = P.adesso, perData = new Map(P.giornate.map(g => [g.data, g])), n = P.conteggio;
  const manca = P.prossima ? P.prossima.giornate - n : 0;
  const rif = a ? a.data : oggi(), lun = piu(rif, 1 - (data(rif).getDay() || 7));
  const strisce = [0, 1, 2, 3, 4].map(i => {
    const g = piu(lun, i), e = perData.get(g)?.esito, fuori = !scuola(g) || g < P.inizio, stato = fuori ? 'fuori' : e || (a && a.data === g && a.ok ? 'pronta' : 'attesa');
    const testo = fuori ? 'non si conta' : e ? ESITI[e] : stato === 'pronta' ? 'pronta' : 'da fare';
    return h('li', { class: 'striscia ' + stato, 'aria-label': `${lunga(g)}: ${testo}` }, h('span', { 'aria-hidden': 'true' }), h('small', { 'aria-hidden': 'true' }, GG[data(g).getDay()].slice(0, 3)));
  });
  const mancano = a ? [a.zaino < a.zaino_tot ? `zaino ${a.zaino} su ${a.zaino_tot}` : null, a.compiti < a.compiti_tot ? (a.compiti_tot - a.compiti === 1 ? 'un compito da segnare' : `${a.compiti_tot - a.compiti} compiti da segnare`) : null].filter(Boolean) : [];
  const daDare = P.raggiunte.filter(t => !t.consegnato);
  const azione = (g, cosa) => salva(() => {}, () => API.giornata(g, cosa));
  const bottone = (g, cosa, testo) => h('button', { 'aria-label': `${testo}: ${lunga(g)}`, onclick: () => azione(g, cosa) }, testo);
  const righe = !gen ? [] : [...(a && !perData.has(a.data) && a.data <= (prossimo(oggi()) || '') ? [{ data: a.data, esito: null }] : []), ...P.giornate.slice(0, 15)];
  return h('section', { class: 'premi' },
    h('h2', {}, P.prossima ? `Prossima tappa: ${P.prossima.giornate} giornate, ${euro(P.prossima.importo)}` : 'Tutte le tappe raggiunte!'),
    h('p', {}, !P.prossima ? `${gen ? 'Lollo è' : 'Sei'} a ${n} giornate a posto.` : `${gen ? 'Lollo è' : 'Sei'} a ${n}, ${gen ? 'gliene' : 'te ne'} ${manca === 1 ? 'manca una' : `mancano ${manca}`}.`),
    h('ul', { class: 'strisce' }, strisce),
    a ? h('p', { class: 'info' }, perData.get(a.data)?.esito === 'assente' ? `Assente ${lunga(a.data)}: non si conta.` : mancano.length ? `Per ${lunga(a.data)}: ${mancano.join(', ')}. C’è tempo fino alle 8:00.` : `Per ${lunga(a.data)} è tutto a posto.`) : null,
    daDare.map(t => h('div', { class: 'premio' }, h('p', {}, h('b', {}, gen ? `Premio da consegnare: ${euro(t.importo)}` : `Hai vinto ${euro(t.importo)}!`), ` ${t.giornate} giornate a posto.${gen ? '' : ' Chiedili a mamma o papà.'}`),
      gen ? h('button', { class: 'primario', onclick: () => salva(() => { t.consegnato = true; }, () => API.premio(t.numero, true)) }, 'Consegnato') : null)),
    h('details', {}, h('summary', {}, 'Tappe e regole'),
      P.raggiunte.length ? h('ul', { class: 'tappe' }, P.raggiunte.map(t => h('li', {}, `${t.giornate} giornate: ${euro(t.importo)}, ${t.consegnato ? 'consegnato' : 'da consegnare'}`))) : null,
      gen && P.tappe ? h('p', {}, `Tutte le tappe: ${P.tappe.map(t => `${t.giornate} (${euro(t.importo)})`).join(', ')}. Lollo vede solo la prossima.`) : P.dopo ? h('p', {}, P.dopo === 1 ? 'Dopo questa c’è un’altra tappa.' : `Dopo questa ci sono altre ${P.dopo} tappe.`) : null,
      h('p', {}, 'Una giornata è a posto se entro le 8:00 lo zaino è tutto spuntato e ogni compito per quel giorno è segnato. Vale anche «Parziale». Una giornata persa non cancella le altre. Se le spunte non sono vere, mamma e papà possono toglierla.'),
      righe.length ? h('ul', { class: 'tappe' }, righe.map(g => h('li', {}, h('span', {}, `${breve(g.data)}: ${g.esito ? ESITI[g.esito] : 'in corso'}${g.mancava && g.esito === 'persa' ? ` (${g.mancava})` : ''}`),
        g.esito === 'assente' || g.esito === 'annullata' ? bottone(g.data, 'ripristina', 'Annulla') : [g.esito === 'ok' ? bottone(g.data, 'non_vale', 'Non vale') : null, bottone(g.data, 'assente', 'Assente')]))) : null));
}

/* ---------- notifiche ---------- */
// null: non disponibili (demo, browser vecchio o database non ancora pronto)
let N = null, occupato = false;
const RIMANDA = 'salesiani.nonora';
const rimandate = () => { try { return !!localStorage.getItem(RIMANDA); } catch { return false; } };
const byteChiave = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function preparaNotifiche() {
  if (!API.notifiche || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
  try {
    const { chiave } = await API.notifiche.stato(), reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    const usata = sub?.options?.applicationServerKey;
    if (usata && String(new Uint8Array(usata)) !== String(byteChiave(chiave))) { await sub.unsubscribe(); sub = null; }
    if (Notification.permission === 'granted' && sub) await API.notifiche.attiva(sub.toJSON());
    N = { chiave, reg, sub: Notification.permission === 'granted' ? sub : null }; if (D) disegna();
  } catch { /* si riprova alla prossima apertura */ }
}
async function conNotifiche(f, errore) {
  if (occupato) return; occupato = true; disegna();
  try { await f(); } catch (e) { avviso(e.message === 'rete' ? 'Serve la connessione. Riprova.' : errore); }
  occupato = false; if (D) disegna();
}
const accendi = () => conNotifiche(async () => {
  const p = await Notification.requestPermission();
  if (p !== 'granted') { avviso(p === 'denied' ? 'Le notifiche sono bloccate: consentile nelle impostazioni di Android, alla voce App, Salesiani, Notifiche.' : 'Per ricevere gli avvisi devi consentire le notifiche.'); return; }
  const s = await N.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: byteChiave(N.chiave) });
  await API.notifiche.attiva(s.toJSON()); N.sub = s; await inviaProva();
}, 'Attivazione non riuscita. Riprova tra poco.');
async function inviaProva() {
  const n = await API.notifiche.prova(N.sub.endpoint); avviso('Notifica di prova in arrivo…');
  let e = 'attesa'; for (let i = 0; i < 8 && e === 'attesa'; i++) { await new Promise(r => setTimeout(r, 2500)); const r = await API.notifiche.esito(n); e = typeof r === 'string' ? r : JSON.stringify(r); }
  avviso(/"stato":\s*2\d\d/.test(e) ? 'Prova inviata: controlla la tendina delle notifiche.' : `La prova non è partita (${e}).`);
}
const spegni = () => conNotifiche(async () => { const e = N.sub.endpoint; await API.notifiche.spegni(e); await N.sub.unsubscribe(); N.sub = null; }, 'Non sono riuscito a disattivarle. Riprova.');
function riquadroNotifiche() {
  if (!N) return null;
  if (N.sub) return h('p', { class: 'vuoto notifiche' }, 'Notifiche attive. ', h('button', { disabled: occupato, onclick: () => conNotifiche(inviaProva, 'Prova non riuscita: aspetta qualche minuto e riprova.') }, 'Invia una prova'), h('button', { disabled: occupato, onclick: spegni }, 'Disattiva'));
  if (rimandate()) return h('p', { class: 'vuoto notifiche' }, 'Notifiche spente. ', h('button', { disabled: occupato, onclick: accendi }, 'Attiva'));
  return null;
}
function invitoNotifiche() {
  if (!N || N.sub || rimandate()) return null;
  return h('section', { class: 'invito' }, h('h2', {}, 'Vuoi un avviso alle 20:00?'), h('p', {}, genitore() ? 'Compiti da verificare, zaino e materiale da procurare per il giorno dopo.' : 'Lo zaino per il giorno dopo e i compiti da rivedere.'),
    h('div', { class: 'azioni' }, h('button', { class: 'primario', disabled: occupato, onclick: accendi }, occupato ? 'Un momento…' : 'Attiva le notifiche'), h('button', { onclick: () => { try { localStorage.setItem(RIMANDA, '1'); } catch { /* solo per questa volta */ } disegna(); } }, 'Non ora')));
}

/* ---------- struttura ---------- */
const SCHEDE = {
  lollo: [['Settimana', vSettimana], ['Zaino', vZaino], ['Verifiche', vVerifiche], ['Materie', vMaterie], ['Voti', vVoti]],
  genitore: [['Controllo', vControllo], ['Settimana', vSettimana], ['Verifiche', vVerifiche], ['Materie', vMaterie], ['Voti', vVoti]]
};
function disegna() {
  const sch = SCHEDE[D.ruolo]; if (!sch.some(s => s[0] === scheda)) scheda = sch[0][0];
  const y = scrollY, fuoco = document.activeElement?.getAttribute?.('aria-label');
  const aperti = new Set([...radice.querySelectorAll('details[open]>summary')].map(s => s.textContent));
  radice.replaceChildren(
    h('header', { class: 'barra' }, h('h1', {}, scheda), h('span', { class: 'chi' }, D.nome)),
    offline ? h('p', { class: 'offline' }, 'Senza rete: vedi gli ultimi dati salvati.') : '',
    h('main', {}, scheda === sch[0][0] ? [invitoNotifiche(), vPremi()] : null, sch.find(s => s[0] === scheda)[1](), D.aggiornato && scheda === sch[0][0] ? h('p', { class: 'vuoto' }, `Registro letto ${quando(D.aggiornato)}.`) : null, scheda === sch[0][0] ? riquadroNotifiche() : null),
    h('nav', { 'aria-label': 'Schede' }, sch.map(([n]) => { const c = n === 'Controllo' ? D.attivita.filter(daVerificare).length : 0; return h('button', { 'aria-current': n === scheda ? 'page' : null, onclick: () => { scheda = n; disegna(); scrollTo(0, 0); } }, n, c ? h('span', { class: 'bollo' }, String(c)) : null); })));
  radice.querySelectorAll('details>summary').forEach(s => { if (aperti.has(s.textContent)) s.parentElement.open = true; });
  scrollTo(0, y); if (fuoco) [...radice.querySelectorAll('[aria-label]')].find(e => e.getAttribute('aria-label') === fuoco)?.focus({ preventScroll: true });
}
function avviso(t) { document.querySelector('.avviso')?.remove(); const e = h('p', { class: 'avviso', role: 'status' }, t); document.body.append(e); setTimeout(() => e.remove(), 5000); }
function ingresso(t) {
  D = null;
  const c = h('input', { type: 'text', id: 'link', autocomplete: 'off' });
  radice.replaceChildren(h('header', { class: 'barra' }, h('h1', {}, 'Salesiani')), h('main', {}, h('form', { class: 'ingresso', onsubmit: e => { e.preventDefault(); API.entra(c.value) ? avvia() : avviso('Il collegamento non è completo. Copialo per intero e riprova.'); } },
    h('p', {}, t), h('label', { for: 'link' }, 'Incolla qui il tuo collegamento personale'), c, h('button', { class: 'primario' }, 'Entra'))));
}
async function aggiorna() {
  try { const n = await API.carica(); if (inCorso) return; const cambia = offline || JSON.stringify(n) !== JSON.stringify(D); D = n; offline = false; vaiRichiesta(); if (cambia) disegna(); }
  catch (e) {
    if (e.message === 'accesso') return ingresso('Questo collegamento non è valido.');
    D = D || API.copia();
    if (D) { offline = true; disegna(); }
    else radice.replaceChildren(h('main', {}, vuoto('Non riesco a leggere i dati. Controlla la connessione.'), h('button', { class: 'primario', onclick: avvia }, 'Riprova')));
  }
}
async function avvia() { if (!API.haCodice()) return ingresso('Per entrare serve il collegamento che ti ha dato papà.'); D = API.copia(); if (D) { vaiRichiesta(); disegna(); } await aggiorna(); if (D) preparaNotifiche(); }
// Toccando una notifica si apre la scheda giusta.
let richiesta = new URLSearchParams(location.search).get('scheda');
if (richiesta) history.replaceState(null, '', location.pathname);
function vaiRichiesta() { if (richiesta && SCHEDE[D.ruolo].some(s => s[0] === richiesta)) scheda = richiesta; richiesta = null; }
navigator.serviceWorker?.addEventListener('message', e => { if (!e.data?.scheda || !D) return; richiesta = e.data.scheda; document.querySelector('dialog')?.close(); vaiRichiesta(); disegna(); scrollTo(0, 0); aggiorna(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && D && !inCorso && !document.querySelector('dialog')) aggiorna(); });
setInterval(() => { if (!document.hidden && D && !inCorso && !document.querySelector('dialog')) aggiorna(); }, 60000);
window.APP = { avvia: () => { D = null; scheda = null; offline = false; return avvia(); } };
if ('serviceWorker' in navigator && window.isSecureContext && !window.DEMO) navigator.serviceWorker.register('sw.js');
avvia();
})();
