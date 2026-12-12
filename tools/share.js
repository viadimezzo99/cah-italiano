// Condividere la combinazione: la carta nera con la risposta in arancione e il logo dell'app, come immagine 4:5 (1080x1350) da mandare
// dove si vuole. L'immagine è sempre scura, in qualsiasi tema, e senza altre scritte: solo la carta e l'icona.
// L'invio passa dal menu di condivisione di Android (AndroidBridge.shareImage), dal browser (navigator.share) o, in mancanza, scarica il file.
// Le combinazioni vincenti della partita si ricordano in `wins` (una per turno) e si sfogliano da "Partita in corso → Combinazioni vincenti"
// e dalla schermata finale. Gli script della pagina condividono lo stesso spazio di nomi (vedi tools/build_web.py).

const SHARE_W = 1080, SHARE_H = 1350;
const SHARE_ORANGE = "#f08a5d";
const SHARE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.8 15.7 6.2M8.3 13.2l7.4 4.6"/></svg>';

/** @typedef {{round: number, text: string, whites: string[], who: string}} WinCombo */
/** Le combinazioni vincenti della partita in corso, dalla più vecchia.
 * @type {WinCombo[]} */
let wins = [];
let sharing = false;

/**
 * Ricorda la combinazione vincente del turno (una sola volta per turno). Se il turno è più basso dell'ultimo ricordato è un'altra partita
 * (stessa stanza online): si riparte da capo.
 * @param {any} s stato pubblico della partita
 * @param {string} who nome di chi ha vinto il turno
 */
function recordWin(s, who) {
  if (!s || !s.black || !s.winnerCards?.length) return;
  const last = wins[wins.length - 1];
  if (last && last.round > s.round) wins = [];
  if (wins.some((w) => w.round === s.round)) return;
  wins.push({ round: s.round, text: s.black.text, whites: [...s.winnerCards], who });
}

/** @typedef {{v: string, hl: boolean}} SharePiece */
/** @typedef {{br: true} | {pieces: SharePiece[]}} ShareToken */

/**
 * La frase compilata come una fila di "parole" (pezzi attaccati: virgolette, parola e punto stanno insieme) e di a capo.
 * Le risposte sono evidenziate (`hl`).
 * @param {string} blackText testo della carta nera
 * @param {string[]} whites risposte
 * @returns {ShareToken[]}
 */
function shareTokens(blackText, whites) {
  const runs = fillSentence(blackText, whites).map((x) => ({ v: x.t === "slot" ? "____" : x.v, hl: x.t === "word" }));
  // Come sulla carta: la virgoletta che apre e la punteggiatura che segue stanno con la risposta, mai da sole a inizio o fine riga.
  runs.forEach((r, i) => {
    if (!r.hl) return;
    const prev = runs[i - 1], next = runs[i + 1];
    if (prev && !prev.hl && /[«“]$/.test(prev.v)) { r.v = prev.v.slice(-1) + r.v; prev.v = prev.v.slice(0, -1); }
    if (next && !next.hl) { const m = next.v.match(/^[.,;:!?»”]+/); if (m) { r.v += m[0]; next.v = next.v.slice(m[0].length); } }
  });
  /** @type {ShareToken[]} */
  const out = [];
  /** @type {{pieces: SharePiece[]}|null} */
  let cur = null;
  const flush = () => { if (cur) { out.push(cur); cur = null; } };
  for (const r of runs) {
    for (const part of r.v.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { flush(); if (part.includes("\n") && !(out.length && "br" in out[out.length - 1])) out.push({ br: true }); continue; }
      if (!cur) cur = { pieces: [] };
      cur.pieces.push({ v: part, hl: r.hl });
    }
  }
  flush();
  // Una frase che inizia con la risposta è una frase: la prima lettera è maiuscola ("il labrador" → "Il labrador").
  const first = out.find((t) => "pieces" in t);
  if (first && "pieces" in first) first.pieces[0].v = first.pieces[0].v.replace(/^(\P{L}*)(\p{Ll})/u, (m, a, c) => a + c.toUpperCase());
  return out;
}

/**
 * Il corpo più grande (fino a 100 px) con cui la frase sta nella carta: corta = grande, lunga = più piccola. Mai tagliata.
 * @param {CanvasRenderingContext2D} g
 * @param {ShareToken[]} tokens
 * @param {string} family
 * @param {number} maxW
 * @param {number} maxH
 */
