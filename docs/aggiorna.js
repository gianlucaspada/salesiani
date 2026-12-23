'use strict';
// Pagina usata dall'aggiornamento automatico nel browser del PC. Il codice resta solo in questo browser.
window.SALESIANI = (() => {
  const K = 'salesiani.registro', esito = document.getElementById('esito'), modulo = document.getElementById('modulo'), campo = document.getElementById('codice');
  const leggi = () => { try { return localStorage.getItem(K); } catch { return null; } };
  const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  async function rpc(nome, dati, codice = leggi()) {
    if (!codice) throw new Error('Codice di aggiornamento mancante in questo browser');
    const r = await fetch(`${window.CONFIG.url}/rest/v1/rpc/${nome}`, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', apikey: window.CONFIG.chiave }, body: JSON.stringify({ p_codice: codice, ...dati }) });
    const t = await r.text();
    if (!r.ok) throw new Error(t.includes('collegamento_non_valido') ? 'Codice di aggiornamento non valido' : `Errore del database: ${t.slice(0, 300)}`);
    return JSON.parse(t);
  }
  async function prova(codice) {
    try { await rpc('app_registro_elenco', {}, codice); esito.textContent = 'Collegato: l’aggiornamento può scrivere nell’app.'; modulo.hidden = true; return true; }
    catch (e) { esito.textContent = e.message + '.'; modulo.hidden = false; return false; }
  }
  modulo.addEventListener('submit', async e => {
    e.preventDefault(); const c = campo.value.trim(); campo.value = '';
    if (!/^[0-9a-f]{64}$/.test(c)) { esito.textContent = 'Il codice non è completo: sono 64 caratteri. Copialo per intero e riprova.'; return; }
    if (await prova(c)) { try { localStorage.setItem(K, c); } catch { esito.textContent = 'Questo browser non conserva il codice.'; } }
  });
  prova();
  return {
    elenco: async () => { const t = JSON.stringify(await rpc('app_registro_elenco', {})); return `${await sha(t)}|${t}`; },
    invia: async (attesa, dati) => { if (await sha(JSON.stringify(dati)) !== attesa) throw new Error('Dati copiati in modo incompleto: non ho inviato niente. Ricopia il comando.'); return rpc('app_registro_importa', { p_dati: dati }); }
  };
})();
