(() => {
  const engine = window.ANA_ENGINE;
  const orbEl = document.getElementById("orb");
  const statusEl = document.getElementById("status");
  const replyEl = document.getElementById("reply");
  const toggleMicBtn = document.getElementById("toggle-mic");
  const stopSpeechBtn = document.getElementById("stop-speech");

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!engine.securityWord || !engine.securityWord.trim()) {
    statusEl.textContent = "Palavra de segurança fixa não configurada.";
    return;
  }

  let continuousEnabled = true;
  let recognition = null;
  let isSpeaking = false;

  function setOrbLevel(level) {
    document.documentElement.style.setProperty("--orb-level", String(Math.max(0, Math.min(1, level))));
  }

  function respond(userText) {
    const answer = engine.getReply(userText);
    replyEl.textContent = answer;

    engine.speakHumanized(answer, {
      onLevel: setOrbLevel,
      onStart: () => {
        isSpeaking = true;
        statusEl.textContent = "Ana está falando…";
      },
      onEnd: () => {
        isSpeaking = false;
        setOrbLevel(0);
        statusEl.textContent = continuousEnabled ? "Aguardando «Ana»…" : "Escuta pausada.";
      }
    });
  }

  function setupRecognition() {
    if (!SpeechRecognition) {
      statusEl.textContent = "Navegador sem suporte a escuta contínua.";
      return;
    }

    recognition = new SpeechRecognition();
    recognition.lang = "pt-BR";
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onstart = () => {
      orbEl.classList.add("listening");
      if (!isSpeaking) statusEl.textContent = "Aguardando «Ana»…";
    };

    recognition.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      if (!last || !last.isFinal) return;
      const transcript = last[0].transcript.trim();
      if (engine.wakeWord.test(transcript)) respond(transcript);
    };

    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        continuousEnabled = false;
        toggleMicBtn.textContent = "Escuta contínua: desligada";
        statusEl.textContent = "Permissão de microfone negada.";
      }
    };

    recognition.onend = () => {
      orbEl.classList.remove("listening");
      if (continuousEnabled && !isSpeaking) {
        setTimeout(() => {
          try { recognition.start(); } catch (_) {}
        }, 350);
      }
    };
  }

  function startListening() {
    if (!recognition) setupRecognition();
    if (!recognition) return;
    continuousEnabled = true;
    toggleMicBtn.textContent = "Escuta contínua: ligada";
    try { recognition.start(); } catch (_) {}
  }

  function stopListening() {
    continuousEnabled = false;
    toggleMicBtn.textContent = "Escuta contínua: desligada";
    try { recognition?.stop(); } catch (_) {}
    orbEl.classList.remove("listening");
    statusEl.textContent = "Escuta pausada.";
  }

  toggleMicBtn.addEventListener("click", () => {
    if (continuousEnabled) stopListening();
    else startListening();
  });

  stopSpeechBtn.addEventListener("click", () => {
    window.speechSynthesis?.cancel();
    isSpeaking = false;
    setOrbLevel(0);
    statusEl.textContent = continuousEnabled ? "Aguardando «Ana»…" : "Escuta pausada.";
  });

  orbEl.addEventListener("click", () => {
    if (!continuousEnabled) startListening();
    else respond("Ana, oi");
  });

  if ("speechSynthesis" in window) {
    window.speechSynthesis.onvoiceschanged = () => {};
  }

  startListening();
})();