function shareFit(g, tokens, family, maxW, maxH) {
  /** @type {{fs: number, lh: number, space: number, lines: {pieces: SharePiece[]}[][]}} */
  let best = { fs: 34, lh: 41, space: 0, lines: [] };
  for (let fs = 100; fs >= 34; fs -= 2) {
    g.font = `500 ${fs}px ${family}`;
    const lh = Math.round(fs * 1.2), space = g.measureText(" ").width;
    /** @type {{pieces: SharePiece[]}[][]} */
    const lines = [[]];
    let x = 0, fits = true;
    for (const t of tokens) {
      if ("br" in t) { lines.push([]); x = 0; continue; }
      const w = t.pieces.reduce((a, p) => a + g.measureText(p.v).width, 0);
      if (w > maxW) fits = false;
      let line = lines[lines.length - 1];
      if (line.length && x + space + w > maxW) { line = []; lines.push(line); x = 0; }
      x += (line.length ? space : 0) + w;
      line.push(t);
    }
    best = { fs, lh, space, lines };
    if (fits && lines.length * lh <= maxH) return best;
  }
  return best;   // anche al corpo minimo non entra: si disegna comunque, il bordo della carta taglia
}

/**
 * @param {CanvasRenderingContext2D} g
 * @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r
 */
function shareRound(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Il carattere delle carte scelto nelle impostazioni; l'attesa è breve (senza rete resta quello di sistema).
async function shareFont() {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--card-font").trim() || '"Bricolage Grotesque", system-ui, sans-serif';
  try {
    await Promise.race([document.fonts.load(`500 80px ${family}`).then(() => document.fonts.ready), new Promise((r) => setTimeout(r, 2000))]);
  } catch { /* si usa quello che c'è */ }
  return family;
}

/** @param {string} src @returns {Promise<HTMLImageElement|null>} */
function shareImageFrom(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Disegna l'immagine: fondo scuro, carta nera con la frase e l'icona dell'app sotto.
 * @param {WinCombo} combo
 * @returns {Promise<HTMLCanvasElement>}
 */
async function shareRender(combo) {
  const family = await shareFont();
  const cv = document.createElement("canvas");
  cv.width = SHARE_W; cv.height = SHARE_H;
  const g = cv.getContext("2d");
  // Fondo: nero caldo, alone arancione in alto e puntini, come la pagina.
  g.fillStyle = "#14120f"; g.fillRect(0, 0, SHARE_W, SHARE_H);
  const glow = g.createRadialGradient(540, -80, 0, 540, -80, 760);
  glow.addColorStop(0, "rgba(240,138,93,.22)"); glow.addColorStop(1, "rgba(240,138,93,0)");
  g.fillStyle = glow; g.fillRect(0, 0, SHARE_W, SHARE_H);
  g.fillStyle = "rgba(236,229,214,.07)";
  for (let y = 0; y < SHARE_H; y += 34) for (let x = 0; x < SHARE_W; x += 34) g.fillRect(x, y, 3, 3);
  // Carta nera 5:7 (690x966), icona (160, la sua misura vera) e un po' d'aria: il tutto centrato in verticale.
  const cw = 690, ch = 966, ic = 160, gap = 54;
  const cx = (SHARE_W - cw) / 2, cy = Math.round((SHARE_H - (ch + gap + ic)) / 2);
  g.save();
  g.shadowColor = "rgba(0,0,0,.8)"; g.shadowBlur = 80; g.shadowOffsetY = 40;
  g.fillStyle = "#111"; shareRound(g, cx, cy, cw, ch, 34); g.fill();
  g.restore();
  g.save();
  shareRound(g, cx, cy, cw, ch, 34); g.clip();
  g.fillStyle = "rgba(255,255,255,.07)";   // grana da carta
  for (let y = cy; y < cy + ch; y += 8) for (let x = cx; x < cx + cw; x += 8) g.fillRect(x, y, 2, 2);
  g.restore();
  g.strokeStyle = "rgba(255,255,255,.09)"; g.lineWidth = 2; shareRound(g, cx + 1, cy + 1, cw - 2, ch - 2, 33); g.stroke();
  // La frase.
  const padX = 62, padY = 72;
  const fit = shareFit(g, shareTokens(combo.text, combo.whites), family, cw - padX * 2, ch - padY * 2);
  g.font = `500 ${fit.fs}px ${family}`;
  g.textBaseline = "middle";
  // Una frase corta non resta appesa in alto: scende un po' (quanto lo spazio avanzato, per quattro decimi). Una lunga occupa tutta la carta e non si sposta.
  const drop = Math.max(0, Math.round((ch - padY * 2 - fit.lines.length * fit.lh) * 0.4));
  fit.lines.forEach((line, i) => {
    let x = cx + padX;
    const y = cy + padY + drop + i * fit.lh + fit.lh / 2;
    line.forEach((word, wi) => {
      if (wi) x += fit.space;
      for (const p of word.pieces) {
        g.fillStyle = p.hl ? SHARE_ORANGE : "#fff";
        g.fillText(p.v, x, y);
        x += g.measureText(p.v).width;
      }
    });
  });
  // L'icona dell'app, sola.
  const icon = await shareImageFrom(APP_ICON);
  if (icon) {
    const ix = (SHARE_W - ic) / 2, iy = cy + ch + gap;
    g.save(); shareRound(g, ix, iy, ic, ic, 26); g.clip(); g.drawImage(icon, ix, iy, ic, ic); g.restore();
  }
  return cv;
}

/** @param {Blob} blob @returns {Promise<string>} il contenuto in base64, senza intestazione */
function shareBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(",")[1] ?? "");
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

/**
 * Manda l'immagine: menu di condivisione di Android, condivisione del browser, o file scaricato.
 * @param {HTMLCanvasElement} cv
 * @param {string} name nome del file
 * @returns {Promise<"android"|"share"|"cancel"|"download">}
 */
async function shareDeliver(cv, name) {
  /** @type {Blob|null} */
  const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
  if (!blob) throw new Error("immagine vuota");
  const bridge = window.AndroidBridge;
  if (bridge && typeof bridge.shareImage === "function") {
    bridge.shareImage(await shareBase64(blob), name);
    return "android";
  }
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "Cards Against Humanity" }); return "share"; }
    catch (e) { if (e && /** @type {any} */ (e).name === "AbortError") return "cancel"; }   // altri errori: si scarica
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  return "download";
}

