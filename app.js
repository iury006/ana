"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const LABELS = { idle: "Pronta.", listening: "Ouvindo…", thinking: "Pensando…", speaking: "Falando…",
                   confirm: "Aguardando sua autorização.", locked: "Bloqueada." };
  let epoch = 0, locked = true, speakOn = true, continuous = false, listening = false, pendingConfirm = null, hiddenAt = 0;
  const timers = new Set();

  /* ------------------------------------------------ interface */
  const SCREENS = ["setup", "lock", "conf", "sec"];
  const screen = name => SCREENS.forEach(s => $(s).classList.toggle("hidden", s !== name));
  const setState = s => { $("orb").dataset.s = s; $("state").textContent = LABELS[s]; };
  const busyBtn = (id, on, label) => { const b = $(id); b.disabled = on; if (label) b.textContent = label; };
  function bubble(cls) { const d = document.createElement("div"); d.className = "m " + cls; $("log").appendChild(d); return d; }
  function add(cls, text) { const d = bubble(cls); d.textContent = text; $("log").scrollTop = $("log").scrollHeight; return d; }
  function addLink(text, url) {
    const d = bubble("ana"); d.append(text + " ");
    const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "Toque aqui se não abrir";
    d.append(a); $("log").scrollTop = $("log").scrollHeight;
  }
  function say(text) { add("ana", text); speak(text.replace(/\n/g, ". ")); }

  /* ------------------------------------------------ parada total (a palavra de segurança) */
  function killAll(msg) {
    epoch++; locked = true; continuous = false; listening = false;
    timers.forEach(clearTimeout); timers.clear();                              // cancela lembretes em andamento
    try { speechSynthesis.cancel(); } catch {}
    try { rec && rec.abort(); } catch {}
    if (pendingConfirm) { pendingConfirm(false); pendingConfirm = null; }
    Vault.lock();                                                              // apaga a memória
    $("log").textContent = ""; $("t").value = ""; $("mic").classList.remove("rec");
    $("ear").setAttribute("aria-pressed", "false");
    ["s-pw", "s-pw2", "l-pw", "c-pw", "g-cur", "g-new"].forEach(i => $(i).value = "");
    setState("locked"); lockScreen(msg || "Todos os processos foram encerrados.");
    try { window.close(); } catch {}
  }
  function lockScreen(msg) {
    $("l-msg").textContent = msg || "Digite sua palavra de segurança."; $("l-err").textContent = "";
    screen("lock"); setTimeout(() => $("l-pw").focus(), 50);
  }
  async function isStopWord(text) {
    const t = text.trim();
    if (!t || t.length > 40 || t.split(/\s+/).length > 3) return false;
    for (const c of new Set([t, t.replace(/[.,;:!?…]+$/, "")])) if (await Vault.check(c)) return true;
    return false;
  }

  /* ------------------------------------------------ acesso */
  function enter() {
    locked = false; $("log").textContent = "";
    const S = Vault.state; S.notes ||= []; S.tasks ||= []; S.reminders ||= [];
    screen(null); setState("idle");
    add("ana", "Olá, criador. Estou pronta. Diga \"ajuda\" para ver o que sei fazer.");
    S.reminders.slice().forEach(arm);                                          // reativa lembretes salvos
    setTimeout(() => $("t").focus(), 50);
  }

  $("setup-form").addEventListener("submit", async e => {
    e.preventDefault(); $("s-err").textContent = "";
    const w = $("s-pw").value;
    if (w.trim().length < 6) return void ($("s-err").textContent = "Use pelo menos 6 caracteres.");
    if (w !== $("s-pw2").value) return void ($("s-err").textContent = "As palavras não são iguais.");
    busyBtn("s-go", true, "Criando…");
    try { await Vault.create(w, { notes: [], tasks: [], reminders: [] }); } finally { busyBtn("s-go", false, "Criar e entrar"); }
    ["s-pw", "s-pw2"].forEach(i => $(i).value = "");
    enter();
  });

  $("lock-form").addEventListener("submit", async e => {
    e.preventDefault(); $("l-err").textContent = "";
    const left = Vault.waitLeft();
    if (left > 0) return void ($("l-err").textContent = `Bloqueada por mais ${Math.ceil(left / 1000)}s.`);
    busyBtn("l-go", true, "Verificando…");
    let ok = false;
    try { ok = await Vault.unlock($("l-pw").value); } finally { busyBtn("l-go", false, "Desbloquear"); }
    $("l-pw").value = "";
    if (ok) return enter();
    const w = Vault.waitLeft();
    $("l-err").textContent = w > 0 ? `Muitas tentativas. Bloqueada por ${Math.ceil(w / 1000)}s.` : "Palavra incorreta.";
  });

  function confirmWord(summary) {                                              // ações destrutivas exigem a palavra
    return new Promise(res => {
      pendingConfirm = res; $("c-sum").textContent = summary; $("c-err").textContent = ""; $("c-pw").value = "";
      screen("conf"); setState("confirm"); $("c-pw").focus();
    });
  }
  const closeConfirm = ok => { const r = pendingConfirm; pendingConfirm = null; screen(null); setState("idle"); r && r(ok); };
  $("conf-form").addEventListener("submit", async e => {
    e.preventDefault(); busyBtn("c-go", true);
    const ok = await Vault.check($("c-pw").value);
    busyBtn("c-go", false);
    if (!pendingConfirm) return;
    if (ok) closeConfirm(true); else $("c-err").textContent = "Palavra incorreta.";
  });
  $("c-no").addEventListener("click", () => closeConfirm(false));

  $("cfg").addEventListener("click", () => { if (locked) return; $("g-err").textContent = ""; screen("sec"); $("g-cur").focus(); });
  $("g-no").addEventListener("click", () => screen(null));
  $("sec-form").addEventListener("submit", async e => {
    e.preventDefault(); $("g-err").textContent = "";
    const nw = $("g-new").value;
    busyBtn("g-go", true);
    try {
      if (!(await Vault.check($("g-cur").value))) return void ($("g-err").textContent = "Palavra atual incorreta.");
      if (nw.trim().length < 6) return void ($("g-err").textContent = "A nova palavra precisa de 6+ caracteres.");
      await Vault.rekey(nw);
      ["g-cur", "g-new"].forEach(i => $(i).value = ""); screen(null);
      say("Palavra de segurança trocada.");
    } finally { busyBtn("g-go", false); }
  });

  $("stop").addEventListener("click", () => killAll("Parada manual. Todos os processos foram encerrados."));
  document.addEventListener("visibilitychange", () => {                        // bloqueia sozinha após 10 min em segundo plano
    if (document.hidden) hiddenAt = Date.now();
    else if (!locked && hiddenAt && Date.now() - hiddenAt > 600000) killAll("Bloqueada por inatividade.");
  });

  /* ------------------------------------------------ voz */
  function speak(text) {
    if (!speakOn || !window.speechSynthesis || locked) return;
    const u = new SpeechSynthesisUtterance(text.replace(/[*_`#]/g, ""));
    u.lang = "pt-BR"; u.rate = 1.03;
    const vs = speechSynthesis.getVoices().filter(v => v.lang.replace("_", "-") === "pt-BR");
    u.voice = vs.find(v => /francisca|maria|luciana|google|female/i.test(v.name)) || vs[0] || null;
    u.onstart = () => { if (!locked) setState("speaking"); if (listening) try { rec.abort(); } catch {} };
    u.onend = () => {
      if (locked) return;
      if (!speechSynthesis.speaking) setState("idle");
      if (continuous && !speechSynthesis.speaking) startRec();
    };
    speechSynthesis.speak(u);
  }
  $("mute").addEventListener("click", () => {
    speakOn = !speakOn; $("mute").setAttribute("aria-pressed", speakOn); if (!speakOn) speechSynthesis.cancel();
  });

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  function startRec() { if (!rec || locked || listening) return; rec.continuous = continuous; try { rec.start(); } catch {} }
  if (SR) {
    rec = new SR(); rec.lang = "pt-BR"; rec.interimResults = false;
    rec.onstart = () => { listening = true; $("mic").classList.add("rec"); setState("listening"); };
    rec.onend = () => {
      listening = false; $("mic").classList.remove("rec");
      if (locked) return;
      if (continuous && !speechSynthesis.speaking) return void setTimeout(startRec, 300);
      if (!speechSynthesis.speaking) setState("idle");
    };
    rec.onerror = () => {};
    rec.onresult = e => { const r = e.results[e.results.length - 1]; if (r.isFinal) handleInput(r[0].transcript); };
    $("mic").addEventListener("click", () => { if (locked) return; speechSynthesis.cancel(); listening ? rec.stop() : startRec(); });
    $("ear").addEventListener("click", () => {
      if (locked) return;
      continuous = !continuous; $("ear").setAttribute("aria-pressed", continuous);
      try { rec.abort(); } catch {}
      if (continuous) setTimeout(startRec, 200);
    });
  } else { $("mic").classList.add("hidden"); $("ear").classList.add("hidden"); }
  document.addEventListener("keydown", e => { if (e.ctrlKey && e.code === "Space" && rec) { e.preventDefault(); $("mic").click(); } });

  /* ------------------------------------------------ lembretes */
  function notify(title, body) {
    try {
      if (Notification.permission !== "granted") return;
      navigator.serviceWorker.ready.then(r => r.showNotification(title, { body, icon: "icon-192.png" })).catch(() => new Notification(title, { body }));
    } catch {}
  }
  function arm(r) {
    const left = r.due - Date.now(), late = left < -60000;
    const id = setTimeout(() => {
      timers.delete(id); const S = Vault.state; if (!S || locked) return;
      S.reminders = S.reminders.filter(x => x.id !== r.id); Vault.save();
      const msg = (late ? "Lembrete atrasado: " : "Lembrete: ") + r.label;
      add("ana", "⏰ " + msg); speak(msg); notify("ANA", r.label);
    }, Math.max(0, left));
    timers.add(id);
  }

  /* ------------------------------------------------ execução dos comandos */
  const HELP = `Eu entendo comandos como:
• "que horas são" / "que dia é hoje"
• "quanto é 20% de 150", "12 vezes 7"
• "anote comprar pão", "leia minhas notas", "apague as notas"
• "adicione tarefa pagar a luz", "minhas tarefas", "conclua a tarefa 2"
• "timer de 10 minutos", "me lembre às 15:30 de reunião", "me avise daqui a 1 hora de ligar pro banco"
• "abrir youtube", "pesquise receita de bolo", "toque lofi", "como chegar em Av. Paulista"
• "silêncio" para parar de falar. A palavra de segurança encerra tudo.`;
  const JOKES = ["Por que o computador foi ao médico? Porque estava com um vírus.",
    "Qual é o café mais perigoso? O ex-presso.", "O que o zero disse para o oito? Que cinto legal!"];
  const fmtNum = v => v.toLocaleString("pt-BR", { maximumFractionDigits: 6 });

  async function exec(it) {
    const S = Vault.state, now = new Date();
    switch (it.t) {
      case "empty": return;
      case "silence": speechSynthesis.cancel(); return void add("ana", "Ok.");
      case "help": return void say(HELP);
      case "greet": { const h = now.getHours(); return void say(`${h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"}, criador. Em que posso ajudar?`); }
      case "how": return void say("Operando a 100%, criador.");
      case "thanks": return void say("Sempre às ordens.");
      case "name": return void say("Sou a ANA, sua assistente pessoal.");
      case "creator": return void say("Você, criador.");
      case "joke": return void say(JOKES[Math.floor(Math.random() * JOKES.length)]);
      case "time": { const t = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); return void say((now.getHours() % 12 === 1 ? "É " : "São ") + t + "."); }
      case "date": return void say("Hoje é " + now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + ".");
      case "calc": return void say("O resultado é " + fmtNum(it.value) + ".");
      case "calc_inf": return void say("Essa conta não tem resultado, não dá para dividir por zero.");
      case "calc_err": return void say("Não consegui entender essa conta.");

      case "note_add": S.notes.push({ t: Date.now(), text: it.text.slice(0, 2000) }); await Vault.save(); return void say("Anotado.");
      case "notes": return void say(S.notes.length ? S.notes.map((n, i) => `${i + 1}. ${n.text}`).join("\n") : "Você não tem notas.");
      case "notes_del":
        if (!S.notes.length) return void say("Você não tem notas.");
        if (!(await confirmWord("Apagar todas as notas"))) return void say("Cancelado.");
        S.notes = []; await Vault.save(); return void say("Notas apagadas.");
      case "notes_export": {
        if (!S.notes.length) return void say("Você não tem notas.");
        download("notas-ana.txt", S.notes.map(n => `[${new Date(n.t).toLocaleString("pt-BR")}] ${n.text}`).join("\n"));
        return void say("Arquivo de notas pronto para baixar.");
      }

      case "task_add": S.tasks.push({ text: it.text.slice(0, 500), done: false }); await Vault.save(); return void say("Tarefa adicionada.");
      case "tasks": return void say(S.tasks.length ? S.tasks.map((k, i) => `${i + 1}. ${k.done ? "✓" : "○"} ${k.text}`).join("\n") : "Nenhuma tarefa na lista.");
      case "task_done": {
        const k = S.tasks[it.n - 1]; if (!k) return void say(`Não existe a tarefa ${it.n}.`);
        k.done = true; await Vault.save(); return void say(`Tarefa ${it.n} concluída.`);
      }
      case "tasks_del":
        if (!S.tasks.length) return void say("Nenhuma tarefa na lista.");
        if (!(await confirmWord("Apagar todas as tarefas"))) return void say("Cancelado.");
        S.tasks = []; await Vault.save(); return void say("Tarefas apagadas.");

      case "timer": {
        if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission();
        const r = { id: Date.now() + Math.random(), due: it.due, label: it.label };
        S.reminders.push(r); await Vault.save(); arm(r);
        return void say(`Combinado. Aviso ${it.when}: ${it.label}.`);
      }
      case "timer_notime": return void say("Quando devo avisar? Diga, por exemplo: daqui a 10 minutos, ou às 15:30.");
      case "timer_toolong": return void say("Consigo agendar até 48 horas.");

      case "open": case "search": {
        const what = it.t === "open" ? it.name : "a busca no " + it.label;
        say(it.t === "open" ? `Abrindo ${what}.` : `Pesquisando no ${it.label}.`);
        addLink("", it.url); window.open(it.url, "_blank", "noopener,noreferrer"); return;
      }
      case "open_unknown": return void say(`Não conheço "${it.name}". Diga o endereço completo ou "pesquise ${it.name}".`);
      default: return void say('Não entendi. Sou uma assistente de comandos. Diga "ajuda" para ver o que sei fazer.');
    }
  }
  function download(name, text) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  async function handleInput(raw) {
    const text = String(raw).trim(); if (!text || locked) return;
    $("t").value = "";
    if (await isStopWord(text)) return killAll("Palavra de segurança recebida. Todos os processos foram encerrados.");
    if (locked) return;
    speechSynthesis.cancel(); add("you", text);
    const my = epoch;
    try { await exec(Engine.parse(text)); }
    catch (e) { if (my === epoch) say("Tive um problema: " + e.message); }
    if (my === epoch && !speechSynthesis.speaking && !pendingConfirm) setState("idle");
  }
  $("f").addEventListener("submit", e => { e.preventDefault(); handleInput($("t").value); });

  /* ------------------------------------------------ início */
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  setState("locked");
  if (Vault.exists()) lockScreen(); else screen("setup");
})();
