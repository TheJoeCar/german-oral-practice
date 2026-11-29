/*
 * Oral Practice — script parser + .docx reader (no dependencies).
 *
 * A script is plain text. The parser understands:
 *   # Heading  /  "1. Heading"          → section
 *   J: German (English gloss)           → Joe speaks
 *   C: German (English gloss)           → Cade speaks
 *   - item                               → bullet
 *   | a | b |                            → table row
 *   German (gloss) → answer              → question/answer card
 *   German (gloss)  ·  German (gloss)    → phrase cards
 *
 * .docx files are converted to that text first (same rules as sync-embedded.py).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.OralParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SPEAKERS = { J: { key: 'J', name: 'Joe' }, C: { key: 'C', name: 'Cade' } };
  const SPEAKER_RE = /^[ _]*(J|C|Joe|Cade)[ _]*:[ _]*(.*)$/i;
  const LIST_RE = /^[-*•·]\s+(.+)$/;
  const HEADING_RE = /^#{1,6}\s+(.+)$/;
  // Exam pace used in the script's timing table: ~65 words/min + a pause per speaker change.
  const WORDS_PER_MIN = 65;
  const PAUSE_SECONDS = 1.2;
  // Words that never occur as standalone German words — used to keep English notes out of the cards.
  const ENGLISH = /\b(?:the|and|of|to|is|you|your|with|for|this|that|what|from|not|have|has|were|how|when|where|which|they|their|there|then|than|about|into|every|each|because|would|could|should|answer|question|questions|time|picture|pictures|topic|topics|minutes?|if)\b/i;

  const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const countWords = s => String(s || '').replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter(Boolean).length;

  /** Split "German text (English gloss)" into its parts. The *last* bracket group wins. */
  function splitGloss(s) {
    s = clean(s);
    const m = s.match(/^([\s\S]*?)\s*\(([^()]*)\)$/);
    if (m && m[1].trim()) return { de: clean(m[1]), en: m[2].trim() };
    return { de: s, en: '' };
  }

  function makeSection(id, title, rawTitle) {
    return {
      id: 's' + id, num: '', title: title || '', gloss: '', rawTitle: rawTitle || title || '',
      blocks: [], turns: [], notes: [], cards: [], summary: '',
      words: 0, estMinutes: 0, gaps: 0, counts: { J: 0, C: 0 },
    };
  }

  function openSection(doc, heading) {
    const t = splitGloss(heading);
    const sec = makeSection(doc.sections.length + 1, t.de, clean(heading));
    sec.gloss = t.en;
    const m = t.de.match(/^(\d+)\.?\s+(\S.*)$/);
    if (m) { sec.num = m[1]; sec.title = m[2]; }
    doc.sections.push(sec);
    return sec;
  }

  // "1. Personal info" is a heading unless the next line continues the numbering ("2. ...").
  function isNumberedHeading(line, lines, i) {
    const m = line.match(/^(\d{1,2})\.\s+(\S.*)$/);
    if (!m || line.length > 100 || SPEAKER_RE.test(line) || LIST_RE.test(line)) return false;
    const next = new RegExp('^' + (Number(m[1]) + 1) + '\\.\\s');
    for (let j = i + 1; j < lines.length; j++) {
      if (!lines[j]) continue;
      return !next.test(lines[j]);
    }
    return true;
  }

  // Pasted text without markup: a short unpunctuated line such as "Notfall-Koffer (emergency kit)" opens a section.
  // A gloss line ("Wie bitte? (sorry?)") keeps its bullet invisible but ends in punctuation before the bracket.
  function isBareHeading(line, afterFirstHeading) {
    if (!afterFirstHeading || line.length > 50 || !/^[A-ZÄÖÜ0-9]/.test(line)) return false;
    if (/[;:]/.test(line) || SPEAKER_RE.test(line) || LIST_RE.test(line) || /^\|/.test(line)) return false;
    const beforeGloss = line.replace(/\s*\([^()]*\)$/, '');
    return !/[.!?,…]$/.test(beforeGloss);
  }

  const isLabel = text => text.length <= 40 || /:\s*$/.test(text);

  // "Personal info: Wie heißt du? (name) · Woher kommst du? (origin)" → label + items
  function splitBag(item) {
    const m = item.match(/^([^:()]{2,40}):\s*(.+)$/);
    if (m) return { label: m[1].trim(), items: m[2].split(/\s+·\s+/) };
    if (/\s·\s/.test(item)) return { label: '', items: item.split(/\s+·\s+/) };
    return { label: '', items: [item] };
  }

  /** Flashcards from the bullets and phrase lists of a section that has no dialogue. */
  function extractCards(sec) {
    const cards = [];
    let label = '';
    const add = (item, fromPara) => {
      const arrow = item.match(/^([\s\S]*?)\s*→\s*([\s\S]+)$/);
      if (arrow) {
        const q = splitGloss(arrow[1]);
        if (!ENGLISH.test(q.de)) cards.push({ type: 'qa', de: q.de, en: q.en, answer: clean(arrow[2]), group: label });
        return;
      }
      const bag = splitBag(item);
      for (const it of bag.items) {
        if ((it.match(/\(/g) || []).length > 1) continue;      // word bank ("ein Mann (a man), eine Frau (a woman)") → reference only
        const g = splitGloss(it);
        // A plain paragraph only counts as a card when it carries a gloss — otherwise it is a note.
        if (!g.de || (fromPara && !g.en) || ENGLISH.test(g.de)) continue;
        cards.push({ type: 'phrase', de: g.de, en: g.en, group: bag.label || label });
      }
    };
    for (const b of sec.blocks) {
      if (b.type === 'para') {
        const before = cards.length;
        add(b.text, true);
        if (cards.length === before && isLabel(b.text)) label = b.text.replace(/:\s*$/, '').split(/\s+\(/)[0];
      } else if (b.type === 'list') {
        for (const item of b.items) add(item, false);
      }
    }
    return cards;
  }

  function parseScript(text, meta) {
    const lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n').map(l => l.trim());
    const doc = { title: '', subtitle: '', prefaceBlocks: [], sections: [], warnings: [], meta: meta || {} };
    const pre = makeSection(0, 'Script');
    let cur = pre;

    const last = () => cur.blocks[cur.blocks.length - 1];
    const pushPara = t => cur.blocks.push({ type: 'para', text: t });
    const pushList = t => { const b = last(); if (b && b.type === 'list') b.items.push(t); else cur.blocks.push({ type: 'list', items: [t] }); };
    const pushTable = cells => { const b = last(); if (b && b.type === 'table') b.rows.push(cells); else cur.blocks.push({ type: 'table', rows: [cells] }); };
    const pushTurn = (speaker, rest) => {
      const part = splitGloss(rest);
      const b = last();
      if (b && b.type === 'turn' && b.turn.speaker === speaker) b.turn.parts.push(part);
      else { const turn = { speaker, parts: [part] }; cur.blocks.push({ type: 'turn', turn }); cur.turns.push(turn); }
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      let m;
      if ((m = line.match(HEADING_RE))) { cur = openSection(doc, m[1]); continue; }
      if (isNumberedHeading(line, lines, i) || isBareHeading(line, cur !== pre)) { cur = openSection(doc, line); continue; }
      if ((m = line.match(LIST_RE))) { pushList(m[1]); continue; }
      if (/^\|.*\|\s*$/.test(line)) { pushTable(line.slice(1, -1).split('|').map(clean)); continue; }
      if ((m = line.match(SPEAKER_RE))) { pushTurn(m[1][0].toUpperCase(), m[2]); continue; }
      pushPara(line.replace(/^[☐☑✅]\s*/, ''));
    }

    // Content above the first heading: document title/subtitle — or a section if it holds dialogue.
    if (pre.turns.length) {
      pre.rawTitle = pre.title;
      doc.sections.unshift(pre);
    } else {
      const idx = pre.blocks.findIndex(b => b.type === 'para');
      if (idx >= 0) {
        doc.title = pre.blocks[idx].text;
        pre.blocks.splice(idx, 1);
        const nb = pre.blocks[idx];
        if (nb && nb.type === 'para' && nb.text.length < 120) { doc.subtitle = nb.text; pre.blocks.splice(idx, 1); }
      }
      doc.prefaceBlocks = pre.blocks;
    }

    for (const sec of doc.sections) {
      const paras = sec.blocks.filter(b => b.type === 'para').map(b => b.text);
      for (const t of sec.turns) {
        sec.counts[t.speaker] = (sec.counts[t.speaker] || 0) + 1;
        for (const p of t.parts) { sec.words += countWords(p.de); sec.gaps += (p.de.match(/\[[^\]]*\]/g) || []).length; }
      }
      sec.estMinutes = sec.turns.length ? sec.words / WORDS_PER_MIN + (sec.turns.length * PAUSE_SECONDS) / 60 : 0;
      if (sec.turns.length) { sec.summary = paras[0] || ''; sec.notes = paras.slice(1); }
      else sec.cards = extractCards(sec);

      const merged = sec.blocks.filter(b => b.type === 'turn' && b.turn.parts.length > 1);
      if (merged.length) {
        const names = merged.map(b => SPEAKERS[b.turn.speaker] ? SPEAKERS[b.turn.speaker].name : b.turn.speaker);
        doc.warnings.push({ level: 'info', text: '“' + sec.title + '”: joined ' + merged.length + ' pair(s) of consecutive lines by ' + Array.from(new Set(names)).join('/') + ' into one turn (check no reply is missing there).' });
      }
      if (sec.gaps) doc.warnings.push({ level: 'info', text: '“' + sec.title + '”: ' + sec.gaps + ' fill-in gap(s) like [ALTER JOE] still open.' });
      if (sec.turns.length === 1) doc.warnings.push({ level: 'warn', text: '“' + sec.title + '” has only one line.' });
    }

    // A lone leading heading (markdown H1) is the title; drop empty sections.
    const first = doc.sections[0];
    if (first && !first.blocks.length && !doc.title) doc.title = first.rawTitle || first.title;
    doc.sections = doc.sections.filter(s => s.blocks.length);

    doc.turnCount = doc.sections.reduce((n, s) => n + s.turns.length, 0);
    doc.dialogueCount = doc.sections.filter(s => s.turns.length).length;
    if (!doc.turnCount) doc.warnings.push({ level: 'warn', text: 'No J:/C: dialogue lines found — nothing to practise yet.' });
    return doc;
  }

  // ------------------------------------------------------------ .docx reading

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('this browser cannot decompress .docx — paste the text instead');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function zipEntry(buf, name) {
    const bytes = new Uint8Array(buf);
    const dv = new DataView(buf);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('not a zip archive');
    const count = dv.getUint16(eocd + 10, true);
    const cdOffset = dv.getUint32(eocd + 16, true);
    if (cdOffset === 0xffffffff || count === 0xffff) throw new Error('zip64 archives are not supported');
    let p = cdOffset;
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('corrupt zip directory');
      const method = dv.getUint16(p + 10, true);
      const compSize = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true);
      const extraLen = dv.getUint16(p + 30, true);
      const commentLen = dv.getUint16(p + 32, true);
      const localOffset = dv.getUint32(p + 42, true);
      const entryName = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commentLen;
      if (entryName !== name) continue;
      const start = localOffset + 30 + dv.getUint16(localOffset + 26, true) + dv.getUint16(localOffset + 28, true);
      const data = bytes.subarray(start, start + compSize);
      const decoder = new TextDecoder('utf-8');
      if (method === 0) return decoder.decode(data);
      if (method === 8) return decoder.decode(await inflateRaw(data));
      throw new Error('unsupported compression');
    }
    throw new Error('"' + name + '" not found');
  }

  function xmlToText(documentXml, stylesXml) {
    const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const parse = xml => new DOMParser().parseFromString(xml, 'application/xml');
    const doc = parse(documentXml);
    const headingStyles = new Set();
    if (stylesXml) {
      for (const s of parse(stylesXml).getElementsByTagNameNS(ns, 'style')) {
        const nameEl = s.getElementsByTagNameNS(ns, 'name')[0];
        const name = ((nameEl && nameEl.getAttribute('w:val')) || '').toLowerCase().replace(/\s+/g, '');
        if (/^(heading|title|subtitle|überschrift)/.test(name) || /heading|title/.test((s.getAttribute('w:styleId') || '').toLowerCase())) {
          headingStyles.add(s.getAttribute('w:styleId'));
        }
      }
    }
    const ancestor = (n, local) => { for (let p = n.parentNode; p; p = p.parentNode) if (p.namespaceURI === ns && p.localName === local) return p; return null; };
    const runText = r => {
      let out = '';
      for (const n of r.getElementsByTagName('*')) {
        if (n.namespaceURI !== ns) continue;
        if (n.localName === 't') out += n.textContent;
        else if (n.localName === 'tab') out += ' ';
        else if (n.localName === 'br' || n.localName === 'cr') out += ' ';
        else if (n.localName === 'noBreakHyphen') out += '\u2011';
      }
      return out;
    };
    const paraText = p => {
      let out = '';
      for (const r of p.getElementsByTagNameNS(ns, 'r')) {
        if (ancestor(r, 'p') !== p || ancestor(r, 'del')) continue;
        out += runText(r);
      }
      return clean(out);
    };
    const paraLine = p => {
      const text = paraText(p);
      if (!text) return null;
      const ppr = ancestor(p.getElementsByTagNameNS(ns, 'pPr')[0], 'p') === p ? p.getElementsByTagNameNS(ns, 'pPr')[0] : null;
      const styleEl = ppr && ppr.getElementsByTagNameNS(ns, 'pStyle')[0];
      const styleId = styleEl ? styleEl.getAttribute('w:val') : '';
      const isList = !!(ppr && ppr.getElementsByTagNameNS(ns, 'numPr').length);
      const outline = ppr && ppr.getElementsByTagNameNS(ns, 'outlineLvl')[0];
      if (headingStyles.has(styleId) || (outline && !isList)) return '# ' + text;
      return (isList ? '- ' : '') + text;
    };
    const out = [];
    const walk = container => {
      for (const el of container.children) {
        if (el.namespaceURI !== ns) continue;
        if (el.localName === 'p') { const l = paraLine(el); if (l != null) out.push(l); }
        else if (el.localName === 'tbl') {
          for (const tr of el.getElementsByTagNameNS(ns, 'tr')) {
            const cells = Array.from(tr.children).filter(c => c.localName === 'tc')
              .map(tc => clean(Array.from(tc.children).filter(c => c.localName === 'p').map(paraText).join(' ')));
            out.push('| ' + cells.join(' | ') + ' |');
          }
        } else if (el.localName === 'sdt') {
          const c = Array.from(el.children).find(x => x.localName === 'sdtContent');
          if (c) walk(c);
        }
      }
    };
    const body = doc.getElementsByTagNameNS(ns, 'body')[0];
    if (!body) throw new Error('not a Word document');
    walk(body);
    return out.join('\n');
  }

  /** .docx (ArrayBuffer/Uint8Array) → script text. Browser only (needs DOMParser + DecompressionStream). */
  async function docxToText(input) {
    const buf = input instanceof Uint8Array ? input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) : input;
    let documentXml;
    try { documentXml = await zipEntry(buf, 'word/document.xml'); }
    catch (e) { throw new Error('Could not read this as .docx (' + e.message + '). Old .doc files are not supported — re-save as .docx or paste the text.'); }
    let stylesXml = '';
    try { stylesXml = await zipEntry(buf, 'word/styles.xml'); } catch (e) { /* optional */ }
    return xmlToText(documentXml, stylesXml);
  }

  return { parseScript, docxToText, splitGloss, SPEAKERS, countWords };
});
