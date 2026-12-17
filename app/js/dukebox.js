/* DukeBox — jukebox logic: title deck, push buttons, queue, record changer, music source (MEGA or local), light show. */
(() => {
  "use strict";

  const CFG = Object.assign({
    megaFolder: "", audioBase: "audio/", audioExt: ".m4a", maxQueue: 12, maxPlaySeconds: 0,
    attractAfterSeconds: 45, clearSelectionAfterSeconds: 8, musicVolume: 0.9, effectsVolume: 0.35,
    adminHoldSeconds: 3, hideCursor: false
  }, window.DUKEBOX_CONFIG || {});
  // Staff-panel changes survive a reload on this machine.
  try { Object.assign(CFG, JSON.parse(localStorage.getItem("dukebox.staff") || "{}")); } catch (e) {}
  const saveStaff = () => localStorage.setItem("dukebox.staff", JSON.stringify({
    musicVolume: CFG.musicVolume, effectsVolume: CFG.effectsVolume }));

  const TRACKS = window.DUKEBOX_TRACKS || [];
  const LETTERS = "ABCDEFGHJKLMNPQRSTUV".split("");
  const NUMBERS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
  const byCode = new Map(TRACKS.map((t, i) => [t.code, Object.assign(t, { index: i })]));

  const $ = (s) => document.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const fmt = (s) => { if (!isFinite(s)) return "--:--"; s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  const lastName = (t) => t.short.split(" ").slice(-1)[0];

  /* ------------------------------------------------------------ stage fit */
  const stage = $("#stage");
  function fit() { stage.style.transform = `translate(-50%, -50%) scale(${Math.min(innerWidth / 1920, innerHeight / 1080)})`; }
  addEventListener("resize", fit); fit();
  if (CFG.hideCursor) document.body.classList.add("hide-cursor");
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("gesturestart", (e) => e.preventDefault());

  /* ------------------------------------------------------------ sound effects (synthesised, no files) */
  let ac = null, analyser = null, sfxGain = null;
  function audioCtx() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
      sfxGain = ac.createGain(); sfxGain.gain.value = CFG.effectsVolume; sfxGain.connect(ac.destination);
    }
    if (ac.state === "suspended") ac.resume().catch(() => {});
    return ac;
  }
  const sfxOn = () => audioCtx() && ac.state === "running" && CFG.effectsVolume > 0;
  function noise(dur) {
    const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(); s.buffer = b; return s;
  }
  const SFX = {
    click() {
      if (!sfxOn()) return;
      const t = ac.currentTime, n = noise(0.05), f = ac.createBiquadFilter(), g = ac.createGain();
      f.type = "bandpass"; f.frequency.value = 2600; f.Q.value = 2;
      g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      n.connect(f).connect(g).connect(sfxGain); n.start(t);
      const o = ac.createOscillator(), og = ac.createGain();
      o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.05);
      og.gain.setValueAtTime(0.5, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      o.connect(og).connect(sfxGain); o.start(t); o.stop(t + 0.07);
    },
    chime() {
      if (!sfxOn()) return;
      const t = ac.currentTime;
      [[1046.5, 0], [1568, 0.11]].forEach(([fq, dt]) => {
        [1, 2.76].forEach((h, k) => {
          const o = ac.createOscillator(), g = ac.createGain();
          o.type = "sine"; o.frequency.value = fq * h;
          g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(k ? 0.08 : 0.32, t + dt + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 1.3);
          o.connect(g).connect(sfxGain); o.start(t + dt); o.stop(t + dt + 1.4);
        });
      });
    },
    buzz() {
      if (!sfxOn()) return;
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = "square"; o.frequency.value = 110;
      g.gain.setValueAtTime(0.12, t); g.gain.setValueAtTime(0.12, t + 0.25); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      o.connect(g).connect(sfxGain); o.start(t); o.stop(t + 0.34);
    },
    whirr(dur) {  // record-changer motor
      if (!sfxOn()) return;
      const t = ac.currentTime, o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = "sawtooth"; o.frequency.setValueAtTime(38, t); o.frequency.linearRampToValueAtTime(62, t + dur * 0.4); o.frequency.linearRampToValueAtTime(34, t + dur);
      f.type = "lowpass"; f.frequency.value = 420;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.2); g.gain.setValueAtTime(0.22, t + dur - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f).connect(g).connect(sfxGain); o.start(t); o.stop(t + dur + 0.05);
      const n = noise(dur), nf = ac.createBiquadFilter(), ng = ac.createGain();
      nf.type = "bandpass"; nf.frequency.value = 900; nf.Q.value = 0.7;
      ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.05, t + 0.2); ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      n.connect(nf).connect(ng).connect(sfxGain); n.start(t);
    },
    thunk() {
      if (!sfxOn()) return;
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
      g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g).connect(sfxGain); o.start(t); o.stop(t + 0.25);
    },
    crackle(dur = 1.2) {  // needle drop
      if (!sfxOn()) return;
      const t = ac.currentTime, b = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() < 0.0016 ? (Math.random() * 2 - 1) : (Math.random() * 2 - 1) * 0.02;
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = b; f.type = "highpass"; f.frequency.value = 900;
      g.gain.setValueAtTime(0.9, t); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      s.connect(f).connect(g).connect(sfxGain); s.start(t);
      SFX.thunk();
    },
    coin() {
      if (!sfxOn()) return;
      const t = ac.currentTime;
      [0, 0.09, 0.15].forEach((dt, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = [2400, 3100, 2700][i];
        g.gain.setValueAtTime(0.18, t + dt); g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.25);
        o.connect(g).connect(sfxGain); o.start(t + dt); o.stop(t + dt + 0.3);
      });
    }
  };

  /* ------------------------------------------------------------ music player
     The music must never wait for an extra tap:
     - Picking a song is itself a touch, and that touch also "unlocks" the player for every later song.
     - The light show taps into the music only if the browser's audio engine is already running;
       otherwise the music plays directly and the lights follow a simulated pattern.
     - In the kiosk launcher, Chrome runs with autoplay allowed, so no gesture is needed at all. */
  const audio = new Audio();
  audio.preload = "auto";
  audio.volume = CFG.musicVolume;
  const SILENCE = "data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YSADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";  // 0.05 s of silence
  let unlocked = false;
  function unlockAudio() {
    audioCtx();
    if (unlocked || current || busy) return;
    unlocked = true;
    try { audio.src = SILENCE; const p = audio.play(); if (p) p.then(() => audio.pause(), () => { unlocked = false; }); } catch (e) { unlocked = false; }
  }
  function connectAnalyser() {
    if (analyser || !location.protocol.startsWith("http") || !ac || ac.state !== "running") return;
    const sameOrigin = !!CFG.megaFolder || new URL(CFG.audioBase, location.href).origin === location.origin;
    if (!sameOrigin) return;  // music from another site without CORS can't be read; lights fall back to simulation
    try {
      const src = ac.createMediaElementSource(audio);
      analyser = ac.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.78;
      src.connect(analyser).connect(ac.destination);
    } catch (e) { console.warn("Light show running without the analyser:", e); }
  }

  /* ------------------------------------------------------------ where the music comes from */
  // A public MEGA folder link (megaFolder) holding <record id>.m4a files, downloaded and decrypted
  // in the browser by megajs. Anything not found there falls back to the local audio folder.
  let megaIndex = null;
  function megaFiles() {
    if (!megaIndex) {
      megaIndex = (async () => {
        if (!window.mega || !window.mega.File) throw new Error("MEGA library (js/vendor/megajs.js) did not load");
        const root = window.mega.File.fromURL(CFG.megaFolder);
        await root.loadAttributes();
        const map = new Map();
        const walk = (n) => { if (n.directory) (n.children || []).forEach(walk); else map.set(n.name, n); };
        walk(root);
        console.info(`DukeBox: MEGA folder has ${map.size} audio files`);
        return map;
      })();
      megaIndex.catch(() => { setTimeout(() => (megaIndex = null), 30000); });  // retry later
    }
    return megaIndex;
  }
  const localURL = (t) => CFG.audioBase + t.id + CFG.audioExt;
  // On the exhibit Mac (served from this computer by Start DukeBox.command) the audio folder is right here,
  // so play it directly and leave MEGA's download allowance alone. Everywhere else, MEGA comes first.
  const onKiosk = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const useMega = !!CFG.megaFolder && !(onKiosk && CFG.kioskUsesLocalAudio !== false);
  // US-only recordings stay off the deck on the website until a country lookup says the visitor is
  // in the US. If the lookup can't be made, they stay off. The exhibit Mac always has them.
  const usOnly = new Set(onKiosk ? [] : CFG.usOnly || []);
  TRACKS.forEach((t) => { if (usOnly.has(t.id)) t.hidden = true; });
  async function visitorCountry() {
    const get = async (url) => { const r = await withTimeout(fetch(url, { cache: "no-store" }), 6000); if (!r.ok) throw new Error(r.status); return r.text(); };
    try { const m = (await get("https://1.1.1.1/cdn-cgi/trace")).match(/^loc=([A-Z]{2})$/m); if (m) return m[1]; } catch (e) {}
    try { return JSON.parse(await get("https://api.country.is/")).country || ""; } catch (e) {}
    return "";
  }
  let megaRestUntil = 0;       // after MEGA refuses (download limit) or stalls, leave it alone for a while
  const MEGA_TIMEOUT = 60000, MEGA_REST = 10 * 60000;
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timed out")), ms))]);
  async function localExists(t) {
    try { const r = await fetch(localURL(t), { method: "HEAD" }); return r.ok; } catch (e) { return false; }
  }
  const fetched = new Map();  // record id -> Promise<playable URL, or null when the recording can't be had right now>
  function sourceFor(t) {
    if (!useMega) return Promise.resolve(localURL(t));
    if (!fetched.has(t.id)) {
      const p = (async () => {
        try {
          if (Date.now() < megaRestUntil) throw new Error("resting after a download limit");
          const f = (await withTimeout(megaFiles(), 20000)).get(t.id + CFG.audioExt);
          if (!f) { t.missing = true; throw new Error("not in the MEGA folder"); }
          const buf = await withTimeout(f.downloadBuffer(), MEGA_TIMEOUT);
          return URL.createObjectURL(new Blob([buf], { type: "audio/mp4" }));
        } catch (e) {
          const msg = String((e && e.message) || e);
          if (/limit|quota|509|bandwidth|timed out/i.test(msg) && !/resting/.test(msg)) megaRestUntil = Date.now() + MEGA_REST;
          console.warn(`DukeBox: ${t.code} from MEGA failed (${msg})`);
          fetched.delete(t.id);  // try MEGA again next time
          return (await localExists(t)) ? localURL(t) : null;
        }
      })();
      fetched.set(t.id, p);
    }
    return fetched.get(t.id);
  }
  function prefetch() { queue.slice(0, 2).forEach((t) => sourceFor(t)); }
  function release(t) {
    if (!t || !useMega || queue.some((q) => q.id === t.id)) return;
    const p = fetched.get(t.id); fetched.delete(t.id);
    if (p) p.then((u) => { if (u && u.startsWith("blob:")) URL.revokeObjectURL(u); });
  }
  if (useMega) megaFiles().catch(() => {});  // look up the folder early so the first pick is quick
  // Recordings added to the library but not uploaded to MEGA yet (and with no local copy) show as
  // "Coming soon" instead of failing when picked. They light up by themselves once uploaded.
  function markMissingOnMega() {
    megaFiles().then(async (m) => {
      const absent = TRACKS.filter((t) => t.available && !m.has(t.id + CFG.audioExt));
      for (const t of absent) {
        if (await localExists(t)) continue;
        t.available = false;
        document.querySelectorAll(`.strip[data-code="${t.code}"]`).forEach((s) => s.classList.add("soon"));
      }
      if (absent.length) console.info(`DukeBox: ${absent.length} recordings not on MEGA yet`);
    }).catch(() => {});
  }

  /* ------------------------------------------------------------ state */
  let queue = [];
  let current = null;
  let busy = false;
  let pendingLetter = null, pendingTimer = null;
  let page = 0;
  let lastTouch = Date.now();

  /* ------------------------------------------------------------ title deck: a few letter columns per page, in large type */
  const usedLetters = LETTERS.slice(0, Math.ceil(TRACKS.length / 10));
  const PER_SIDE = Math.max(1, Math.round((CFG.lettersPerPage || 4) / 2));   // letter columns each side of "Record playing"
  const pages = [];
  for (let i = 0; i < usedLetters.length; i += PER_SIDE * 2) pages.push(usedLetters.slice(i, i + PER_SIDE * 2));
  const deckLeft = $("#deckLeft"), deckRight = $("#deckRight"), tabsEl = $("#pageTabs");
  document.documentElement.style.setProperty("--cols", PER_SIDE);

  function stripFor(code, n) {
    const t = byCode.get(code);
    if (!t || t.hidden) return el("div", "strip empty");
    const b = el("button", "strip" + (t.available ? "" : " soon"));
    b.dataset.code = code;
    b.style.setProperty("--n", n);
    // line 1: title — composer; line 2: organist · occasion (the spoken parts of a service have no organist)
    const credit = [t.organist && `${t.organist}, organ`, t.occasion].filter(Boolean).join(" · ");
    b.innerHTML = `<span class="l1"><span class="piece">${esc(t.piece)}</span><span class="who">${esc(t.short)}</span></span>` +
      (credit ? `<span class="l2">${esc(credit)}</span>` : "");
    b.addEventListener("click", () => tapStrip(code));
    return b;
  }
  function buildHalf(p, side) {
    const pg = el("div", "page");
    for (let c = 0; c < PER_SIDE; c++) {
      const L = pages[p][side * PER_SIDE + c];
      const col = el("div", "col");
      col.appendChild(el("div", "col-head", L || ""));
      NUMBERS.forEach((N, k) => {
        const row = el("div", "row");
        row.appendChild(el("span", "num", N));
        row.appendChild(L ? stripFor(L + N, c * 10 + k) : el("div", "strip empty"));
        col.appendChild(row);
      });
      pg.appendChild(col);
    }
    return pg;
  }
  pages.forEach((pl, p) => {
    const tb = el("button", "", pl.length > 1 ? `${pl[0]}–${pl[pl.length - 1]}` : pl[0]);
    tb.addEventListener("click", () => showPage(p));
    tabsEl.appendChild(tb);
  });
  let halves = [buildHalf(0, 0), buildHalf(0, 1)];
  deckLeft.appendChild(halves[0]); deckRight.appendChild(halves[1]);
  function showPage(p, dir) {
    p = (p + pages.length) % pages.length;
    if (p === page) { decorateStrips(); return; }
    dir = dir || (p > page ? "next" : "prev");
    halves.forEach((h) => { h.classList.add("leave-" + dir); setTimeout(() => h.remove(), 520); });
    halves = [buildHalf(p, 0), buildHalf(p, 1)];
    halves.forEach((h) => h.classList.add("enter-" + dir));
    deckLeft.appendChild(halves[0]); deckRight.appendChild(halves[1]);
    page = p;
    decorateStrips();
  }
  let swallowClick = false;
  (() => {  // swipe across the deck to change pages
    let x0 = null, y0 = 0;
    const w = $("#rackWindow");
    w.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; });
    w.addEventListener("pointerup", (e) => {
      if (x0 == null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if (Math.abs(dx) > 90 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        swallowClick = true; setTimeout(() => (swallowClick = false), 80);
        showPage(page + (dx < 0 ? 1 : -1), dx < 0 ? "next" : "prev");
      }
    });
  })();
  function decorateStrips() {
    [...tabsEl.children].forEach((t, i) => t.classList.toggle("on", i === page));
    document.querySelectorAll(".half .page:not([class*=leave]) .strip[data-code]").forEach((s) => {
      const c = s.dataset.code, qi = queue.findIndex((t) => t.code === c);
      s.classList.toggle("playing", !!current && current.code === c);
      s.classList.toggle("queued", qi >= 0);
      let b = s.querySelector(".badge");
      const txt = current && current.code === c ? "♪" : qi >= 0 ? String(qi + 1) : "";
      if (txt && !b) { b = el("span", "badge"); s.appendChild(b); }
      if (b) { if (txt) b.textContent = txt; else b.remove(); }
    });
  }
  const stripEl = (code) => document.querySelector(`.half .page:not([class*=leave]) .strip[data-code="${code}"]`);
  const pageOf = (code) => pages.findIndex((pl) => pl.includes(code[0]));

  /* ------------------------------------------------------------ status (messages now show at the top of the centre column) */
  function renderLamps() {}
  function flashMade() {}


  /* ------------------------------------------------------------ yellow push buttons + visitor messages */
  const letterKeys = $("#letterKeys"), numberKeys = $("#numberKeys"), keyEls = {};
  usedLetters.forEach((L) => {
    const k = el("button", "key", L);
    k.addEventListener("click", () => pressLetter(L)); letterKeys.appendChild(k); keyEls[L] = k;
  });
  NUMBERS.forEach((N) => {
    const k = el("button", "key", N);
    k.addEventListener("click", () => pressNumber(N)); numberKeys.appendChild(k); keyEls["#" + N] = k;
  });
  $("#resetKey").addEventListener("click", () => { SFX.click(); clearPending(); say(idleHint()); });

  const dispMsg = $("#dispMsg");
  let msgTimer = null;
  function say(text, kind, hold) {
    dispMsg.textContent = text;
    dispMsg.className = "pl-msg" + (kind ? " " + kind + " blink" : "");
    clearTimeout(msgTimer);
    if (hold) msgTimer = setTimeout(() => say(idleHint()), hold);
  }
  const idleHint = () => "Press a letter, then a number";
  // the pressed buttons stay lit, as on the machine
  const lightKey = (id, on) => keyEls[id] && keyEls[id].classList.toggle("lit", on);
  let selLit = [];
  function showSel(L, N) {
    selLit.forEach((id) => lightKey(id, false)); selLit = [];
    if (L) { lightKey(L, true); selLit.push(L); }
    if (N) { lightKey("#" + N, true); selLit.push("#" + N); }
  }
  function clearPending() { pendingLetter = null; clearTimeout(pendingTimer); showSel(); renderLamps(); }
  function pressLetter(L) {
    SFX.click();
    pendingLetter = L; showSel(L);
    const ok = usedLetters.includes(L);
    say(ok ? `${L} — now press a number` : `No selections on ${L}`, ok ? "" : "bad", ok ? 0 : 2500);
    const p = pageOf(L);
    if (p >= 0 && p !== page) showPage(p);
    renderLamps();
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { clearPending(); say(idleHint()); }, CFG.clearSelectionAfterSeconds * 1000);
  }
  function pressNumber(N) {
    SFX.click();
    if (!pendingLetter) { lightKey("#" + N, true); setTimeout(() => lightKey("#" + N, false), 300); say("Press a letter first", "bad", 2200); return; }
    const code = pendingLetter + N;
    showSel(pendingLetter, N);
    pendingLetter = null; clearTimeout(pendingTimer); renderLamps();
    setTimeout(() => { if (!pendingLetter) showSel(); }, 1600);
    choose(code);
  }
  async function tapStrip(code) {
    if (swallowClick) { swallowClick = false; return; }
    clearPending();  // replay the presses so visitors learn the letter–number system
    keyEls[code[0]].classList.add("press"); pressLetter(code[0]);
    await wait(170); keyEls[code[0]].classList.remove("press");
    const nk = keyEls["#" + code[1]]; nk.classList.add("press"); pressNumber(code[1]);
    await wait(170); nk.classList.remove("press");
  }


  function choose(code) {
    const t = byCode.get(code), strip = stripEl(code);
    const reject = (msg) => { SFX.buzz(); say(msg, "bad", 2600); if (strip) { strip.classList.remove("nope"); void strip.offsetWidth; strip.classList.add("nope"); } };
    if (!t || t.hidden) return reject(`${code} — no such selection`);
    if (!t.available) return reject(`${code} coming soon`);
    if (current && current.code === code) return reject(`${code} is playing now`);
    const qi = queue.findIndex((q) => q.code === code);
    if (qi >= 0) return reject(`${code} already in line (#${qi + 1})`);
    if (queue.length >= CFG.maxQueue) return reject("Line is full — please wait");
    queue.push(t);
    prefetch();
    flashMade();
    dropCoin(strip);
    const ahead = queue.length - (current || busy ? 0 : 1);
    say(ahead > 0 ? `${code} selected · ${ordinal(ahead)} in line` : `${code} selected · coming up`, "good", 3200);
    if (strip) { strip.classList.remove("flash"); void strip.offsetWidth; strip.classList.add("flash"); }
    renderQueue(); decorateStrips();
    if (!current && !busy) playNext();
  }
  const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");

  /* ------------------------------------------------------------ a coin for every pick
     Free play, but each accepted pick drops a coin: it pops up from the chosen title, arcs over to the coin
     slot at the end of the buttons, turns edge-on and drops in with a clink. */
  const coinSlot = $("#coinSlot");
  function dropCoin(fromEl) {
    const stageScale = $("#stage").getBoundingClientRect().width / 1920;
    const size = 54 * stageScale;
    const from = (fromEl || $("#rackWindow")).getBoundingClientRect(), slot = coinSlot.querySelector(".slot").getBoundingClientRect();
    const x0 = from.left + from.width / 2 - size / 2, y0 = from.top + from.height / 2 - size / 2;
    // end just above the slot, so the coin's lower edge sits on the slot line, then sink into it
    const dx = slot.left + slot.width / 2 - size / 2 - x0, dy = slot.top + slot.height / 2 - size * 0.95 - y0;
    const c = el("div", "flycoin", "10¢");
    Object.assign(c.style, { left: x0 + "px", top: y0 + "px", width: size + "px", height: size + "px", fontSize: size * 0.3 + "px" });
    document.body.appendChild(c);
    const lift = -70 * stageScale;                     // a gentle arc, kept on screen
    const T = (x, y, sc, ry) => `translate(${x}px, ${y}px) scale(${sc}) rotateY(${ry}deg)`;
    const anim = c.animate([
      { transform: T(0, 0, 0.3, 0), opacity: 0, clipPath: "inset(0 0 0% 0)" },
      { transform: T(0, -34 * stageScale, 1.1, 0), opacity: 1, clipPath: "inset(0 0 0% 0)", offset: 0.12 },
      { transform: T(dx * 0.5, dy * 0.5 + lift, 1, 22), opacity: 1, clipPath: "inset(0 0 0% 0)", offset: 0.5 },
      { transform: T(dx, dy, 0.92, 0), opacity: 1, clipPath: "inset(0 0 0% 0)", offset: 0.78 },
      { transform: T(dx, dy, 0.92, 60), opacity: 1, clipPath: "inset(0 0 0% 0)", offset: 0.86 },
      { transform: T(dx, dy + size * 0.95, 0.92, 60), opacity: 1, clipPath: "inset(0 0 100% 0)" },
    ], { duration: 1100, easing: "ease-in-out", fill: "forwards" });
    anim.finished.then(() => {
      c.remove(); SFX.coin();
      coinSlot.classList.remove("clink"); void coinSlot.offsetWidth; coinSlot.classList.add("clink");
    });
  }

  /* ------------------------------------------------------------ now playing + queue */
  const nowTag = $("#nowTag"), nowTime = $("#nowTime"), nowCode = $("#nowCode"), nowPiece = $("#nowPiece"),
        nowComposer = $("#nowComposer"), nowOrganist = $("#nowOrganist"), nowOccasion = $("#nowOccasion"), progress = $("#progress"), upnext = $("#upnext"), qHead = $("#qHead");
  // tapping a song in the line shows where it is on the deck
  upnext.addEventListener("click", (e) => {
    const li = e.target.closest("li"); if (!li) return;
    const code = li.dataset.code, p = pageOf(code);
    if (p >= 0 && p !== page) showPage(p);
    setTimeout(() => { const s = stripEl(code); if (s) { s.classList.remove("flash"); void s.offsetWidth; s.classList.add("flash"); } }, p !== page ? 480 : 0);
  });
  function renderQueue() {
    // the whole line, in order; it scrolls when it's longer than the column
    qHead.textContent = queue.length ? `Up next · ${queue.length} in line` : "Nothing in line yet";
    upnext.innerHTML = queue.map((t, i) =>
      `<li data-code="${t.code}"><span class="q-n">${i + 1}</span><b>${t.code}</b><span class="q-t">${esc(t.piece)}<i>${esc(t.short)}</i></span></li>`).join("");
  }
  function renderNow(t, tag) {
    nowTag.textContent = tag; nowTag.classList.toggle("live", tag === "Now playing");
    if (!t) {
      nowCode.textContent = "♪";
      nowPiece.textContent = document.body.classList.contains("attract") ? "Touch any title to play" : "Choose a selection";
      nowComposer.textContent = "";
      nowOrganist.textContent = `${TRACKS.filter((x) => x.available && !x.hidden).length} recordings from Duke Chapel`;
      nowOccasion.textContent = "";
      nowTime.textContent = ""; progress.style.width = "0";
      return;
    }
    nowCode.textContent = t.code; nowPiece.textContent = t.piece; nowComposer.textContent = t.composer;
    // "Organist" (left blank for the spoken parts of a service) and the occasion or record it comes from
    const line = (el, label, text) => { el.innerHTML = text ? `<span class="np-label">${label}</span>${esc(text)}` : ""; };
    line(nowOrganist, "Organist", t.organist);
    const event = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/.test(t.occasion || "");
    line(nowOccasion, event ? "Occasion" : "Recording", t.occasion);
  }

  /* ------------------------------------------------------------ record changer (mechanism window)
     A ring of records stands on edge (the "donut"). To play a song the ring turns until that record faces
     the turntable; the record is pulled out, turned flat as it is carried across, and set on the platter;
     then the tone arm swings in. Afterwards the same path is run in reverse. Everything is in one CSS 3D
     scene (.floor), so the record keeps its true size at every step. */
  const carousel = $("#carousel"), carrier = $("#carrier"), ttRec = $("#ttRec"), tonearm = $("#tonearm");
  const SLOTS = 48, STEP = 360 / SLOTS, RING = 66, HALF = 28;   // ring radius and record radius, floor px
  const CX = 178, CY = 170, TX = 398, TY = 170;                  // ring centre and turntable centre
  const LABELS = ["#00539B", "#012169", "#f3efe2"];               // Duke Royal Blue, Navy, and cream labels
  const ringRecs = [];
  for (let i = 0; i < SLOTS; i++) {
    const r = el("div", "rec");
    r.style.setProperty("--lab", LABELS[i % LABELS.length]);
    r.style.transform = `rotateZ(${i * STEP}deg) translateY(${RING}px) translateZ(${HALF}px) rotateY(90deg)`;
    carousel.appendChild(r); ringRecs.push(r);
  }
  const pose = (x, y, z, ry) => `translate3d(${x}px, ${y}px, ${z}px) rotateZ(-90deg) rotateY(${ry}deg)`;
  const PICK = pose(CX + RING, CY, HALF, 90);          // standing in the ring, facing the turntable
  const OUT = pose(CX + RING + 50, CY, HALF + 6, 90);  // pulled out of the ring
  const ABOVE = pose(TX, TY, 46, 0);                   // flat, above the platter
  const ON = pose(TX, TY, 9, 0);                       // resting on the platter
  function carry(to, ms) {
    carrier.style.transition = ms ? `transform ${ms}ms cubic-bezier(.45,.05,.35,1)` : "none";
    carrier.style.transform = to;
    if (!ms) { void carrier.offsetWidth; return Promise.resolve(); }
    return wait(ms);
  }
  let ringRot = 0, slotPlaying = -1;
  async function loadRecord(t, srcP) {
    changing = true;
    const i = t.index % SLOTS, lab = ringRecs[i].style.getPropertyValue("--lab");
    carrier.style.setProperty("--lab", lab); ttRec.style.setProperty("--lab", lab);
    // turn the ring (always forward, at least a third of a turn) until record i faces the turntable
    let target = -90 - i * STEP;
    while (target < ringRot + 120) target += 360;
    ringRot = target; carousel.style.setProperty("--rot", ringRot + "deg");
    SFX.whirr(1.9);
    await wait(1950);
    ringRecs[i].classList.add("out"); slotPlaying = i;
    await carry(PICK, 0); carrier.classList.add("show");
    SFX.thunk();
    await carry(OUT, 450);                               // pulled out…
    await carry(ABOVE, 1000);                            // …turned flat and carried across…
    await carry(ON, 320);                                // …and set down
    SFX.thunk();
    carrier.classList.remove("show"); ttRec.classList.add("on", "spin");
    const src = await srcP;                              // (the download is normally done by now)
    tonearm.classList.add("on");
    await wait(900);
    SFX.crackle();
    changing = false;
    return src;
  }
  async function returnRecord() {
    changing = true;
    tonearm.classList.remove("on");
    await wait(800);
    ttRec.classList.remove("spin");
    await carry(ON, 0); carrier.classList.add("show"); ttRec.classList.remove("on");
    SFX.whirr(1.8);
    await carry(ABOVE, 320);
    await carry(OUT, 1000);
    await carry(PICK, 450);
    if (slotPlaying >= 0) ringRecs[slotPlaying].classList.remove("out");
    carrier.classList.remove("show"); slotPlaying = -1;
    SFX.thunk();
    await wait(200);
    changing = false;
  }

  /* ------------------------------------------------------------ playback sequence */
  let fading = false, changing = false;
  async function playNext() {
    if (busy) return;
    const t = queue.shift();
    renderQueue();
    if (!t) { current = null; renderNow(null, "Ready"); decorateStrips(); renderLamps(); return; }
    busy = true; current = t; fading = false;
    decorateStrips(); renderLamps(); renderNow(t, "Selecting record");
    nowTime.textContent = ""; progress.style.width = "0";
    exitAttract();
    const srcP = sourceFor(t);
    prefetch();
    const src = await loadRecord(t, srcP);
    if (!src && t.missing) {  // this one isn't on MEGA yet: skip just it, keep the line moving
      t.available = false; decorateStrips();
      say(`${t.code} coming soon — skipping`, "bad", 3000);
      busy = false; await finishTrack(); return;
    }
    if (!src) {
      // MEGA is over its download limit (or unreachable) and there's no local copy: don't skip through the
      // whole line one failure at a time; stop politely and let the visitor try again shortly.
      say("The music library is busy — please try again in a few minutes", "bad", 8000);
      queue.length = 0; renderQueue();
      busy = false; await finishTrack(); return;
    }
    audio.src = src;
    connectAnalyser();
    if (ac && ac.state === "suspended") ac.resume().catch(() => {});
    audio.volume = CFG.musicVolume;
    try { await audio.play(); renderNow(t, "Now playing"); }
    catch (e) {
      console.error(e);
      say(`Can't play ${t.code} — skipping`, "bad", 3000);
      busy = false; await finishTrack(); return;
    }
    busy = false;
  }
  async function finishTrack() {
    if (busy) return;
    busy = true;
    const t = current;
    audio.pause();
    renderNow(t, "Changing records");
    progress.style.width = "100%";
    await returnRecord();
    audio.removeAttribute("src");
    release(t);
    current = null; busy = false;
    decorateStrips(); renderLamps();
    playNext();
  }
  function fadeOutThen(fn, secs = 3) {
    if (fading) return; fading = true;
    const start = audio.volume, t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / (secs * 1000));
      audio.volume = start * (1 - k);
      if (k < 1) requestAnimationFrame(step); else fn();
    };
    step();
  }
  audio.addEventListener("timeupdate", () => {
    if (!current || busy) return;
    const dur = CFG.maxPlaySeconds > 0 ? Math.min(audio.duration || Infinity, CFG.maxPlaySeconds) : audio.duration;
    progress.style.width = (isFinite(dur) ? Math.min(100, (audio.currentTime / dur) * 100) : 0) + "%";
    nowTime.textContent = `${fmt(audio.currentTime)} / ${fmt(dur)}`;
    if (CFG.maxPlaySeconds > 0 && audio.currentTime >= CFG.maxPlaySeconds - 3) fadeOutThen(finishTrack);
  });
  audio.addEventListener("ended", () => { if (current) finishTrack(); });
  audio.addEventListener("error", () => {
    if (!current || busy || !audio.getAttribute("src") || audio.src === SILENCE) return;
    say(`${current.code} unavailable — skipping`, "bad", 3000);
    console.error("Audio failed to load:", audio.src);
    finishTrack();
  });
  // If the audio engine ever gets suspended mid-song (e.g. the OS sleeps the sound device), quietly wake it.
  setInterval(() => { if (current && !busy && ac && ac.state === "suspended") ac.resume().catch(() => {}); }, 1000);

  /* ------------------------------------------------------------ light show: light rod and glowing panels */
  const BANDS = 16;
  const bandLv = new Float32Array(BANDS);
  const rodEl = $("#rod"), rod = [];
  for (let i = 0; i < 64; i++) {
    const s = el("i");
    s.style.setProperty("--lv", 0);
    rodEl.appendChild(s); rod.push({ s, lv: 0, band: Math.min(BANDS - 1, Math.floor((i / 64) * BANDS)) });
  }
  const root = document.documentElement;
  let freq = null, energy = 0, bass = 0;
  const bandPk = new Float32Array(BANDS).fill(40);
  function frame(now) {
    const playing = current && !audio.paused && !busy;
    const attract = document.body.classList.contains("attract");
    if (playing && analyser) {
      if (!freq) freq = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(freq);
      const nyq = ac.sampleRate / 2, bins = freq.length;
      let sum = 0;
      for (let b = 0; b < BANDS; b++) {
        const f0 = 50 * Math.pow(6000 / 50, b / BANDS), f1 = 50 * Math.pow(6000 / 50, (b + 1) / BANDS);
        const i0 = Math.floor((f0 / nyq) * bins), i1 = Math.max(i0 + 1, Math.floor((f1 / nyq) * bins));
        let m = 0; for (let i = i0; i < i1; i++) m = Math.max(m, freq[i]);
        // each band is scaled against its own recent peak, so quiet bass/treble bands still dance
        bandPk[b] = Math.max(m, bandPk[b] * 0.997, 40);
        const v = Math.min(1, 0.18 + 0.82 * Math.max(0, (m / bandPk[b] - 0.45) / 0.55));
        bandLv[b] += (v - bandLv[b]) * 0.35; sum += v;
      }
      energy += (sum / BANDS - energy) * 0.12;
      bass += (bandLv[0] * 0.6 + bandLv[1] * 0.4 - bass) * 0.3;
      for (const r of rod) r.lv += (bandLv[r.band] - r.lv) * 0.45;
    } else {
      rod.forEach((r, i) => {
        let v;
        if (changing) v = Math.max(0, Math.sin(now / 80 - i / 3)) ** 3;                      // fast chase
        else if (playing) v = 0.35 + 0.35 * Math.sin(now / 350 - i / 5) * Math.sin(now / 1400 + i / 9);
        else if (attract) v = 0.2 + 0.8 * Math.max(0, Math.sin(now / 600 - i / 6)) ** 2;      // slow travelling wave
        else v = 0.55 + 0.15 * Math.sin(now / 1800 + i);                                       // softly lit, like the real rod
        r.lv += (Math.max(0, v) - r.lv) * (changing ? 0.5 : 0.1);
      });
      energy += ((playing ? 0.4 : attract ? 0.3 : 0.1) - energy) * 0.04;
      bass += ((playing ? 0.3 : 0) - bass) * 0.1;
    }
    for (const r of rod) r.s.style.setProperty("--lv", r.lv.toFixed(3));
    root.style.setProperty("--energy", energy.toFixed(3));
    root.style.setProperty("--bass", bass.toFixed(3));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);


  /* ------------------------------------------------------------ attract mode */
  function exitAttract() { if (document.body.classList.contains("attract")) { document.body.classList.remove("attract"); if (!current) renderNow(null, "Ready"); } }
  document.addEventListener("pointerdown", () => { lastTouch = Date.now(); unlockAudio(); exitAttract(); goFullscreen(); }, true);
  // Fill the whole screen on the first touch (browsers only allow full screen after a touch or click).
  // In the exhibit launcher Chrome already runs full screen (kiosk mode), so this changes nothing there.
  function goFullscreen() {
    if (CFG.autoFullscreen === false || document.fullscreenElement || document.webkitFullscreenElement) return;
    if (!admin.hidden) return;
    const d = document.documentElement, req = d.requestFullscreen || d.webkitRequestFullscreen;
    if (req) try { const r = req.call(d, { navigationUI: "hide" }); if (r && r.catch) r.catch(() => {}); } catch (e) {}
  }
  document.addEventListener("keydown", () => { lastTouch = Date.now(); unlockAudio(); }, true);
  let attractTick = 0;
  setInterval(() => {
    const idle = (Date.now() - lastTouch) / 1000;
    if (idle > CFG.attractAfterSeconds && !current && !busy && !queue.length && !document.body.classList.contains("attract")) {
      document.body.classList.add("attract"); renderNow(null, "Ready");
    }
    if (document.body.classList.contains("attract") && ++attractTick % 8 === 0) showPage(page + 1, "next");
  }, 1000);

  /* ------------------------------------------------------------ staff panel (hold the nameplate) */
  const admin = $("#admin"), logo = $("#logo");
  let holdT = null;
  logo.addEventListener("pointerdown", () => { logo.classList.add("holding"); holdT = setTimeout(openAdmin, CFG.adminHoldSeconds * 1000); });
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => logo.addEventListener(ev, () => { logo.classList.remove("holding"); clearTimeout(holdT); }));
  function openAdmin() {
    logo.classList.remove("holding");
    $("#admVol").value = CFG.musicVolume; $("#admSfx").value = CFG.effectsVolume;
    const ok = TRACKS.filter((t) => t.available).length;
    const src = CFG.megaFolder ? "music from MEGA (local copy as backup)" : "music from the local audio folder";
    $("#admStats").textContent = `${TRACKS.length} selections · ${ok} playable · ${TRACKS.length - ok} coming soon · ${src} · lights ${analyser ? "follow the music" : "simulated until the first song"}`;
    admin.hidden = false;
  }
  $("#admVol").addEventListener("input", (e) => { CFG.musicVolume = +e.target.value; if (!fading) audio.volume = CFG.musicVolume; saveStaff(); });
  $("#admSfx").addEventListener("input", (e) => { CFG.effectsVolume = +e.target.value; if (sfxGain) sfxGain.gain.value = CFG.effectsVolume; saveStaff(); });
  $("#admSkip").addEventListener("click", () => { admin.hidden = true; if (current && !busy) fadeOutThen(finishTrack, 1.5); });
  $("#admClear").addEventListener("click", () => { admin.hidden = true; queue = []; renderQueue(); decorateStrips(); if (current && !busy) fadeOutThen(finishTrack, 1.5); });
  $("#admFull").addEventListener("click", () => { document.documentElement.requestFullscreen?.(); admin.hidden = true; });
  $("#admReload").addEventListener("click", () => location.reload());
  $("#admClose").addEventListener("click", () => { admin.hidden = true; });

  /* ------------------------------------------------------------ start */
  renderQueue(); renderNow(null, "Ready"); decorateStrips(); say(idleHint());
  if (useMega) markMissingOnMega();
  if (usOnly.size) visitorCountry().then((cc) => {
    console.info(`DukeBox: visitor country ${cc || "unknown"}`);
    if (cc !== "US") return;
    TRACKS.forEach((t) => { t.hidden = false; });
    halves.forEach((h) => h.remove());              // redraw the page on show, without the slide
    halves = [buildHalf(page, 0), buildHalf(page, 1)];
    deckLeft.appendChild(halves[0]); deckRight.appendChild(halves[1]);
    decorateStrips(); if (!current) renderNow(null, "Ready");
  });
  window.DukeBox = { choose, audio, get audioState() { return ac && ac.state; }, get queue() { return queue; }, get current() { return current; }, get analysing() { return !!analyser; } }; // for testing
})();
