// Board paper, Maths Class X: the pattern of the CBSE sample paper (Mathematics, 2026-27), and choosing questions for it.
// 38 questions, 80 marks: A = 18 MCQ + 2 Assertion-Reason (1 mark), B = 5 × 2, C = 6 × 3, D = 4 × 5, E = 3 case studies × 4.
import { DEF_MARKS } from "./constants.js?v=5.10";

// chapter keys -> how the chapter may be named in the question bank (first match wins)
const CHAPS = [
  ["apps", "Applications of Trigonometry", /application.*trig|height.*distance/i],
  ["trig", "Trigonometry", /trigo/i],
  ["area", "Areas Related to Circles", /area.*circle|sector/i],
  ["sav", "Surface Areas and Volumes", /surface|volume|mensuration/i],
  ["real", "Real Numbers", /real\s*num/i],
  ["poly", "Polynomials", /polynomial/i],
  ["pair", "Pair of Linear Equations", /linear\s*eq|two\s*variable/i],
  ["quad", "Quadratic Equations", /quadratic/i],
  ["ap", "Arithmetic Progressions", /arithmetic|progression|^\s*a\.?\s*p\.?\s*$/i],
  ["coord", "Coordinate Geometry", /co-?\s?ordinate/i],
  ["tri", "Triangles", /triangle|similar/i],
  ["circ", "Circles", /circle|tangent/i],
  ["stat", "Statistics", /statistic|mean.*median/i],
  ["prob", "Probability", /probab/i]
];
const chapName = k => (CHAPS.find(c => c[0] === k) || [])[1] || "";
const chapKey = q => { for (const t of [q.chapter, q.concept]) { const c = CHAPS.find(x => x[2].test(t || "")); if (c) return c[0]; } return ""; };

// one line per question of the sample paper: chapter, level (e/m/h, our reading of the sample), "or" = has an internal choice
const P = (sec, kind, list) => list.split(" ").map(x => { const [ch, d, or] = x.split(":"); return { sec, kind, ch, d, or: !!or }; });
export const BLUEPRINT = [
  ...P("A", "MCQ", "real:m poly:m pair:m quad:m ap:e tri:e coord:e trig:e prob:m area:m sav:m stat:m prob:e coord:e area:m stat:e apps:m prob:m"),
  ...P("A", "AR", "coord:m poly:m"),
  ...P("B", "W", "real:m:or tri:m:or trig:m area:e prob:m"),
  ...P("C", "W", "real:e poly:m ap:h:or circ:m coord:m trig:h:or"),
  ...P("D", "W", "quad:m tri:m sav:h:or apps:m:or"),
  ...P("E", "CS", "pair:m circ:m stat:m")
];
export const SEC_MARKS = { A: 1, B: 2, C: 3, D: 5, E: 4 };
const LEVEL = { easy: 0, moderate: 1, hard: 2 }, WANT = { e: 0, m: 1, h: 2 };
const marksOf = q => +q.marks || DEF_MARKS[q.type] || 1;