/** Crea l'immagine della combinazione e la manda. @param {WinCombo} combo */
async function shareCombo(combo) {
  if (sharing) return;
  sharing = true;
  try {
    const cv = await shareRender(combo);
    const how = await shareDeliver(cv, `cah-combinazione-${combo.round}.png`);
    if (how !== "cancel") bumpStat("sh");   // conta per l'obiettivo «Esibizionista»
    if (how === "download") toast("Immagine salvata nei download.", "ok");
  } catch {
    toast("Non riesco a creare l'immagine.", "err");
  } finally {
    sharing = false;
  }
}

/** La frase di una combinazione, con le risposte in arancione (elenco e anteprime). @param {WinCombo} w */
function winSentence(w) {
  /** @type {(string|Node)[]} */
  const nodes = [];
  for (const t of shareTokens(w.text, w.whites)) {
    if ("br" in t) { nodes.push(el("br")); continue; }
    if (nodes.length && !(nodes[nodes.length - 1] instanceof HTMLBRElement)) nodes.push(" ");
    t.pieces.forEach((p) => nodes.push(p.hl ? el("span", { class: "wi-hl" }, p.v) : p.v));
  }
  return nodes;
}

/** Il pulsante "Condividi" con la sua icona. @param {WinCombo} w @param {string} [cls] */
function shareButton(w, cls = "") {
  return el("button", { type: "button", class: `share-btn ${cls}`.trim(), "aria-label": `Condividi la combinazione del turno ${w.round}`, onclick: () => shareCombo(w) },
    svgNode(SHARE_SVG), el("span", {}, "Condividi"));
}

// Foglio con le combinazioni vincenti della partita, dalla più recente: ognuna si condivide da sola.
function openWinners() {
  let bg;
  const close = () => closeSheet(bg);
  const list = el("div", { class: "wins", role: "list" },
    [...wins].reverse().map((w) => el("div", { class: "win-item", role: "listitem" },
      el("div", { class: "wi-text" }, ...winSentence(w)),
      el("div", { class: "wi-foot" }, el("span", { class: "wi-meta" }, `Turno ${w.round} · ${w.who}`), shareButton(w)))));
  bg = openSheet({ title: "Combinazioni vincenti", body: [wins.length ? list : el("p", { class: "hidden-msg" }, "Ancora nessuna: la prima arriva a fine turno.")],
    actions: [primaryBtn("Chiudi", close)] });
}
