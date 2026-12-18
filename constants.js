// Fixed lists used across the app
// Internal codes stay short; VSA / SA / LA are the old names of 2 / 3 / 5 Marker, so old questions keep working
export const TYPES={MCQ:"MCQ",MCQJ:"MCQ – JEE/NEET",FB:"Fill in the Blanks",TF:"True / False",AR:"Assertion / Reason",GR:"Give Reason",NUM:"Numerical Type",
  M1:"1 Marker",VSA:"2 Marker",SA:"3 Marker",PR:"Proof",CS:"Case Study",LA:"5 Marker"};
export const TYPE_ORDER=["MCQ","MCQJ","FB","TF","AR","GR","NUM","M1","VSA","SA","PR","CS","LA"];
export const DEF_MARKS={MCQ:1,MCQJ:4,FB:1,TF:1,AR:1,GR:1,NUM:4,M1:1,VSA:2,SA:3,PR:3,CS:4,LA:5};
// answers short enough for the answer-key table
export const KEY_TABLE=new Set(["MCQ","MCQJ","FB","TF","AR","NUM"]);
export const isMCQ=t=>t==="MCQ"||t==="MCQJ";
// proving questions never appear in the answer key (old ones were tagged, new ones are type PR)
export const isProof=q=>q.type==="PR"||!!q.proof;
// "t", "true", "T" -> "True"
export const tfAns=a=>/^\s*t(rue)?\s*$/i.test(a||"")?"True":/^\s*f(alse)?\s*$/i.test(a||"")?"False":(a||"");
export const AR_OPTS=["Both A and R are true and R is the correct explanation of A.","Both A and R are true but R is not the correct explanation of A.","A is true but R is false.","A is false but R is true."];
export const CLASSES=[9,10,11,12];

// Plain "JEE" is not offered: typed "JEE" is read as JEE Main.
// Where a question comes from. A question can have several, each with an optional year.
export const SOURCES = ["NCERT", "NCERT Exemplar", "CBSE PYQ", "CBSE Sample Paper", "JEE Main", "JEE Advanced", "NEET", "Other"];
const SRC_ALIAS = [[/exemplar/i, "NCERT Exemplar"], [/sample\s*paper|\bsqp\b/i, "CBSE Sample Paper"], [/\bpyq\b|cbse|board/i, "CBSE PYQ"],
  [/jee\s*adv|\badvanced\b|iit\s*jee/i, "JEE Advanced"], [/jee\s*mains?\b|\bmains?\b|jee/i, "JEE Main"], [/neet|aipmt/i, "NEET"], [/ncert/i, "NCERT"], [/other/i, "Other"]];
// "NEET 2019, NCERT Exemplar" -> [{s:"NEET",y:"2019"},{s:"NCERT Exemplar",y:""}]
export function parseSources(text, yearDefault) {
  const out = [];
  for (const part of String(text || "").split(/[,;|]+|\s+&\s+|\s+and\s+/i)) {
    const p = part.trim(); if (!p) continue;
    const hit = SRC_ALIAS.find(([re]) => re.test(p)); if (!hit) continue;
    const y = (p.match(/\b(19|20)\d{2}\b/) || [])[0] || "";
    if (!out.some(x => x.s === hit[1] && x.y === y)) out.push({ s: hit[1], y });
  }
  if (out.length === 1 && !out[0].y && yearDefault && /^(19|20)\d{2}$/.test(String(yearDefault).trim())) out[0].y = String(yearDefault).trim();
  return out;
}
export const srcText = q => (q.src || []).map(x => (x.y ? `${x.s} ${x.y}` : x.s)).join(", ");
// Source tag printed on worksheets: "Other" is left out, so a question with only "Other" prints no tag
export const srcPrint = q => srcText({ src: (q.src || []).filter(x => x.s !== "Other") });

