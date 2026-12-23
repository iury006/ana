"use strict";
/* Cofre da ANA: a palavra de segurança deriva uma chave (PBKDF2 310k) que cifra tudo (AES-GCM).
   A palavra NÃO é guardada em lugar nenhum. Sem ela, os dados (inclusive a chave da API) são ilegíveis. */
const Vault = (() => {
  const KEY = "ana_vault_v1", FAIL = "ana_fail_v1", ITER = 310000;
  const te = new TextEncoder(), td = new TextDecoder();
  let key = null, salt = null, iter = ITER, state = null, chain = Promise.resolve();

  const norm = w => String(w).normalize("NFKC").trim().toUpperCase();
  const b64 = buf => { const a = new Uint8Array(buf); let s = ""; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const derive = async (w, s, it) => {
    const m = await crypto.subtle.importKey("raw", te.encode(norm(w)), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: s, iterations: it, hash: "SHA-256" }, m,
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  };
  const seal = async (k, obj) => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, te.encode(JSON.stringify(obj)));
    return { iv: b64(iv), data: b64(ct) };
  };
  const open = async (k, rec) => JSON.parse(td.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(rec.iv) }, k, unb64(rec.data))));
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const fails = () => { try { return JSON.parse(localStorage.getItem(FAIL)) || { n: 0, until: 0 }; } catch { return { n: 0, until: 0 }; } };

  async function persist() {
    if (!key) return;
    const rec = await seal(key, state);
    localStorage.setItem(KEY, JSON.stringify({ v: 1, salt: b64(salt), iter, ...rec }));
  }

  return {
    exists: () => !!load(),
    unlocked: () => !!key,
    get state() { return state; },
    waitLeft: () => Math.max(0, fails().until - Date.now()),

    async create(word, initial) {
      salt = crypto.getRandomValues(new Uint8Array(16)); iter = ITER;
      key = await derive(word, salt, iter); state = initial;
      localStorage.removeItem(FAIL);
      await persist();
    },
    async unlock(word) {
      if (this.waitLeft() > 0) return false;
      const rec = load(); if (!rec) return false;
      try {
        const s = unb64(rec.salt), k = await derive(word, s, rec.iter), st = await open(k, rec);
        key = k; salt = s; iter = rec.iter; state = st;
        localStorage.removeItem(FAIL);
        return true;
      } catch {
        const f = fails(); f.n++;
        if (f.n >= 5) f.until = Date.now() + Math.min(3600000, 30000 * 2 ** (f.n - 5));
        localStorage.setItem(FAIL, JSON.stringify(f));
        return false;
      }
    },
    /* Confere a palavra sem mexer no estado (usado em confirmações e na palavra de parada). */
    async check(word) {
      const rec = load(); if (!rec) return false;
      try { await open(await derive(word, unb64(rec.salt), rec.iter), rec); return true; } catch { return false; }
    },
    save() { chain = chain.then(persist, persist); return chain; },
    async rekey(newWord) {
      salt = crypto.getRandomValues(new Uint8Array(16)); iter = ITER;
      key = await derive(newWord, salt, iter);
      await persist();
    },
    lock() { key = null; salt = null; state = null; },
  };
})();
if (typeof module !== "undefined") module.exports = Vault;
