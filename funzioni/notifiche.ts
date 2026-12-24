// Salesiani – "postino" delle notifiche (Supabase Edge Function, nome: notifiche).
// Riceve dal database messaggi e destinatari, li cifra e li consegna al servizio push del telefono.
// Non contiene chiavi, non legge il database e non conserva nulla.
const testo = new TextEncoder();
const daB64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const inB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unisci = (...p: Uint8Array[]) => { const r = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length; } return r; };
const P256 = { name: "ECDH", namedCurve: "P-256" };

// Solo i servizi push dei browser: la funzione non può essere usata per chiamare altri indirizzi.
export function consentito(indirizzo: string) {
  try {
    const u = new URL(indirizzo);
    return u.protocol === "https:" && !u.port && !u.username &&
      (u.hostname === "fcm.googleapis.com" || u.hostname === "updates.push.services.mozilla.com" || u.hostname.endsWith(".push.apple.com") || u.hostname.endsWith(".notify.windows.com"));
  } catch { return false; }
}

async function deriva(sale: Uint8Array, segreto: Uint8Array, info: Uint8Array, n: number) {
  const k = await crypto.subtle.importKey("raw", segreto, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sale, info }, k, n * 8));
}

// RFC 8291: solo il telefono destinatario può leggere il messaggio.
export async function cifra(messaggio: string, p256dh: string, auth: string) {
  const suo = daB64(p256dh);
  const mie = await crypto.subtle.generateKey(P256, true, ["deriveBits"]) as CryptoKeyPair;
  const mio = new Uint8Array(await crypto.subtle.exportKey("raw", mie.publicKey));
  const pubblica = await crypto.subtle.importKey("raw", suo, P256, false, []);
  const comune = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: pubblica }, mie.privateKey, 256));
  const ikm = await deriva(daB64(auth), comune, unisci(testo.encode("WebPush: info\0"), suo, mio), 32);
  const sale = crypto.getRandomValues(new Uint8Array(16));
  const cek = await deriva(sale, ikm, testo.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await deriva(sale, ikm, testo.encode("Content-Encoding: nonce\0"), 12);
  const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const corpo = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, k, unisci(testo.encode(messaggio), new Uint8Array([2]))));
  return unisci(sale, new Uint8Array([0, 0, 16, 0, mio.length]), mio, corpo);
}

// RFC 8292: firma che identifica il mittente presso il servizio push.
export async function firma(indirizzo: string, pubblica: string, privata: string, contatto: string) {
  const p = daB64(pubblica);
  const k = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: inB64(p.slice(1, 33)), y: inB64(p.slice(33, 65)), d: privata }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const parte = (o: unknown) => inB64(testo.encode(JSON.stringify(o)));
  const t = parte({ typ: "JWT", alg: "ES256" }) + "." + parte({ aud: new URL(indirizzo).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contatto });
  const f = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, testo.encode(t)));
  return `vapid t=${t}.${inB64(f)}, k=${pubblica}`;
}

type Dispositivo = { id: number; endpoint: string; p256dh: string; auth: string };

export async function gestisci(richiesta: Request): Promise<Response> {
  if (richiesta.method !== "POST") return new Response("Postino di Salesiani attivo.");
  let d;
  try { d = await richiesta.json(); } catch { return Response.json({ errore: "dati non validi" }, { status: 400 }); }
  if (!d?.pubblica || !d?.privata || !d?.messaggio || !Array.isArray(d.dispositivi)) return Response.json({ errore: "dati mancanti" }, { status: 400 });
  const esiti = await Promise.all(d.dispositivi.slice(0, 20).map(async (x: Dispositivo) => {
    try {
      if (!consentito(x.endpoint)) return { id: x.id, stato: 400 };
      const r = await fetch(x.endpoint, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
        headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "14400", Urgency: "high", Authorization: await firma(x.endpoint, d.pubblica, d.privata, d.contatto) },
        body: await cifra(JSON.stringify(d.messaggio), x.p256dh, x.auth),
      });
      await r.body?.cancel();
      return { id: x.id, stato: r.status };
    } catch (e) { console.error("invio non riuscito", String(e)); return { id: x.id, stato: 0 }; }
  }));
  return Response.json(esiti);
}

Deno.serve(gestisci);
