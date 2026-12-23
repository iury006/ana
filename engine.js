"use strict";
/* Motor de comandos da ANA: entende pedidos em português por regras (sem IA, sem internet).
   Engine.parse(texto, agora) devolve uma "intenção"; o app.js executa. */
const Engine = (() => {
  const strip = s => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const norm = s => strip(s).replace(/[¿¡!?;]/g, " ").replace(/\s+/g, " ").replace(/[.\s]+$/, "").trim();
  const PREFIX = /^(ana|ol[aá] ana|oi ana|ei ana|ok ana|por favor|pode|poderia|voc[eê] (?:pode|poderia)|quero que voc[eê]|preciso que voc[eê]|eu quero|eu queria|queria|gostaria de)\b[\s,:-]*/i;

  const SITES = {
    youtube: "https://www.youtube.com", google: "https://www.google.com", gmail: "https://mail.google.com",
    whatsapp: "https://web.whatsapp.com", instagram: "https://www.instagram.com", facebook: "https://www.facebook.com",
    twitter: "https://x.com", github: "https://github.com", mapas: "https://maps.google.com", maps: "https://maps.google.com",
    netflix: "https://www.netflix.com", spotify: "https://open.spotify.com", wikipedia: "https://pt.wikipedia.org",
    drive: "https://drive.google.com", agenda: "https://calendar.google.com", calendario: "https://calendar.google.com",
    tradutor: "https://translate.google.com", linkedin: "https://www.linkedin.com", amazon: "https://www.amazon.com.br",
    "mercado livre": "https://www.mercadolivre.com.br", claude: "https://claude.ai", tiktok: "https://www.tiktok.com",
    outlook: "https://outlook.live.com", telegram: "https://web.telegram.org",
  };
  const NAMES = { x: "twitter" };

  /* ---------- calculadora (parser próprio, sem eval) ---------- */
  function evalExpr(src) {
    const s = src.replace(/,/g, ".").replace(/\s+/g, ""); let i = 0;
    const bad = () => { throw new Error("expr"); };
    const num = () => { const m = /^\d+(\.\d+)?/.exec(s.slice(i)); if (!m) bad(); i += m[0].length; return parseFloat(m[0]); };
    const atom = () => {
      if (s[i] === "(") { i++; const v = expr(); if (s[i] !== ")") bad(); i++; return v; }
      if (s.startsWith("sqrt(", i)) { i += 5; const v = expr(); if (s[i] !== ")") bad(); i++; return Math.sqrt(v); }
      if (s[i] === "-") { i++; return -atom(); }
      return num();
    };
    const pow = () => { const b = atom(); if (s[i] === "^") { i++; return b ** pow(); } return b; };
    const term = () => { let v = pow(); while (s[i] === "*" || s[i] === "/") { const o = s[i++], r = pow(); v = o === "*" ? v * r : v / r; } return v; };
    const expr = () => { let v = term(); while (s[i] === "+" || s[i] === "-") { const o = s[i++], r = term(); v = o === "+" ? v + r : v - r; } return v; };
    const v = expr(); if (i !== s.length) bad(); return v;
  }
  function prepCalc(e) {
    return e
      .replace(/(\d+(?:[.,]\d+)?)\s*(?:%|por cento)\s*de\s*(\d+(?:[.,]\d+)?)/g, "($1/100*$2)")
      .replace(/raiz quadrada de\s*(\d+(?:[.,]\d+)?)/g, "sqrt($1)")
      .replace(/\belevado a\s*/g, "^").replace(/ao quadrado/g, "^2").replace(/ao cubo/g, "^3")
      .replace(/\bmais\b/g, "+").replace(/\bmenos\b/g, "-")
      .replace(/\b(vezes|multiplicado por)\b/g, "*").replace(/\b(dividido por|dividido|sobre)\b/g, "/")
      .replace(/(\d)\s*x\s*(\d)/g, "$1*$2");
  }

  /* ---------- tempo ---------- */
  const NUMW = "um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|vinte|trinta|quarenta|cinquenta|sessenta|meia|meio";
  const DUR_SRC = `(\\d+(?:[.,]\\d+)?|\\b(?:${NUMW})\\b)\\s*(segundos?|seg|minutos?|min|horas?|hs?)\\b`;
  const WORDS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
    quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, meia: .5, meio: .5 };
  const TRIG = /\b(timer|cron[oô]metro|temporizador|alarme|lembrete|lembr[ae]r?|avis[ae]r?|acord[ae]r?|cham[ae]r?|despert[ae]r?)\b/i;

  function durationMs(body) {
    let b = strip(body).replace(/(\d+)\s*h\s*(\d{1,2})\b/g, "$1 horas $2 minutos");
    let ms = 0, found = false;
    for (const m of b.matchAll(new RegExp(DUR_SRC, "g"))) {
      const v = /^\d/.test(m[1]) ? parseFloat(m[1].replace(",", ".")) : WORDS[m[1]];
      const u = m[2][0] === "s" ? 1000 : m[2].startsWith("min") || m[2] === "m" ? 60000 : 3600000;
      ms += v * u; found = true;
    }
    if (/\bhoras? e meia\b/.test(b)) ms += 1800000;
    return found ? ms : 0;
  }
  function clockMs(body, now) {
    const m = /(?:^|\s)[aà]s\s+(\d{1,2})(?:\s*(?::|h)\s*(\d{2}))?(?!\d)/i.exec(body) || /(?:^|\s)(\d{1,2})\s*h\s*(\d{2})?(?!\d)/i.exec(body);
    if (!m) return 0;
    const H = +m[1], M = +(m[2] || 0); if (H > 23 || M > 59) return 0;
    const d = new Date(now); d.setHours(H, M, 0, 0);
    if (/amanh[aã]/i.test(body)) d.setDate(d.getDate() + 1);
    if (d <= now) d.setDate(d.getDate() + 1);
    return d - now;
  }
  function labelOf(body, timerLike) {
    let s = body.replace(/(\d+)\s*h\s*(\d{1,2})\b/gi, " ").replace(new RegExp(DUR_SRC, "gi"), " ")
      .replace(/\bhoras? e meia\b|\be meia\b|\be meio\b/gi, " ")
      .replace(/(?:^|\s)[aà]s\s+\d{1,2}(?:\s*(?::|h)\s*\d{2})?\b(?:\s*horas?)?/gi, " ")
      .replace(/\bamanh[aã]\b/gi, " ")
      .replace(/\b(daqui a|daqui|dentro de|em)\b/gi, " ")
      .replace(/\b(me\s+)?(timer|cron[oô]metro|temporizador|alarme|lembrete|lembr[ae]r?|avis[ae]r?|acord[ae]r?|cham[ae]r?|despert[ae]r?)(-me)?\b/gi, " ")
      .replace(/\b(ana|por favor)\b/gi, " ").replace(/\s+/g, " ").trim()
      .replace(/^(de|do|da|para|pra|que)(\s+|$)/i, "").replace(/[\s,.;:-]+$/, "").trim();
    return s || (timerLike ? "Timer" : "Lembrete");
  }
  function human(ms) {
    const t = Math.round(ms / 1000), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60, p = [];
    if (h) p.push(h + (h > 1 ? " horas" : " hora")); if (m) p.push(m + " min"); if (s && !h) p.push(s + " s");
    return p.join(" e ") || "0 s";
  }

  /* ---------- interpretador ---------- */
  function parse(text, now = new Date()) {
    let body = String(text).trim();
    for (let k = 0; k < 3; k++) body = body.replace(PREFIX, "");
    const n = norm(body);
    if (!n) return { t: "empty" };
    const has = re => re.test(n);

    if (has(/^(silencio|cala|pare de falar|para de falar|fique quieta|chega)/)) return { t: "silence" };
    if (has(/^(ajuda|help|o que (voce )?(faz|sabe fazer|pode fazer)|quais (sao )?(os )?(seus )?comandos|comandos)$/)) return { t: "help" };

    // apagar (pede a palavra)
    if (has(/\b(apague|apaga|limpe|limpa|delete|exclua|remova|apagar|limpar)\b.*\b(notas|anotacoes)\b/)) return { t: "notes_del" };
    if (has(/\b(apague|apaga|limpe|limpa|delete|exclua|remova|apagar|limpar)\b.*\btarefas\b/)) return { t: "tasks_del" };

    // notas
    let m = /^(?:anot[ea]r?|salv[ae]r?|guard[ae]r?|registr[ae]r?)\s+(?:(?:uma\s+)?nota\s*(?:que|de|:)?\s*|isso\s*:?\s*|que\s+)?(.+)$/i.exec(body)
         || /^nota\s*:\s*(.+)$/i.exec(body);
    if (m && !/^(salv[ae]r?|guard[ae]r?)\s+(o\s+)?arquivo/i.test(body)) return { t: "note_add", text: m[1].trim() };
    if (has(/\b(exportar|baixar|exporte|baixe)\b.*\b(notas|anotacoes)\b/)) return { t: "notes_export" };
    if (has(/^(minhas |as |todas as )?(notas|anotacoes)$/) || has(/\b(le|ler|leia|mostre|mostra|mostrar|liste|listar|ver|quais|abra)\b.*\b(notas|anotacoes)\b/)) return { t: "notes" };

    // tarefas
    m = /^(?:adicion[ea]r?|cri[ea]r?|nov[ao]|colo(?:que|car)|po(?:e|nha|r)|inclu[ai]r?)\s+(?:(?:uma|um|na lista)\s+)?(?:tarefa|to-?do|item)(?:\s+na\s+lista)?\s*:?\s*(?:de |para |que )?(.+)$/i.exec(body);
    if (m) return { t: "task_add", text: m[1].trim() };
    m = /\b(?:conclu[ai]r?|termin[ae]r?|marque|marcar|risque|complete|finaliz[ae]r?)\b.*\btarefa\s+(?:n[uú]mero\s+)?(\d+)/i.exec(body) || /\btarefa\s+(\d+)\s+(?:conclu[ií]da|feita|pronta)/i.exec(body);
    if (m) return { t: "task_done", n: +m[1] };
    if (has(/\b(tarefas|pendencias|lista de tarefas|o que (tenho|falta) (para )?fazer)\b/)) return { t: "tasks" };

    // timers e lembretes
    if (TRIG.test(body)) {
      const timerLike = /timer|cronometro|temporizador/.test(n);
      let ms = durationMs(body), abs = false;
      if (!ms) { ms = clockMs(body, now); abs = !!ms; }
      if (!ms) return { t: "timer_notime", label: labelOf(body, timerLike) };
      if (ms > 48 * 3600000) return { t: "timer_toolong" };
      return { t: "timer", ms, due: now.getTime() + ms, label: labelOf(body, timerLike),
               when: abs ? "às " + new Date(now.getTime() + ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "daqui a " + human(ms) };
    }

    // trajeto / pesquisa / abrir
    m = /^(?:como chegar (?:em|a|ao|na|no)|rota (?:para|ate)|tracar rota (?:para|ate)|onde fica)\s+(.+)$/.exec(n);
    if (m) { const q = encodeURIComponent(body.replace(/^.*?\b(?:em|a|ao|na|no|para|ate|fica)\s+/i, "")); return { t: "search", label: "trajeto/local", url: "https://www.google.com/maps/dir/?api=1&destination=" + q }; }
    m = /^(?:toqu[ea]|tocar|coloqu[ea]|colocar|ponha|p[oõ]e|ouvir|ou[cç]a|assistir|assista)\s+(.+)$/i.exec(body);
    if (m) return { t: "search", label: "YouTube", url: "https://www.youtube.com/results?search_query=" + encodeURIComponent(m[1].replace(/^(a |o |um |uma )/i, "")) };
    m = /^(?:pesquis[ae]r?|procur[ae]r?|busc[ae]r?|googl[ae]r?)\s+(.+)$/i.exec(body);
    if (m) {
      let q = m[1].trim(), where = "Google", base = "https://www.google.com/search?q=";
      const w = /\s+(?:no|na)\s+(youtube|maps|mapa|wikipedia|google)\s*$/i.exec(q);
      if (w) {
        q = q.slice(0, w.index).trim(); const k = w[1].toLowerCase();
        if (k === "youtube") { where = "YouTube"; base = "https://www.youtube.com/results?search_query="; }
        else if (k === "maps" || k === "mapa") { where = "Maps"; base = "https://www.google.com/maps/search/"; }
        else if (k === "wikipedia") { where = "Wikipédia"; base = "https://pt.wikipedia.org/w/index.php?search="; }
      }
      return { t: "search", label: where, url: base + encodeURIComponent(q.replace(/^(sobre|por)\s+/i, "")) };
    }
    m = /^(?:abr[ai]r?|abra|ir para|v[aá] para|vai para|entre em|acess[ae]r?|acesse)\s+(?:o |a |no |na |ao |à )?(.+)$/i.exec(body);
    if (m) {
      const name = strip(m[1]).replace(/\b(web|site|app|aplicativo)\b/g, "").replace(/\s+/g, " ").trim();
      const key = NAMES[name] || Object.keys(SITES).find(k => name === k || name.startsWith(k + " ") || name.includes(k));
      if (key) return { t: "open", name: key, url: SITES[key] };
      if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(m[1].trim())) return { t: "open", name: m[1].trim(), url: "https://" + m[1].trim() };
      return { t: "open_unknown", name: m[1].trim() };
    }

    // calculadora
    const ct = /^(?:quanto (?:e|eh|da|vale|fica|sera|que e)|calcul[ae]r?|conta de|resultado de)\s+(.+)$/.exec(n);
    const looksMath = /^[\d\s+\-*/x().,%^]+$/.test(n) && /\d/.test(n) && /[+\-*/x^%]/.test(n);
    if (ct || looksMath || /raiz quadrada de/.test(n)) {
      const e = prepCalc(ct ? ct[1] : n);
      if (/[^0-9+\-*/^().,\s]|sqrt/.test(e.replace(/sqrt\(/g, ""))) return { t: "unknown" };
      try { const v = evalExpr(e); return isFinite(v) ? { t: "calc", value: v } : { t: "calc_inf" }; } catch { return { t: "calc_err" }; }
    }

    // hora / data
    if (has(/\b(que horas|que hora|horas sao|hora atual|hora agora|me diga a hora)\b/)) return { t: "time" };
    if (has(/\b(que dia|qual (e )?(a )?data|data de hoje|dia da semana|que data|hoje e que dia)\b/)) return { t: "date" };

    // conversa básica
    if (has(/^(oi|ola|ei|e ai|fala|salve|opa|bom dia|boa tarde|boa noite|hey|hello)\b/)) return { t: "greet" };
    if (has(/\b(tudo bem|como (voce )?(esta|vai)|como vc esta)\b/)) return { t: "how" };
    if (has(/\b(obrigad[oa]|valeu|brigad[oa])\b/)) return { t: "thanks" };
    if (has(/\b(quem (e voce|e vc|voce e)|qual (e )?(o )?seu nome|como (voce )?se chama)\b/)) return { t: "name" };
    if (has(/\b(quem (te )?(criou|fez|programou)|quem e seu criador)\b/)) return { t: "creator" };
    if (has(/\bpiada\b/)) return { t: "joke" };
    return { t: "unknown" };
  }
  return { parse, evalExpr, human, SITES };
})();
if (typeof module !== "undefined") module.exports = Engine;
