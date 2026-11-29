/*
 * Oral Practice — Joe & Cade. Vanilla JS, no build step, works offline from file://.
 *
 * Views:  home (role + topic picker) · practice (reveal-based walkthrough) ·
 *         cards (flashcards from the phrase lists) · reference (the whole script) · import.
 */
(function () {
  'use strict';
  const { parseScript, docxToText } = window.OralParser;

  // ------------------------------------------------------------------ config
  const LS = { settings: 'oral.settings.v1', progress: 'oral.progress.v1', script: 'oral.script.v1', scriptSeen: 'oral.script.seen.v1' };
  const DEFAULTS = {
    role: 'J',            // who you practise as
    showEnglish: true,    // show English glosses
    autoSpeak: true,      // speak the partner's line when it appears
    listening: false,     // hide the partner's text until tapped (listening practice)
    rate: 0.85,           // speech rate
    voiceURI: '',
    theme: 'auto',
    examTutor: true,      // exam runs end with tutor questions
  };
  // The conversation in the real exam has to fill this window (see "Timing" in the script).
  const EXAM = { topics: 2, minMin: 5.5, maxMin: 7.5, tutorQuestions: 3 };
  const NAMES = { J: 'Joe', C: 'Cade', T: 'Tutor' };
  // Offline copy, used only when script.txt can't be fetched (e.g. opened from disk).
  const DEFAULT_TEXT = document.getElementById('default-script').textContent;
  // The shared script lives in the repo; this page is where it gets edited.
  const EDIT_URL = 'https://github.com/TheJoeCar/german-oral-practice/edit/main/script.txt';
  let hostedText = null;

  // ------------------------------------------------------------------ storage
  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
    set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { toast('Could not save — browser storage is unavailable'); } },
    del(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } },
  };

  const S = {
    settings: Object.assign({}, DEFAULTS, store.get(LS.settings, {})),
    progress: Object.assign({ ratings: { J: {}, C: {} }, sessions: [] }, store.get(LS.progress, {})),
    script: null, custom: null,
    view: 'home', session: null, deck: null,
  };
  if (!S.progress.ratings) S.progress.ratings = {};
  const saveSettings = () => store.set(LS.settings, S.settings);
  const saveProgress = () => store.set(LS.progress, S.progress);
  const imp = { text: '', parsed: null, name: '' };

  // ------------------------------------------------------------------ tiny DOM toolkit
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function h(tag, props) {
    const node = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'dataset') Object.assign(node.dataset, v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v === true) node.setAttribute(k, '');
        else node.setAttribute(k, v);
      }
    }
    const add = kid => {
      if (kid == null || kid === false || kid === '') return;
      if (Array.isArray(kid)) { kid.forEach(add); return; }
      node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    };
    for (let i = 2; i < arguments.length; i++) add(arguments[i]);
    if (props && props.value != null) node.value = props.value;
    return node;
  }

  const ICONS = {
    volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.2"/><circle cx="16" cy="8" r="1.2"/><circle cx="8" cy="16" r="1.2"/><circle cx="16" cy="16" r="1.2"/><circle cx="12" cy="12" r="1.2"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/>',
    refresh: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
    home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/>',
    upload: '<path d="M12 16V4"/><path d="m6 10 6-6 6 6"/><path d="M4 20h16"/>',
    settings: '<path d="M4 6h9"/><path d="M17 6h3"/><circle cx="15" cy="6" r="2"/><path d="M4 12h3"/><path d="M11 12h9"/><circle cx="9" cy="12" r="2"/><path d="M4 18h11"/><path d="M19 18h1"/><circle cx="17" cy="18" r="2"/>',
    left: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
    right: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
    cards: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h10"/><path d="M7 13h6"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    ear: '<path d="M6 8.5a6 6 0 0 1 12 0c0 3-2 4-3 5.5s-1 4-3 4.5"/><path d="M9 8.5a3 3 0 0 1 6 0"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v4"/>',
  };
  function icon(name, size) {
    const tpl = document.createElement('template');
    tpl.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
    return tpl.content.firstChild;
  }

  // German text with [FILL IN] slots highlighted.
  function german(text) {
    const frag = document.createDocumentFragment();
    String(text).split(/(\[[^\]]*\])/g).forEach(part => {
      if (!part) return;
      if (part[0] === '[') frag.append(h('mark', { class: 'slot', title: 'Fill this in with your own detail' }, part.slice(1, -1)));
      else frag.append(part);
    });
    return frag;
  }
  const kbd = key => h('kbd', {}, key);
  const fmtTime = total => { const s = Math.max(0, Math.round(total)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const fmtDate = ts => new Date(ts).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  let toastTimer;
  function toast(msg, ms) {
    const t = $('#toast');
    t.textContent = '';
    t.append(msg);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 2800);
  }

  // ------------------------------------------------------------------ script + steps
  function loadScript() {
    const custom = store.get(LS.script, null);
    if (custom && custom.text) {
      const doc = parseScript(custom.text, { name: custom.name || 'Imported script', importedAt: custom.importedAt });
      if (doc.sections.length) { S.script = doc; S.custom = custom; return; }
    }
    S.script = parseScript(hostedText || DEFAULT_TEXT, { name: 'Shared script' });
    S.custom = null;
  }
  // The shared script is fetched separately so an edit on GitHub reaches everyone
  // without the page itself changing. Falls back silently to the offline copy.
  async function loadHosted() {
    try {
      const res = await fetch('script.txt?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return;
      const text = (await res.text()).trim();
      if (!text) return;
      const changed = text !== (hostedText || DEFAULT_TEXT).trim();
      hostedText = text;
      if (changed && !S.custom && !S.session && !S.deck) { loadScript(); render(); }
    } catch (e) { /* offline or opened from disk */ }
  }
  // True when this browser is practising an import that differs from the shared script.
  const hostedChanged = () => S.custom && hostedText && S.custom.text.trim() !== hostedText && store.get(LS.scriptSeen, '') !== hostedText;
  function hostedBanner() {
    if (!hostedChanged()) return null;
    return h('div', { class: 'card current banner' },
      h('div', null,
        h('strong', null, 'The shared script has changed on the site.'),
        h('div', { class: 'muted' }, 'You\'re still on a version imported into this browser. Switching keeps your ratings for every line that hasn\'t changed.')),
      h('div', { class: 'controls' },
        h('button', { class: 'btn btn-primary btn-sm', onclick: resetScript }, 'Use the shared script'),
        h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { store.set(LS.scriptSeen, hostedText); render(); } }, 'Keep my version')));
  }
  const dialogue = () => S.script.sections.filter(s => s.turns.length);
  const allCards = () => S.script.sections.reduce((out, s) => out.concat(s.cards.map(c => Object.assign({ sec: s }, c))), []);
  const secTitle = sec => (sec.num ? sec.num + '. ' : '') + sec.title;

  // One step = the partner's line (prompt) + your scripted reply (response), alternating.
  const stepCache = new WeakMap();
  function buildSteps(sec, role) {
    let byRole = stepCache.get(sec);
    if (!byRole) stepCache.set(sec, byRole = {});
    if (byRole[role]) return byRole[role];
    const steps = [], t = sec.turns;
    for (let i = 0; i < t.length;) {
      if (t[i].speaker !== role) {
        const prompt = t[i];
        const response = t[i + 1] && t[i + 1].speaker === role ? t[i + 1] : null;
        steps.push({ prompt, response });
        i += response ? 2 : 1;
      } else {
        steps.push({ prompt: null, response: t[i] });
        i += 1;
      }
    }
    return (byRole[role] = steps);
  }

  // ------------------------------------------------------------------ ratings (persisted per line, keyed by its text so re-imports keep them)
  function ratings(role) { if (!S.progress.ratings[role]) S.progress.ratings[role] = {}; return S.progress.ratings[role]; }
  function hash(s) { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0; return (x >>> 0).toString(36); }
  const turnText = t => (t ? t.parts.map(p => p.de).join(' ') : '');
  const stepKey = (role, step) => hash(role + '|' + turnText(step.prompt) + '|' + turnText(step.response));

  function stats(sec, role) {
    const steps = buildSteps(sec, role), r = ratings(role), counts = [0, 0, 0];
    for (const s of steps) { const v = r[stepKey(role, s)]; if (v != null) counts[v]++; }
    const rated = counts[0] + counts[1] + counts[2];
    return { steps, counts, unrated: steps.length - rated, mastery: steps.length ? (counts[2] + counts[1] * 0.5) / steps.length : 0 };
  }
  function weakSteps(role) {
    const out = [], r = ratings(role);
    for (const sec of dialogue()) for (const step of buildSteps(sec, role)) {
      const v = r[stepKey(role, step)];
      if (v != null && v <= 1) out.push({ sec, step, kind: 'dialogue' });
    }
    return out;
  }

  // ------------------------------------------------------------------ text-to-speech (partner's lines)
  const tts = {
    ok: typeof speechSynthesis !== 'undefined',
    voices: [],
    current: null,
    warned: false,
    load() {
      if (!this.ok) return;
      const grab = () => { const v = speechSynthesis.getVoices(); if (v && v.length && v.length !== this.voices.length) { this.voices = v; if ($('.modal')) renderSettings(); } };
      grab();
      speechSynthesis.addEventListener('voiceschanged', grab);
      let n = 0;                       // Chrome fills the list lazily
      const poll = setInterval(() => { grab(); if (this.voices.length || ++n > 24) clearInterval(poll); }, 250);
    },
    german() { return this.voices.filter(v => /^de([-_]|$)/i.test(v.lang)); },
    pick() {
      const g = this.german();
      return g.find(v => v.voiceURI === S.settings.voiceURI) || g.find(v => /^de[-_]DE/i.test(v.lang)) || g[0] || null;
    },
    speak(text) {
      if (!this.ok) return;
      if (!this.german().length && !this.warned) { this.warned = true; toast(this.voices.length ? 'No German voice installed — lines are read with the default voice. Settings → Voice.' : 'No speech voices on this system — install a German voice (e.g. speech-dispatcher + espeak-ng on Linux) to hear lines'); }
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pick();
      if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = 'de-DE'; }
      u.rate = Number(S.settings.rate) || 0.85;
      speechSynthesis.cancel();
      this.current = u;
      speechSynthesis.speak(u);
    },
    stop() { if (this.ok) speechSynthesis.cancel(); },
  };
  const speechText = s => String(s).replace(/\[[^\]]*\]/g, 'blah').replace(/\s*→\s*/g, ', ').replace(/[„“"]/g, '').replace(/\s+/g, ' ').trim();
  const speakTurn = t => tts.speak(t.parts.map(p => speechText(p.de)).join('. '));

  // ------------------------------------------------------------------ sessions
  function startSession(cfg) {
    const role = S.settings.role;
    S.session = {
      mode: cfg.mode, role, queue: cfg.queue, label: cfg.label, topics: cfg.topics,
      pos: 0, phase: 'prompt', startedAt: Date.now(), shownAt: Date.now(), endedAt: null,
      think: {}, ratings: {}, textShown: new Set(), logged: false, lastRender: {},
    };
    S.view = 'practice';
    render();
    autoSpeak();
  }
  const queueOf = secs => { const q = []; secs.forEach(sec => buildSteps(sec, S.settings.role).forEach(step => q.push({ sec, step, kind: 'dialogue' }))); return q; };

  function startSection(sec) { startSession({ mode: 'section', label: secTitle(sec), topics: [sec], queue: queueOf([sec]) }); }
  function startFullRun() {
    const secs = dialogue();
    if (!secs.length) return toast('No dialogue sections in this script yet.');
    startSession({ mode: 'full', label: 'Full run', topics: secs, queue: queueOf(secs) });
  }
  function startRandom() {
    const secs = dialogue();
    if (!secs.length) return toast('No dialogue sections in this script yet.');
    // Weaker topics come up more often; never the one just practised twice in a row.
    const last = S.progress.sessions[0] && S.progress.sessions[0].topics[0];
    const weights = secs.map(s => (0.3 + (1 - stats(s, S.settings.role).mastery)) * (secTitle(s) === last && secs.length > 1 ? 0.15 : 1));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0), pick = secs[0];
    for (let i = 0; i < secs.length; i++) { r -= weights[i]; if (r <= 0) { pick = secs[i]; break; } }
    startSection(pick);
  }
  // The tutor answers in the script are Joe's; these are Cade's versions of the same questions (facts from his dialogue lines).
  const CADE_ANSWERS = [
    ['Ich heiße Joe.', 'Ich heiße Cade.'],
    ['Ich komme aus London.', 'Ich komme aus Derby.'],
    ['Ich wohne in Nottingham, in Lenton.', 'Ich wohne in Nottingham.'],
    ['Ich studiere Informatik.', 'Ich studiere Neurowissenschaften.'],
    ['Interessant, aber manchmal schwierig!', 'Das macht Spaß, weil der Professor klug und lustig ist.'],
    ['Ich lese gern, und ich gehe auch gern klettern.', 'Ich spiele Oboe und Geige. Ich übe morgens.'],
  ];
  const asRole = (answer, role) => role === 'C' ? (CADE_ANSWERS.find(a => a[0] === answer) || [null, answer])[1] : answer;
  function tutorSteps(role) {
    const out = [];
    for (const sec of S.script.sections) for (const card of sec.cards) {
      if (card.type !== 'qa') continue;
      out.push({ sec, kind: 'tutor', step: { prompt: { speaker: 'T', parts: [{ de: card.de, en: card.en }] }, response: { speaker: role, parts: [{ de: asRole(card.answer, role), en: '' }] } } });
    }
    return shuffle(out).slice(0, EXAM.tutorQuestions);
  }
  function startExam() {
    const secs = dialogue(), role = S.settings.role;
    if (!secs.length) return toast('No dialogue sections in this script yet.');
    const picked = shuffle(secs).slice(0, Math.min(EXAM.topics, secs.length));
    const queue = queueOf(picked);
    if (S.settings.examTutor) queue.push(...tutorSteps(role));
    startSession({ mode: 'exam', label: 'Exam run', topics: picked, queue });
  }
  function startWeak(list) {
    const items = list || weakSteps(S.settings.role);
    if (!items.length) return toast('No weak lines yet — rate your answers with 1 / 2 / 3 while practising.');
    startSession({ mode: 'weak', label: 'Weak lines', topics: Array.from(new Set(items.map(i => i.sec))), queue: items.map(i => ({ sec: i.sec, step: i.step, kind: i.kind })) });
  }

  // A question from the Fragen-Bank on the same topic — for the line after the script ends.
  // "Hobbies and free time" → Freizeit group, "Essen und Trinken" → Essen, "Alltag" → Alltag …
  const GROUP_OF = { personal: 'Personal info', studium: 'Studium', hobbi: 'Freizeit', freizeit: 'Freizeit', essen: 'Essen', familie: 'Familie', alltag: 'Alltag' };
  function followUp(sec, except) {
    except = except || [];
    const words = Object.keys(GROUP_OF).filter(k => sec.title.toLowerCase().includes(k)).map(k => GROUP_OF[k]);
    const bank = allCards().filter(c => c.type === 'phrase' && c.group && !except.includes(c.de));
    const match = bank.filter(c => words.includes(c.group));
    const pool = match.length ? match : bank;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return pick ? { de: pick.de, en: pick.en } : null;
  }

  function autoSpeak() {
    const s = S.session, item = s && s.queue[s.pos];
    if (s && S.settings.autoSpeak && s.phase === 'prompt' && item && item.step.prompt) speakTurn(item.step.prompt);
  }
  function reveal() {
    const s = S.session;
    if (!s || s.phase !== 'prompt') return;
    const item = s.queue[s.pos];
    s.think[s.pos] = Date.now() - s.shownAt;
    if (!item.step.response && !item.followUp) item.followUp = followUp(item.sec);
    s.phase = 'revealed';
    render();
  }
  function next() {
    const s = S.session;
    if (!s || s.phase !== 'revealed') return;
    if (s.pos < s.queue.length - 1) {
      s.pos++; s.phase = 'prompt'; s.shownAt = Date.now();
      render();
      autoSpeak();
    } else finish();
  }
  function rate(r) {
    const s = S.session;
    if (!s || s.phase !== 'revealed') return;
    const item = s.queue[s.pos];
    if (item.step.response) { s.ratings[s.pos] = r; ratings(s.role)[stepKey(s.role, item.step)] = r; saveProgress(); }
    next();
  }
  function back() {
    const s = S.session;
    if (!s || s.pos === 0) return;
    tts.stop();
    s.pos--; s.phase = 'prompt'; s.shownAt = Date.now();
    render();
    autoSpeak();
  }
  function finish() {
    const s = S.session;
    s.phase = 'done'; s.endedAt = Date.now();
    tts.stop();
    if (!s.logged) {
      s.logged = true;
      const counts = [0, 0, 0];
      Object.values(s.ratings).forEach(v => counts[v]++);
      S.progress.sessions.unshift({ ts: s.endedAt, mode: s.mode, topics: s.topics.map(secTitle), secs: Math.round((s.endedAt - s.startedAt) / 1000), counts, unrated: s.queue.length - counts[0] - counts[1] - counts[2] });
      S.progress.sessions = S.progress.sessions.slice(0, 30);
      saveProgress();
    }
    render();
  }
  function goHome() { tts.stop(); S.session = null; S.view = 'home'; render(); }

  // ------------------------------------------------------------------ rendering
  function render() {
    $$('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === S.view));
    const chip = $('#role-chip');
    chip.textContent = '';
    chip.dataset.role = S.settings.role;
    chip.append(icon('user', 14), ' as ' + NAMES[S.settings.role]);
    const app = $('#app');
    app.innerHTML = '';
    ({ home: renderHome, practice: renderPractice, cards: renderCards, reference: renderReference, import: renderImport })[S.view](app);
    const chat = $('#chat');
    if (chat) chat.scrollTop = chat.scrollHeight;
  }
  setInterval(() => { const s = S.session, el = $('#timer'); if (el && s) el.lastChild.nodeValue = ' ' + fmtTime(((s.phase === 'done' ? s.endedAt : Date.now()) - s.startedAt) / 1000); }, 500);

  function avatar(role) { return h('span', { class: 'avatar', 'data-role': role }, NAMES[role][0]); }
  const opensText = (sec, role) => (sec.turns[0].speaker === role ? 'you open' : NAMES[sec.turns[0].speaker] + ' opens');

  // ---- home
  function renderHome(app) {
    const role = S.settings.role, secs = dialogue();
    const weak = weakSteps(role).length;
    const totals = secs.reduce((n, s) => n + stats(s, role).steps.length, 0);
    const nailed = secs.reduce((n, s) => n + stats(s, role).counts[2], 0);
    const mastery = totals ? Math.round((100 * nailed) / totals) : 0;
    const opens = r => secs.filter(s => s.turns[0].speaker === r).length;

    const roleBtn = r => h('button', { class: 'role' + (role === r ? ' active' : ''), 'data-role': r, onclick: () => { S.settings.role = r; saveSettings(); render(); } },
      avatar(r),
      h('span', { class: 'role-text' }, h('strong', {}, 'As ' + NAMES[r]), h('small', {}, r === 'J' ? 'you answer Cade' : 'you answer Joe')),
      h('span', { class: 'role-meta' }, opens(r) + ' topic' + (opens(r) === 1 ? '' : 's') + ' where you open'),
      h('span', { class: 'check' }, icon('check', 14)));

    const action = (iconName, title, sub, onclick, disabled) => h('button', { class: 'btn action', onclick, disabled: !!disabled },
      icon(iconName, 20), h('span', { class: 'action-text' }, h('strong', {}, title), h('small', {}, sub)));

    const topics = secs.map(sec => {
      const st = stats(sec, role);
      const pct = st.steps.length ? (x => Math.round((100 * x) / st.steps.length)) : () => 0;
      return h('button', { class: 'topic', onclick: () => startSection(sec) },
        h('div', { class: 'topic-head' },
          h('span', { class: 'topic-num' }, sec.num || '•'),
          h('span', { class: 'topic-title' }, sec.title, sec.gloss ? h('span', { class: 'topic-gloss' }, sec.gloss) : null)),
        h('div', { class: 'topic-meta' }, h('span', {}, st.steps.length + ' exchanges'), h('span', {}, '~' + sec.estMinutes.toFixed(1) + ' min'), h('span', {}, opensText(sec, role))),
        h('div', { class: 'mastery', title: st.counts[2] + ' nailed · ' + st.counts[1] + ' nearly · ' + st.counts[0] + ' missed' },
          h('i', { class: 'm-good', style: 'width:' + pct(st.counts[2]) + '%' }),
          h('i', { class: 'm-nearly', style: 'width:' + pct(st.counts[1]) + '%' }),
          h('i', { class: 'm-missed', style: 'width:' + pct(st.counts[0]) + '%' })),
        st.unrated === st.steps.length ? h('div', { class: 'legend' }, 'not practised yet') :
          h('div', { class: 'legend' }, '✓ ' + st.counts[2] + ' · ~ ' + st.counts[1] + ' · ✗ ' + st.counts[0] + (st.unrated ? ' · ' + st.unrated + ' unrated' : '')));
    });

    const recent = (S.progress.sessions || []).slice(0, 6).map(x => h('li', {},
      h('span', { class: 'when' }, fmtDate(x.ts)),
      h('span', { class: 'what' }, x.topics.join(' + ')),
      h('span', { class: 'res' }, fmtTime(x.secs), ' · ', h('b', { class: 'c-good' }, '✓ ' + x.counts[2]), ' ', h('b', { class: 'c-nearly' }, '~ ' + x.counts[1]), ' ', h('b', { class: 'c-missed' }, '✗ ' + x.counts[0]))));

    app.append(h('div', { class: 'page' },
      hostedBanner(),
      h('section', { class: 'hero' },
        h('h1', {}, S.script.title || 'Oral practice'),
        S.script.subtitle ? h('p', { class: 'sub' }, S.script.subtitle) : null,
        h('p', { class: 'meta' }, secs.length + ' topics · ' + totals + ' lines to answer as ' + NAMES[role] + ' · ' +
          (nailed ? mastery + '% nailed' : 'no ratings yet — rate each answer after you reveal it'))),
      h('div', { class: 'section-title' }, 'Practising as', h('span', { class: 'hint' }, 'click to switch')),
      h('div', { class: 'role-picker' }, roleBtn('J'), roleBtn('C')),
      h('div', { class: 'section-title' }, 'Start'),
      h('div', { class: 'actions' },
        action('dice', 'Random topic', 'weak topics come up more often', startRandom),
        action('timer', 'Exam run', EXAM.topics + ' random topics' + (S.settings.examTutor ? ' + tutor questions' : '') + ' · ' + EXAM.minMin + '–' + EXAM.maxMin + ' min target', startExam),
        action('list', 'Full run', 'all ' + secs.length + ' topics in order', startFullRun, !secs.length),
        action('alert', 'Weak lines', weak ? weak + ' rated missed or nearly' : 'nothing flagged yet', () => startWeak(), !weak)),
      h('div', { class: 'section-title' }, 'Topics', h('span', { class: 'hint' }, 'Space = reveal · 1/2/3 = rate · ← = back')),
      h('div', { class: 'topics' }, topics.length ? topics : h('p', { class: 'lead' }, 'No J:/C: dialogue in this script yet. ', h('button', { class: 'btn btn-ghost', onclick: () => { S.view = 'import'; render(); } }, 'Import a script'))),
      h('div', { class: 'section-title' }, 'Recent runs'),
      h('ul', { class: 'recent' }, recent.length ? recent : h('li', { class: 'empty' }, 'Nothing yet — your runs appear here.'))));
  }

  // ---- practice
  function bubbleText(turn, showEnglish) {
    const out = turn.parts.map(p => h('p', { class: 'de' }, german(p.de)));
    const gloss = turn.parts.map(p => p.en).filter(Boolean);
    if (showEnglish && gloss.length) out.push(h('p', { class: 'en' }, gloss.join(' · ')));
    return out;
  }

  function renderPractice(app) {
    const s = S.session;
    if (!s) return renderHome(app);
    if (s.phase === 'done') window.scrollTo(0, 0);
    const lr = s.lastRender || {};
    const isNewStep = lr.pos !== s.pos;
    const isNewMe = lr.pos === s.pos && lr.phase === 'prompt' && s.phase === 'revealed';
    const listening = S.settings.listening && tts.ok;
    s.lastRender = { pos: s.pos, phase: s.phase };
    const item = s.queue[s.pos];
    const showEnglish = S.settings.showEnglish;

    const chat = h('div', { class: 'chat', id: 'chat' });
    let start = s.pos;
    while (start > 0 && s.queue[start - 1].sec === s.queue[start].sec) start--;
    for (let i = start; i <= s.pos; i++) {
      const it = s.queue[i];
      const enter = i === s.pos ? isNewStep : false;
      const meEnter = i === s.pos && isNewMe;
      if (i === start) {
        const sec = it.sec;
        const label = it.kind === 'tutor' ? 'Tutor questions' : (s.mode === 'exam' || s.mode === 'full') ? 'Thema ' + (s.topics.indexOf(sec) + 1) + ' · ' + sec.title : secTitle(sec);
        const who = it.kind === 'tutor' ? 'the tutor asks' : opensText(sec, s.role);
        chat.append(h('div', { class: 'divider' + (enter ? ' enter' : '') }, h('span', {}, label, h('small', {}, who))));
      }
      if (it.step.prompt) {
        const hidden = listening && i === s.pos && s.phase === 'prompt' && !s.textShown.has(i);
        const speaker = it.step.prompt.speaker;
        chat.append(h('div', {
          class: 'bubble partner enter-' + enter + ' p-' + speaker + (hidden ? ' hidden-text' : ''),
          onclick: hidden ? () => { s.textShown.add(i); render(); } : null,
        },
          h('div', { class: 'who' }, NAMES[speaker] || speaker),
          bubbleText(it.step.prompt, showEnglish),
          tts.ok ? h('button', { class: 'bub-speak', title: 'Hear this line (T)', onclick: e => { e.stopPropagation(); speakTurn(it.step.prompt); } }, icon('volume', 15)) : null,
          hidden ? h('div', { class: 'tap-hint' }, icon('ear', 16), 'Tap to show text') : null));
      } else {
        chat.append(h('div', { class: 'system' + (enter ? ' enter' : '') }, 'You open the conversation — say your line aloud, then reveal.'));
      }
      if (i < s.pos || s.phase !== 'prompt') {
        if (it.step.response) {
          const r = s.ratings[i];
          chat.append(h('div', { class: 'bubble me enter-' + meEnter + ' p-' + s.role },
            h('div', { class: 'who' }, NAMES[s.role], h('span', { class: 'tag' }, 'model answer')),
            bubbleText(it.step.response, showEnglish),
            r != null ? h('div', { class: 'rate-chip r-' + r }, ['✗ missed', '~ nearly', '✓ nailed'][r]) : null,
            tts.ok ? h('button', { class: 'bub-speak', title: 'Hear this line', onclick: e => { e.stopPropagation(); speakTurn(it.step.response); } }, icon('volume', 15)) : null));
        } else {
          const f = it.followUp;
          const sys = h('div', { class: 'system followup' + (i === s.pos && isNewMe ? ' enter' : '') },
            h('div', {}, 'No scripted reply after this — in the exam this is where you keep it going. Fire a follow-up:'),
            f ? h('div', { class: 'fu' }, german(f.de), f.en ? h('span', { class: 'en' }, '(' + f.en + ')') : null) : null,
            h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { const prev = it.followUp ? it.followUp.de : ''; it.followUp = followUp(it.sec, prev ? [prev] : []); render(); } }, 'Another one'));
          chat.append(sys);
        }
      } else {
        chat.append(h('div', { class: 'bubble me thinking enter-' + enter + ' p-' + s.role },
          h('div', { class: 'who' }, NAMES[s.role]),
          h('div', { class: 'dots' }, h('span'), h('span'), h('span')),
          h('div', { class: 'think-hint' }, 'your answer…')));
      }
    }

    const bar = h('div', { class: 'progress' }, s.queue.map((q, i) => h('i', {
      class: (s.ratings[i] != null ? ['r-missed', 'r-nearly', 'r-good'][s.ratings[i]] : '') + (i === s.pos && s.phase !== 'done' ? ' current' : '') + (i < s.pos || s.phase === 'done' ? ' past' : ''),
    })));

    app.append(h('div', { class: 'page practice no-fade' + (s.phase === 'done' ? ' done' : '') },
      h('div', { class: 'pr-head' },
        h('button', { class: 'btn btn-ghost', onclick: goHome, title: 'Home (Esc)' }, icon('home', 16), 'Home'),
        h('div', { class: 'pr-titles' },
          h('div', { class: 'pr-title' }, s.mode === 'section' ? s.label : s.label + ' · ' + s.topics.map(t => t.title).join(' + ')),
          h('div', { class: 'pr-sub' }, s.phase === 'done' ? 'complete' : 'exchange ' + (s.pos + 1) + ' of ' + s.queue.length + (listening ? ' · listening mode' : ''))),
        h('span', { class: 'spacer' }),
        h('span', { class: 'timer', id: 'timer', title: 'Elapsed time' }, icon('timer', 15), ' ' + fmtTime(((s.phase === 'done' ? s.endedAt : Date.now()) - s.startedAt) / 1000)),
        h('button', { class: 'icon-btn', title: 'Restart this run (R)', onclick: () => startSession({ mode: s.mode, label: s.label, topics: s.topics, queue: s.queue }) }, icon('refresh', 16))),
      bar,
      chat,
      s.phase === 'done' ? summaryPanel(s) : controls(s, item)));
  }

  function controls(s, item) {
    const speakBtn = (turn, label, title) => tts.ok && turn ? h('button', { class: 'btn btn-ghost', title, onclick: () => speakTurn(turn) }, icon('volume', 16), label) : null;
    if (s.phase === 'prompt') {
      return h('div', { class: 'controls' },
        speakBtn(item.step.prompt, 'Hear it again', 'Speak the line again (T)'),
        S.settings.listening && tts.ok && item.step.prompt && !s.textShown.has(s.pos) ? h('button', { class: 'btn btn-ghost', onclick: () => { s.textShown.add(s.pos); render(); } }, 'Show text') : null,
        h('span', { class: 'spacer' }),
        item.step.response ? null : h('span', { class: 'muted' }, 'keep the conversation alive'),
        h('button', { class: 'btn btn-primary btn-lg', onclick: reveal }, item.step.response ? 'Reveal answer' : 'Continue', kbd('space')));
    }
    return h('div', { class: 'controls' },
      h('button', { class: 'icon-btn', title: 'Back one exchange (←)', onclick: back, disabled: s.pos === 0 }, icon('left', 16)),
      item.step.response ? h('div', { class: 'rate-group', role: 'group', 'aria-label': 'How did it go?' },
        h('button', { class: 'btn btn-rate r-0', onclick: () => rate(0) }, icon('x', 16), 'Missed', kbd('1')),
        h('button', { class: 'btn btn-rate r-1', onclick: () => rate(1) }, '~', 'Nearly', kbd('2')),
        h('button', { class: 'btn btn-rate r-2', onclick: () => rate(2) }, icon('check', 16), 'Nailed', kbd('3'))) : null,
      speakBtn(item.step.response, 'Hear my line', 'Hear the model answer'),
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn btn-primary btn-lg', onclick: next }, s.pos < s.queue.length - 1 ? 'Next' : 'Finish', kbd('space')));
  }

  function summaryPanel(s) {
    const secs = Math.round((s.endedAt - s.startedAt) / 1000);
    const counts = [0, 0, 0];
    let unrated = 0;
    const think = [];
    s.queue.forEach((it, i) => {
      if (!it.step.response) return;
      const r = s.ratings[i];
      if (r == null) unrated++; else counts[r]++;
      if (s.think[i] != null) think.push({ ms: s.think[i], text: turnText(it.step.response) });
    });
    const slowest = think.slice().sort((a, b) => b.ms - a.ms)[0];
    const avgThink = think.length ? think.reduce((n, t) => n + t.ms, 0) / think.length / 1000 : 0;
    const minutes = secs / 60;
    let verdict;
    if (s.mode === 'exam') {
      verdict = minutes < EXAM.minMin ? 'below the ' + EXAM.minMin + ' min target — add follow-up questions and weil/denn reasons'
        : minutes <= EXAM.maxMin + 1 ? 'inside the ' + EXAM.minMin + '–' + EXAM.maxMin + ' min conversation window' : 'over the window — the examiner will stop you, that is fine';
    } else if (s.mode === 'full') verdict = 'every topic back to back — no time target here, just keep talking';
    else if (s.mode === 'section' && s.topics[0].estMinutes) {
      verdict = minutes < s.topics[0].estMinutes * 0.8 ? 'faster than exam pace — slow down and add reasons (weil / denn)'
        : minutes > s.topics[0].estMinutes * 1.7 ? 'lots of thinking time — fine while learning, tighten it before Monday' : 'about exam pace';
    } else verdict = 'quick fire round';
    const missedNow = s.queue.filter((it, i) => it.step.response && s.ratings[i] != null && s.ratings[i] <= 1);

    return h('div', { class: 'summary' },
      h('div', { class: 'sum-head' },
        h('div', null, h('h2', {}, 'Fertig!'), h('p', { class: 'muted' }, s.topics.map(t => t.title).join(' + '))),
        h('div', { class: 'sum-stats' },
          h('div', { class: 'stat' }, h('b', {}, fmtTime(secs)), h('small', {}, 'time')),
          h('div', { class: 'stat c-good' }, h('b', {}, counts[2]), h('small', {}, 'nailed')),
          h('div', { class: 'stat c-nearly' }, h('b', {}, counts[1]), h('small', {}, 'nearly')),
          h('div', { class: 'stat c-missed' }, h('b', {}, counts[0]), h('small', {}, 'missed')),
          think.length ? h('div', { class: 'stat' }, h('b', {}, avgThink.toFixed(1) + ' s'), h('small', {}, 'avg recall')) : null)),
      h('p', { class: 'verdict' }, icon('timer', 16), verdict),
      slowest ? h('p', { class: 'verdict' }, icon('alert', 16), 'Slowest recall (' + (slowest.ms / 1000).toFixed(1) + ' s): ', h('q', {}, slowest.text)) : null,
      unrated ? h('p', { class: 'verdict muted' }, unrated + ' answer' + (unrated === 1 ? '' : 's') + ' left unrated — ratings feed the Weak lines mode.') : null,
      h('div', { class: 'controls' },
        h('button', { class: 'btn', onclick: () => startSession({ mode: s.mode, label: s.label, topics: s.topics, queue: s.queue }) }, icon('refresh', 16), 'Restart', kbd('R')),
        missedNow.length ? h('button', { class: 'btn', onclick: () => startWeak(missedNow) }, icon('alert', 16), 'Practise the ' + missedNow.length + ' I missed') : null,
        s.mode === 'section' ? nextSectionBtn(s) : null,
        s.mode === 'exam' ? h('button', { class: 'btn', onclick: startExam }, icon('dice', 16), 'New exam run') : null,
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn btn-ghost', onclick: startRandom }, icon('dice', 16), 'Random topic'),
        h('button', { class: 'btn btn-primary', onclick: goHome }, icon('home', 16), 'Home')));
  }
  function nextSectionBtn(s) {
    const secs = dialogue(), i = secs.indexOf(s.topics[0]);
    if (i < 0) return null;
    const nxt = secs[(i + 1) % secs.length];
    return h('button', { class: 'btn btn-primary', onclick: () => startSection(nxt) }, 'Next: ' + nxt.title, icon('right', 16));
  }

  // ---- cards (flashcards)
  function makeDeck(filter) {
    const cards = allCards().filter(c => !filter || cardGroup(c) === filter);
    return { all: cards, queue: S.deck && S.deck.shuffle ? shuffle(cards) : cards.slice(), total: cards.length, revealed: false, filter: filter || 'all', shuffle: !!(S.deck && S.deck.shuffle) };
  }
  const cardGroup = c => c.sec.title + (c.group ? ' · ' + c.group : '');
  function setView(view) {
    if (view === 'practice' && S.session) { S.view = 'practice'; return render(); }
    if (view === 'practice') tts.stop();
    if (view === 'cards' && !S.deck) S.deck = makeDeck();
    S.view = view;
    render();
  }

  function renderCards(app) {
    const d = S.deck, card = d.queue[0];
    const groups = Array.from(new Set(allCards().map(cardGroup)));
    const chips = h('div', { class: 'chips' },
      h('button', { class: 'chip' + (d.filter === 'all' ? ' active' : ''), onclick: () => { S.deck = makeDeck(); render(); } }, 'All · ' + allCards().length),
      groups.map(g => h('button', { class: 'chip' + (d.filter === g ? ' active' : ''), onclick: () => { S.deck = makeDeck(g); render(); } }, g + ' · ' + allCards().filter(c => cardGroup(c) === g).length)));
    const done = d.total - d.queue.length;

    const face = (cls, kicker, big, sub, speak) => h('div', { class: 'face ' + cls },
      kicker ? h('div', { class: 'kicker' }, kicker) : null,
      h('div', { class: 'big' }, big),
      sub || null,
      speak || null);

    let cardEl, controls;
    if (card) {
      const cue = card.en ? card.en : cloze(card.de);
      const front = face('front', cardGroup(card), card.type === 'qa' ? h('span', null, german(card.de), card.en ? h('div', { class: 'sub' }, '(' + card.en + ')') : null) : '“' + cue + '”',
        h('div', { class: 'tap' }, card.type === 'qa' ? 'your answer?' : 'say it in German'));
      const back = face('back', card.type === 'qa' ? 'Your answer' : 'German', german(card.type === 'qa' ? card.answer : card.de),
        card.type === 'qa' ? null : h('div', { class: 'sub' }, '“' + card.en + '”'),
        tts.ok ? h('button', { class: 'btn btn-ghost btn-sm', onclick: e => { e.stopPropagation(); tts.speak(speechText(card.type === 'qa' ? card.answer : card.de)); } }, icon('volume', 16), 'Hear it') : null);
      cardEl = h('div', { class: 'flashcard' + (d.revealed ? ' flipped' : ''), onclick: deckFlip },
        h('div', { class: 'flashcard-inner' }, front, back));
      controls = d.revealed
        ? h('div', { class: 'controls deck-controls' },
          h('button', { class: 'btn btn-rate r-0', onclick: () => deckAnswer(false) }, icon('x', 16), 'Again', kbd('1')),
          h('button', { class: 'btn btn-rate r-2', onclick: () => deckAnswer(true) }, icon('check', 16), 'Got it', kbd('2')))
        : h('div', { class: 'controls deck-controls' }, h('span', { class: 'muted' }, 'Think, say it aloud, then flip'), h('span', { class: 'spacer' }), h('button', { class: 'btn btn-primary', onclick: deckFlip }, 'Flip', kbd('space')));
    } else {
      cardEl = h('div', { class: 'flashcard done' }, h('div', { class: 'face front' }, h('div', { class: 'kicker' }, 'Geschafft!'), h('div', { class: 'big' }, 'All ' + d.total + ' cards done'), h('div', { class: 'tap' }, 'Shuffle and go again?')));
      controls = h('div', { class: 'controls deck-controls' }, h('button', { class: 'btn btn-primary', onclick: () => { S.deck = makeDeck(d.filter === 'all' ? null : d.filter); render(); } }, icon('refresh', 16), 'Restart deck'));
    }

    app.append(h('div', { class: 'page narrow deck' },
      h('div', { class: 'deck-head' },
        h('div', null, h('h1', {}, 'Cards'), h('p', { class: 'muted' }, 'Survival phrases, the Fragen-Bank and tutor questions pulled from the script.')),
        h('div', { class: 'deck-tools' },
          h('span', { class: 'counter' }, card ? done + 1 + ' / ' + d.total : d.total + ' / ' + d.total),
          h('button', { class: 'icon-btn' + (d.shuffle ? ' on' : ''), title: 'Shuffle', onclick: () => { S.deck.shuffle = !d.shuffle; S.deck = makeDeck(d.filter === 'all' ? null : d.filter); render(); } }, icon('dice', 16)))),
      chips,
      cardEl,
      controls));
  }
  const cloze = de => String(de).replace(/[A-Za-zÄÖÜäöüß]+/g, w => w[0] + '…');
  function deckFlip() { const d = S.deck; if (!d.queue.length) return; d.revealed = !d.revealed; render(); }
  function deckAnswer(got) {
    const d = S.deck;
    if (!d.revealed) return deckFlip();
    const card = d.queue.shift();
    if (!got) d.queue.push(card);
    d.revealed = false;
    render();
  }

  // ---- reference
  function renderReference(app) {
    const info = S.custom
      ? 'Imported ' + (S.custom.importedAt ? fmtDate(S.custom.importedAt) : '') + ' from “' + S.custom.name + '”'
      : hostedText ? 'Shared script from the site' : 'Offline copy of the shared script';
    const page = h('div', { class: 'page narrow ref' },
      hostedBanner(),
      h('div', { class: 'deck-head' },
        h('div', null, h('h1', {}, 'Script'), h('p', { class: 'muted' }, S.script.title, ' · ', info, ' · ', S.script.turnCount, ' dialogue lines')),
        h('span', { class: 'controls' },
          h('a', { class: 'btn btn-ghost', href: EDIT_URL, target: '_blank', rel: 'noopener', title: 'Opens script.txt on GitHub — edit, then commit' }, icon('edit', 16), 'Edit shared script'),
          h('button', { class: 'btn btn-ghost', onclick: copyScript }, icon('copy', 16), 'Copy text'))));
    S.script.prefaceBlocks.forEach(renderBlock.bind(null, page));
    S.script.sections.forEach(sec => {
      const details = h('details', { open: sec.turns.length ? 'open' : null },
        h('summary', null, h('span', { class: 'topic-num' }, sec.num || '•'),
          h('span', { class: 'topic-title' }, secTitle(sec), sec.gloss ? h('span', { class: 'topic-gloss' }, sec.gloss) : null),
          h('span', { class: 'spacer' }),
          sec.turns.length ? h('span', { class: 'pill' }, sec.turns.length + ' lines · ~' + sec.estMinutes.toFixed(1) + ' min') : sec.cards.length ? h('span', { class: 'pill' }, sec.cards.length + ' cards') : null));
      const body = h('div', { class: 'ref-body' });
      const notes = new Set(sec.notes);
      sec.blocks.forEach(b => {
        if (b.type === 'turn') {
          const t = b.turn;
          body.append(h('div', { class: 'turn p-' + t.speaker },
            h('span', { class: 'sp' }, NAMES[t.speaker] || t.speaker),
            h('div', null, t.parts.map(p => h('div', { class: 'turn-part' }, h('p', { class: 'de' }, german(p.de)), p.en ? h('p', { class: 'en' }, p.en) : null)))));
        } else if (b.type === 'para' && notes.has(b.text)) body.append(h('p', { class: 'note' }, b.text));
        else renderBlock(body, b);
      });
      details.append(body);
      page.append(details);
    });
    app.append(page);
  }
  function renderBlock(parent, b) {
    if (b.type === 'para') parent.append(h('p', {}, b.text));
    else if (b.type === 'list') parent.append(h('ul', {}, b.items.map(i => h('li', null, german(i)))));
    else if (b.type === 'table') {
      const [head, ...rows] = b.rows;
      parent.append(h('table', null,
        h('thead', null, h('tr', null, head.map(c => h('th', null, c)))),
        h('tbody', null, rows.map(r => h('tr', null, r.map(c => h('td', null, c)))))));
    }
  }
  function copyScript() {
    const text = S.custom ? S.custom.text : (hostedText || DEFAULT_TEXT);
    navigator.clipboard.writeText(text).then(() => toast('Script text copied'), () => toast('Clipboard blocked — select the text in the Import tab instead'));
  }

  // ---- import
  function renderImport(app) {
    const cur = h('div', { class: 'card current' },
      h('div', { class: 'kicker' }, 'Currently loaded'),
      h('div', null, h('strong', null, S.script.title || 'Untitled'), h('div', { class: 'muted' },
        S.custom ? 'Imported ' + (S.custom.importedAt ? fmtDate(S.custom.importedAt) : '') + ' from “' + S.custom.name + '”' : (hostedText ? 'Shared script from the site' : 'Offline copy of the shared script') + ' — edit it with “Edit shared script” below'),
        h('div', { class: 'pill-row' },
          h('span', { class: 'pill' }, S.script.dialogueCount + ' dialogue sections'),
          h('span', { class: 'pill' }, S.script.turnCount + ' J/C lines'),
          h('span', { class: 'pill' }, allCards().length + ' cards'))),
      h('div', { class: 'controls' },
        h('a', { class: 'btn btn-ghost btn-sm', href: EDIT_URL, target: '_blank', rel: 'noopener' }, icon('edit', 14), 'Edit shared script'),
        S.custom ? h('button', { class: 'btn btn-ghost btn-sm', onclick: resetScript }, 'Use the shared script') : null));

    const ta = h('textarea', { id: 'imp-text', spellcheck: 'false', value: imp.text, placeholder: 'Paste the script here — or drop the .docx on the left.\n\n1. Personal info\nC: Hallo, wie geht\'s, Joe? (hi Joe, how are you?)\nJ: Mir geht es gut, danke. Und dir?' });
    ta.addEventListener('input', () => { imp.text = ta.value; imp.parsed = null; imp.name = ''; $('#imp-status').textContent = 'Text changed — parse it to preview.'; $('#imp-apply').disabled = true; });

    const drop = h('div', { class: 'dropzone', id: 'dropzone', tabindex: '0', role: 'button', onclick: () => $('#imp-file').click(), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#imp-file').click(); } } },
      icon('upload', 26), h('div', null, h('strong', {}, 'Drop a .docx here'), h('div', { class: 'muted' }, 'or click to choose — .docx, .txt, .md')));
    ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => { const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) readFile(f); });
    const file = h('input', { id: 'imp-file', type: 'file', accept: '.docx,.txt,.md,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document', hidden: true,
      onchange: e => { const f = e.target.files && e.target.files[0]; if (f) readFile(f); e.target.value = ''; } });

    app.append(h('div', { class: 'page narrow' },
      h('h1', {}, 'Import a script'),
      h('p', { class: 'lead' }, 'To change the script for everyone, use ', h('a', { href: EDIT_URL, target: '_blank', rel: 'noopener' }, 'Edit shared script'), ' on GitHub. This tab is for trying a version in this browser only. The parser finds the sections and the ', h('code', null, 'J:'), ' / ', h('code', null, 'C:'), ' lines on its own — no tags needed.'),
      hostedBanner(),
      cur,
      h('div', { class: 'import-grid' },
        h('div', { class: 'card' }, h('h2', null, '1 · Paste or upload'), drop, file, h('div', { class: 'or' }, 'or paste'), ta,
          h('div', { class: 'controls' }, h('button', { class: 'btn btn-primary', id: 'imp-parse', onclick: parseImport }, 'Parse & preview'), h('span', { class: 'muted', id: 'imp-status' }, 'Consecutive lines by the same speaker are joined into one turn.'))),
        h('div', { class: 'card' }, h('h2', null, '2 · Check the preview'), h('div', { id: 'imp-preview' }, previewContent()))),
      h('details', { class: 'card help' },
        h('summary', null, 'How the text is read'),
        h('ul', null,
          h('li', null, h('code', null, '# Heading'), ' or a numbered line like ', h('code', null, '1. Personal info'), ' starts a section. A short unnumbered line (', h('code', null, 'Notfall-Koffer (emergency kit)'), ') works too.'),
          h('li', null, h('code', null, 'J: …'), ' and ', h('code', null, 'C: …'), ' are the speakers. A trailing bracket is the English gloss: ', h('code', null, 'C: Wie heißt du? (what\'s your name?)')),
          h('li', null, 'Lines starting ', h('code', null, '- '), ' are bullets. Bullets of the form ', h('code', null, 'German (english)'), ' become flashcards; ', h('code', null, 'Question (gloss) → Answer'), ' becomes a tutor card; items separated by ', h('code', null, ' · '), ' are split into one card each.'),
          h('li', null, 'Lines like ', h('code', null, '| a | b |'), ' are table rows. Everything else is reference text shown on the Script tab.')))));
  }
  function previewContent() {
    if (!imp.parsed) return h('p', { class: 'muted' }, 'Nothing parsed yet.');
    const d = imp.parsed;
    return h('div', null,
      h('div', { class: 'preview-title' }, h('strong', null, d.title || 'Untitled'), d.subtitle ? h('div', { class: 'muted' }, d.subtitle) : null),
      h('table', { class: 'preview' },
        h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Section'), h('th', null, 'Content'))),
        h('tbody', null, d.sections.map(s => h('tr', { class: s.turns.length ? 'ok' : '' },
          h('td', null, s.num || '•'),
          h('td', null, s.title, s.gloss ? h('div', { class: 'muted' }, s.gloss) : null),
          h('td', null, s.turns.length ? s.turns.length + ' lines · J ' + s.counts.J + ' / C ' + s.counts.C + ' · ~' + s.estMinutes.toFixed(1) + ' min' : s.cards.length ? s.cards.length + ' cards' : 'reference'))))),
      d.warnings.length ? h('ul', { class: 'warnings' }, d.warnings.map(w => h('li', { class: w.level }, w.text))) : null,
      h('div', { class: 'controls' },
        h('button', { class: 'btn btn-primary', id: 'imp-apply', onclick: applyImport }, 'Use this script'),
        h('span', { class: 'muted' }, 'Ratings are keyed to each line\'s text, so unchanged lines keep their score.')));
  }
  async function readFile(f) {
    try {
      imp.name = f.name;
      const text = /\.docx$/i.test(f.name) ? await docxToText(await f.arrayBuffer()) : await f.text();
      imp.text = text; imp.parsed = null;
      const ta = $('#imp-text'); if (ta) ta.value = text;
      parseImport();
    } catch (e) { toast(e.message || 'Could not read that file'); }
  }
  function parseImport() {
    if (!imp.text.trim()) return toast('Paste some text or drop a file first.');
    try {
      imp.parsed = parseScript(imp.text, { name: imp.name || 'Pasted text' });
      render();
    } catch (e) { toast('Could not parse that text: ' + e.message); }
  }
  function applyImport() {
    const d = imp.parsed;
    store.set(LS.script, { name: d.meta.name, text: imp.text, importedAt: Date.now() });
    loadScript();
    S.deck = null; S.session = null; S.view = 'home';
    render();
    toast('Script updated: ' + d.dialogueCount + ' dialogue sections, ' + d.turnCount + ' lines' + (d.warnings.length ? ' — check Import for notes' : ''));
  }
  function resetScript() {
    store.del(LS.script);
    loadScript();
    S.deck = null; S.session = null; S.view = 'home';
    render();
    store.del(LS.scriptSeen);
    toast('Using the shared script');
  }

  // ---- settings
  function renderSettings() {
    $$('.modal-bg').forEach(m => m.remove());
    const voices = tts.german();
    const row = (title, sub, control) => h('div', { class: 'setting' }, h('label', null, h('strong', null, title), sub ? h('small', null, sub) : null), control);
    const sw = (key, label, disabled) => h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: S.settings[key], disabled: !!disabled, 'aria-label': label, onchange: e => { S.settings[key] = e.target.checked; saveSettings(); if (key === 'listening' && S.view === 'practice') render(); } }), h('span'));
    const seg = h('div', { class: 'seg' }, ['auto', 'dark', 'light'].map(t => h('button', { class: S.settings.theme === t ? 'active' : '', onclick: () => { S.settings.theme = t; saveSettings(); applyTheme(); renderSettings(); } }, t)));
    const voiceSel = h('select', { class: 'input', onchange: e => { S.settings.voiceURI = e.target.value; saveSettings(); } },
      h('option', { value: '' }, voices.length ? 'Best German voice' : 'No German voices found'),
      voices.map(v => h('option', { value: v.voiceURI, selected: v.voiceURI === S.settings.voiceURI }, v.name + ' (' + v.lang + ')')));
    const rate = h('input', { type: 'range', min: '0.6', max: '1.2', step: '0.05', value: S.settings.rate, 'aria-label': 'Speech rate', oninput: e => { S.settings.rate = Number(e.target.value); saveSettings(); $('#rate-val').textContent = Number(e.target.value).toFixed(2) + '×'; } });

    const close = () => { bg.remove(); render(); };
    const bg = h('div', { class: 'modal-bg', onclick: e => { if (e.target === bg) close(); } },
      h('div', { class: 'modal', role: 'dialog', 'aria-label': 'Settings' },
        h('div', { class: 'modal-head' }, h('h2', null, 'Settings'), h('button', { class: 'icon-btn', title: 'Close (Esc)', onclick: close }, icon('x', 16))),
        row('Theme', null, seg),
        row('English glosses', 'Show the grey translations under each line  ·  E', sw('showEnglish', 'English glosses')),
        row('Speak the partner\'s lines', 'Reads Cade/Joe aloud when a line appears', sw('autoSpeak', 'Auto speak', !tts.ok)),
        row('Listening mode', 'Blur the partner\'s text until you tap it  ·  L', sw('listening', 'Listening mode', !tts.ok)),
        row('Voice', voices.length ? null : 'No system voices yet — text-to-speech needs speech-dispatcher on Linux', voiceSel),
        row('Speed', null, h('div', { class: 'rate' }, rate, h('span', { id: 'rate-val', class: 'muted' }, Number(S.settings.rate).toFixed(2) + '×'))),
        row('Exam run ends with tutor questions', 'Three random questions from the Tutor-Fragen section', sw('examTutor', 'Tutor questions')),
        h('div', { class: 'shortcuts' },
          h('div', { class: 'kicker' }, 'Keyboard'),
          h('dl', null,
            h('dt', null, kbd('space')), h('dd', null, 'reveal → next'),
            h('dt', null, kbd('1'), kbd('2'), kbd('3')), h('dd', null, 'missed · nearly · nailed'),
            h('dt', null, kbd('←')), h('dd', null, 'back one exchange'),
            h('dt', null, kbd('R')), h('dd', null, 'restart run'),
            h('dt', null, kbd('T')), h('dd', null, 'hear the partner\'s line'),
            h('dt', null, kbd('E')), h('dd', null, 'toggle English'),
            h('dt', null, kbd('L')), h('dd', null, 'toggle listening mode'),
            h('dt', null, kbd('esc')), h('dd', null, 'home / close'))),
        h('div', { class: 'modal-foot' },
          h('span', { class: 'muted small' }, 'Progress lives in this browser (localStorage).'),
          h('button', { class: 'btn btn-danger btn-sm', onclick: () => { if (confirm('Forget every rating and run?')) { S.progress = { ratings: { J: {}, C: {} }, sessions: [] }; saveProgress(); close(); toast('Progress cleared'); } } }, 'Reset progress'))));
    document.body.append(bg);
  }

  // ------------------------------------------------------------------ keyboard
  document.addEventListener('click', e => { if (e.detail > 0 && e.target.closest('button')) e.target.closest('button').blur(); });
  document.addEventListener('keydown', e => {
    if ($('.modal-bg')) { if (e.key === 'Escape') { e.preventDefault(); $('.modal-bg').remove(); render(); } return; }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = e.target.closest && e.target.closest('button, a, [role="button"], summary');
    const s = S.session;
    const toggle = key => { S.settings[key] = !S.settings[key]; saveSettings(); render(); };

    if (S.view === 'practice' && s) {
      if (e.key === ' ' || e.key === 'Enter') { if (onButton) return; e.preventDefault(); if (s.phase === 'prompt') reveal(); else if (s.phase === 'revealed') next(); return; }
      if (s.phase === 'revealed' && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); rate(Number(e.key) - 1); return; }
      if (e.key === 'ArrowRight' && s.phase === 'revealed') { next(); return; }
      if (e.key === 'ArrowLeft' || e.key === 'Backspace') { e.preventDefault(); back(); return; }
      if (e.key === 'r' || e.key === 'R') { startSession({ mode: s.mode, label: s.label, topics: s.topics, queue: s.queue }); return; }
      if ((e.key === 't' || e.key === 'T') && s.queue[s.pos].step.prompt) { speakTurn(s.queue[s.pos].step.prompt); return; }
      if (e.key === 'e' || e.key === 'E') { toggle('showEnglish'); return; }
      if (e.key === 'l' || e.key === 'L') { if (tts.ok) toggle('listening'); return; }
      if (e.key === 'Escape') { goHome(); return; }
    } else if (S.view === 'cards' && S.deck) {
      if (e.key === ' ' || e.key === 'Enter') { if (onButton) return; e.preventDefault(); deckFlip(); return; }
      if (e.key === '1') { deckAnswer(false); return; }
      if (e.key === '2') { deckAnswer(true); return; }
      if (e.key === 'Escape') { setView('home'); return; }
    } else if (e.key === 'Escape' && S.view !== 'home') { setView('home'); }
    if (e.key === '?' || (e.key === '/' && e.shiftKey)) { e.preventDefault(); renderSettings(); }
  });

  // ------------------------------------------------------------------ boot
  function applyTheme() {
    const dark = S.settings.theme === 'dark' || (S.settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }
  function boot() {
    applyTheme();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    loadScript();
    tts.load();
    $('#btn-settings').append(icon('settings', 18));
    $('#btn-settings').addEventListener('click', renderSettings);
    $('#brand').addEventListener('click', goHome);
    $$('#tabs button').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
    $('#role-chip').addEventListener('click', goHome);
    render();
    loadHosted().then(() => { if (hostedChanged() && S.view === 'home') render(); });
  }
  boot();
})();