// ===== Case study =====
// A case study keeps its passage in q.case (picture: the question's diagram) and an optional title in q.ctitle.
// Its sub-questions sit in q.text, written like this (any number of them; options, pictures and OR are optional):
//   Q1. Question text
//   [Diagram: picture for Q1]
//   (a) …   (b) …   (c) …   (d) …
//   Answer: (b)
//   Q2. Written question
//   Answer: 2.5 m/s
//   OR
//   Q2. The other choice for Q2
// Sub-question pictures: q.oimg[k] = aspect ratio (0 = none), picture "<id>_o<k>"; k counts the sub-questions
// in order of writing, an OR choice right after its question.
// Old case studies (one sub-question per line, no numbers) still read as one sub-question per line.
const CS_Q = /^Q(?:ues(?:tion)?)?\.?\s*(\d{1,2})\s*[.):\-–]?\s*(.*)$/i, CS_N = /^(\d{1,2})[.)]\s+(.*)$/;
const CS_PIC = /^\[\s*(?:diagram|figure|fig\.?|image|picture|pic|photo)\b[^\]]*\]$/i;
const CS_ANS = /^ans(?:wer)?\s*[.:\-–]\s*(.*)$/i;
const CS_OPT = /^\(([a-dA-D])\)\s*/;
const subStart = l => l.match(CS_Q) || l.match(CS_N);
export const isCaseSub = l => !!subStart(String(l || "").trim());
export const isCasePic = l => CS_PIC.test(String(l || "").trim());
export function parseCase(text) {
  const lines = String(text || "").split("\n").map(l => l.trim());
  if (!lines.some(subStart)) return { pre: "", items: lines.filter(Boolean).map((t, k) => ({ n: k + 1, text: t, opts: [], ans: "", pic: false, k, plain: true })) };
  const items = []; let cur = null, last = "text", orNext = false, pre = [], k = 0;
  for (const l of lines) {
    if (!l) continue;
    if (/^[-–(\s]*or[\s)–-]*$/i.test(l)) { orNext = true; continue; }
    const s = subStart(l);
    if (s) {
      const it = { n: +s[1], text: (s[2] || "").trim(), opts: [], ans: "", pic: false, k: 0, alt: null };
      if (orNext && items.length) { let p = items[items.length - 1]; while (p.alt) p = p.alt; p.alt = it; } else items.push(it);
      cur = it; orNext = false; last = "text"; continue;
    }
    if (!cur) { pre.push(l); continue; }
    if (CS_PIC.test(l)) { cur.pic = true; cur.picNote = l.replace(/^\[\s*|\s*\]$/g, ""); continue; }
    const a = l.match(CS_ANS); if (a) { cur.ans = a[1].trim(); last = "ans"; continue; }
    if (CS_OPT.test(l)) {          // "(a) one" or several on a line: "(a) one (b) two"
      const re = /(?:^|\s)\(([a-dA-D])\)\s*/g, parts = []; let m;
      while ((m = re.exec(l))) parts.push({ L: m[1].toLowerCase(), i: m.index, end: re.lastIndex });
      parts.forEach((p, j) => { cur.opts["abcd".indexOf(p.L)] = l.slice(p.end, j + 1 < parts.length ? parts[j + 1].i : undefined).trim(); last = "opt" + "abcd".indexOf(p.L); });
      continue;
    }
    if (last === "ans") cur.ans += " " + l;
    else if (last.startsWith("opt")) cur.opts[+last.slice(3)] += " " + l;
    else cur.text += (cur.text ? "\n" : "") + l;
  }
  // number the picture slots and tidy each sub-question
  const tidy = it => { it.k = k++; it.opts = [0, 1, 2, 3].map(i => it.opts[i] || "");
    it.mcq = it.opts.filter(Boolean).length >= 2;
    const m = it.ans.match(/^\(?([a-dA-D])\)?(?:[\s.,;]|$)/); if (it.mcq && m) it.ans = m[1].toLowerCase();
    if (it.alt) tidy(it.alt); };
  items.forEach(tidy);
  return { pre: pre.join("\n"), items };
}
// every sub-question in picture-slot order (OR choices included)
export const caseSlots = items => items.flatMap(it => { const out = []; for (let x = it; x; x = x.alt) out.push(x); return out; });
// One sub-question back into the paste format (pic: true writes a [Diagram] line)
export function caseItemText(it, n, pic) {
  const out = [`Q${n}. ${it.text}`];
  if (pic) out.push(`[Diagram: ${it.picNote && !/^diagram$/i.test(it.picNote) ? it.picNote.replace(/^(diagram|figure|image|picture|pic|photo)\s*:\s*/i, "") : `picture for Q${n}`}]`);
  if (it.mcq) it.opts.forEach((o, i) => out.push(`(${"abcd"[i]}) ${o}`));
  if (it.ans) out.push(`Answer: ${it.mcq && /^[abcd]$/.test(it.ans) ? `(${it.ans})` : it.ans}`);
  return out.join("\n");
}
// A whole pasted block: "Case Study: title", passage, Q1 … "End Case Study" -> {title, passage, pic, subs}
export function parseCaseBlock(raw) {
  const lines = String(raw || "").replace(/\r/g, "").split("\n");
  let i = 0; while (i < lines.length && !lines[i].trim()) i++;
  const head = (lines[i] || "").trim().match(/^case\s*study\b\s*(?:\d+\s*)?[:.\-–]?\s*(.*)$/i);
  if (!head) return null;
  i++;
  const title = head[1].trim(), passage = [], subs = []; let pic = false, inSubs = false;
  for (; i < lines.length; i++) {
    const l = lines[i].trim();
    if (/^end\s*(of\s*)?case\s*study\b/i.test(l)) break;
    if (!inSubs && subStart(l)) inSubs = true;
    if (inSubs) subs.push(lines[i]);
    else if (CS_PIC.test(l)) pic = true;
    else passage.push(l);
  }
  return { title, passage: passage.join("\n").replace(/^\n+|\n+$/g, "").replace(/\n{3,}/g, "\n\n"), pic, subs: subs.join("\n").trim() };
}
