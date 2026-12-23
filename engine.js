(() => {
  const vault = window.ANA_VAULT;

  function normalize(text) {
    return (text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  }

  function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function resolveToken(token) {
    const now = new Date();
    if (token === "__TIME__") {
      const h = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      return `Agora são ${h}.`;
    }
    if (token === "__DATE__") {
      const d = now.toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long"
      });
      return `Hoje é ${d}.`;
    }
    return token;
  }

  function getReply(rawText) {
    const clean = normalize(rawText).replace(/\bana\b/g, " ").trim();
    if (!clean) return "Sim? Estou ouvindo.";

    for (const entry of vault.ENTRIES) {
      if (entry.keys.some((k) => clean.includes(normalize(k)))) {
        return resolveToken(pickRandom(entry.replies));
      }
    }
    return resolveToken(pickRandom(vault.FALLBACKS));
  }

  function pickNaturalVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const rules = [
      (v) => /pt-BR/i.test(v.lang) && /neural|natural|google|microsoft|francisca|yara|leticia/i.test(v.name),
      (v) => /pt-BR/i.test(v.lang),
      (v) => /^pt(-|_|$)/i.test(v.lang)
    ];
    for (const rule of rules) {
      const found = voices.find(rule);
      if (found) return found;
    }
    return voices[0] || null;
  }

  function splitChunks(text) {
    return text
      .split(/(?<=[.!?…])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function speakHumanized(text, { onLevel, onStart, onEnd }) {
    if (!("speechSynthesis" in window)) {
      onEnd?.();
      return;
    }

    window.speechSynthesis.cancel();
    const chunks = splitChunks(text);
    const voice = pickNaturalVoice();
    let rafId = null;
    let speaking = false;

    const startEnvelope = (chunkText) => {
      speaking = true;
      const startedAt = performance.now();
      const durationMs = Math.max(700, chunkText.length * 64);

      const tick = (now) => {
        if (!speaking) return;
        const p = (now - startedAt) / durationMs;
        const wave =
          Math.abs(Math.sin(now * 0.015)) * 0.55 +
          Math.abs(Math.sin(now * 0.037)) * 0.35 +
          0.1;
        const fade = p < 0.12 ? p / 0.12 : p > 0.85 ? Math.max(0, (1 - p) / 0.15) : 1;
        onLevel?.(Math.min(1, wave * fade));
        rafId = requestAnimationFrame(tick);
      };

      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    };

    const stopEnvelope = () => {
      speaking = false;
      cancelAnimationFrame(rafId);
      onLevel?.(0);
    };

    onStart?.();

    chunks.forEach((chunk, idx) => {
      const utter = new SpeechSynthesisUtterance(chunk);
      if (voice) utter.voice = voice;
      utter.lang = voice?.lang || "pt-BR";
      utter.rate = 0.99;
      utter.pitch = 1.05;

      utter.onstart = () => startEnvelope(chunk);
      utter.onboundary = () => onLevel?.(0.92);
      utter.onend = () => {
        stopEnvelope();
        if (idx === chunks.length - 1) onEnd?.();
      };
      utter.onerror = () => {
        stopEnvelope();
        if (idx === chunks.length - 1) onEnd?.();
      };

      window.speechSynthesis.speak(utter);
    });
  }

  window.ANA_ENGINE = {
    getReply,
    speakHumanized,
    securityWord: vault.SECURITY_WORD,
    wakeWord: vault.WAKE_WORD
  };
})();