// which place of the paper a question can take: "A|MCQ", "A|AR", "B|W" … or "" (not used in this paper)
export function placeOf(q) {
  const m = marksOf(q);
  if (q.type === "MCQ") return m === 1 ? "A|MCQ" : "";
  if (q.type === "AR") return "A|AR";
  if (q.type === "CS") return "E|CS";
  if (["VSA", "SA", "LA", "PR", "GR", "NUM", "M1"].includes(q.type)) return { 2: "B|W", 3: "C|W", 5: "D|W" }[m] || "";
  return "";
}
// the question already has its own "OR" choice inside
export const hasOwnOr = q => /(^|\n|[.?)\]$])\s*\(?OR\)?\s*(\n|$|(?=[A-Z$(]))/.test(String(q.text || ""));

// qs: every question of the chosen subject. Returns {slots: [{sec, a, b}], picked: [questions in paper order], missing: {A: n…}, swapped: [notes]}
export function choosePaper(qs, { isDup = () => false, caseItems = () => 0, avoid = new Set(), rnd = Math.random } = {}) {
  const pool = {};
  for (const q of qs) {
    const p = placeOf(q); if (!p || !String(q.text || "").trim()) continue;
    if (q.type === "MCQ" && !(q.oimg || []).some(Boolean) && (q.opts || []).filter(o => String(o || "").trim()).length < 4) continue;
    (pool[p] ??= []).push({ q, ch: chapKey(q), r: rnd() });
  }
  const used = [], take = c => { used.push(c); return c; };
  const free = c => !used.includes(c) && !used.some(u => isDup(u.q, c.q));
  const nCh = ch => used.filter(u => u.ch === ch).length;
  // lower is better: level first, then a figure that is mentioned but not there, then an inner OR where the paper has none
  const cost = (c, s, second) => {
    const lv = LEVEL[c.q.diff]; let k = lv === undefined ? 0.5 : Math.abs(lv - WANT[s.d]);
    if (/\b(given|adjoining|following|above|below)\s+(figure|fig\b|diagram)|\bin\s+(the\s+)?fig/i.test(c.q.text + " " + (c.q.case || "")) && !c.q.hasImg && !(c.q.oimg || []).some(Boolean)) k += 4;
    const or = s.kind === "W" && hasOwnOr(c.q); if (or && (second || !s.or)) k += 3;
    if (s.kind === "CS") { const n = caseItems(c.q); k += n === 3 ? 0 : n === 4 ? 1 : 2; }
    if (avoid.has(c.q.id)) k += 1.5;            // "make another paper": prefer questions the last one did not have
    return k + c.r * 0.4;
  };
  const best = (s, test, second) => (pool[s.sec + "|" + s.kind] || []).filter(test).map(c => ({ c, k: cost(c, s, second) })).sort((x, y) => x.k - y.k).map(x => x.c).find(free);
  const anyCh = (s, second) => { const list = (pool[s.sec + "|" + s.kind] || []).filter(free).map(c => ({ c, k: nCh(c.ch) * 2 + cost(c, s, second) })).sort((x, y) => x.k - y.k); return list.length ? list[0].c : null; };
  const slots = BLUEPRINT.map(s => ({ ...s, A: null, B: null }));
  // 1. the right chapter for every question; 2. gaps from other chapters; 3. the OR choices
  for (const s of slots) { const c = best(s, x => x.ch === s.ch); if (c) s.A = take(c); }
  for (const s of slots) if (!s.A) { const c = anyCh(s); if (c) { s.A = take(c); s.swap = true; } }
  const need = s => s.or && s.A && !hasOwnOr(s.A.q);
  for (const s of slots) if (need(s)) { const c = best(s, x => x.ch === s.A.ch, true); if (c) s.B = take(c); }
  for (const s of slots) if (need(s) && !s.B) { const c = anyCh(s, true); if (c) s.B = take(c); }
  const missing = {}, swapped = [], noOr = {}; let n = 0;
  for (const s of slots) {
    if (!s.A) { missing[s.sec] = (missing[s.sec] || 0) + 1; continue; }
    n++;
    if (s.swap) swapped.push({ n, want: chapName(s.ch), got: s.A.q.chapter || "" });
    if (need(s) && !s.B) noOr[s.sec] = (noOr[s.sec] || 0) + 1;
  }
  const ok = slots.filter(s => s.A);
  return { slots: ok.map(s => ({ sec: s.sec, a: s.A.q.id, b: s.B ? s.B.q.id : "" })), picked: ok.flatMap(s => [s.A.q, ...(s.B ? [s.B.q] : [])]), missing, swapped, noOr };
}

// CBSE session: April to March
export const session = (d = new Date()) => { const y = d.getFullYear() - (d.getMonth() < 3 ? 1 : 0); return `${y} – ${String(y + 1).slice(2)}`; };
export const paperTitle = subj => /basic/i.test(subj) ? "MATHEMATICS BASIC (241)" : "MATHEMATICS STANDARD (041)";

// General instructions, with the numbers of this paper. secs: {A: {from, to, mcq, ar}, B: {from, to, or} …}
export function instructions(secs, total) {
  const L = Object.keys(secs), W = ["", "one", "two", "three", "four", "five"], rng = (a, b) => a === b ? `Question number ${a} is` : `Question number ${a} ${b - a === 1 ? "and" : "to"} ${b} are`;
  const and = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  const out = [`This Question paper contains ${total} questions. All questions are compulsory.`,
    `This Question paper is divided into ${W[L.length]} Section${L.length > 1 ? "s" : ""} – ${and(L)}.`];
  const A = secs.A;
  if (A) { const m = A.from + A.mcq - 1, p = [];
    if (A.mcq) p.push(`${rng(A.from, m)} Multiple Choice Questions (MCQs)`);
    if (A.ar) p.push(`${rng(m + 1, A.to)} Assertion - Reason based questions`);
    out.push(`In Section A, ${p.join(" and ")} of 1 mark each.`); }
  for (const [s, t] of [["B", "Very Short Answer (VSA)"], ["C", "Short Answer (SA)"], ["D", "Long Answer (LA)"]])
    if (secs[s]) out.push(`In Section ${s}, ${rng(secs[s].from, secs[s].to)} ${secs[s].n === 1 ? `a ${t}-type question, carrying ${SEC_MARKS[s]} marks` : `${t}-type questions, carrying ${SEC_MARKS[s]} marks each`}.`);
  if (secs.E) out.push(`In Section E, ${rng(secs.E.from, secs.E.to)} ${secs.E.n === 1 ? "a case study-based question carrying 4 marks" : "case study-based questions carrying 4 marks each"}.`);
  const or = ["B", "C", "D"].filter(s => secs[s] && secs[s].or).map(s => `${secs[s].or} question${secs[s].or > 1 ? "s" : ""} in Section ${s}`);
  out.push("There is no overall choice." + (or.length ? ` However, an internal choice has been provided in ${and(or)}.` : "") + (secs.E && secs.E.or ? " Internal choice is also given inside the case studies where shown." : ""));
  out.push("Draw neat and clean figures wherever required. Take $\\pi = \\frac{22}{7}$ wherever required, if not stated.", "Use of calculators is not allowed.");
  return out;
}
