// Wave Worksheets — main app
import { createApi, DEMO } from "./api.js?v=5.10";
import { APP, MODE } from "./config.js";
const OFFLINE = MODE === "offline";
// Inside the Android app (APK) the page talks to the phone through this bridge
const BRIDGE = window.AndroidBridge || null;
const blobToB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); });
import { TYPES, TYPE_ORDER, DEF_MARKS, KEY_TABLE, isMCQ, isProof, tfAns, AR_OPTS, CLASSES, DIFFS, diffOf, SOURCES, parseSources, srcText, srcPrint, parseCase, caseSlots, caseItemText, parseCaseBlock, isCaseSub, isCasePic, questionsText } from "./constants.js?v=5.10";
import { SAMPLE } from "./sample-questions.js?v=5.10";
import { defaultSyllabus, mergeChapterMap, addFromQuestions, cleanSyllabus, findItem } from "./syllabus.js?v=5.10";
import { choosePaper, placeOf, hasOwnOr, session, paperTitle, instructions, SEC_MARKS } from "./board-paper.js?v=5.10";
// App version: change it (here, in index.html and in version.json) with every update
const APP_VERSION = "5.10";
const APP_DATE = "28 Dec 2026";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// Maths is kept inside $…$ (LaTeX) in question text and drawn with KaTeX; the rest is plain text
const MATH_RE = /\$([^$\n]+)\$/g;
const hasMath = s => /\$[^$\n]+\$/.test(String(s || ""));
function texHTML(tex) {
  if (!window.katex) return esc(tex);
  // newlines inside KaTeX's drawings (√, vector arrows) must not turn into <br> later
  try { return katex.renderToString(tex, { throwOnError: false, strict: "ignore", output: "html" }).replace(/\n/g, " "); } catch (e) { return esc(tex); }
}
// ---- Tables typed in LaTeX: \begin{array}{|c|c|} … \end{array}, or \begin{tabular} … ----
// KaTeX draws an array on one unbreakable line, so a wide one is cut off at the edge of the column. A table that is too
// wide becomes a real table whose cells can wrap; when it has more columns than rows it is also turned on its side
// (a two-row table becomes two columns, going down). fitWide() shrinks whatever is still too wide on the sheet.
let TAB_W = 250;   // px free for a table in a worksheet column, after the question number and the marks
const TEXT_CMD = /\\(text|textbf|textrm|textit|mbox)\s*\{((?:[^{}\\]|\\[%&_#, ])*)\}/g;
const ARG = "\\{((?:[^{}]|\\{[^{}]*\\})*)\\}";                       // {…} with one level of braces inside
// split at a top-level "&" or "\\" (never inside braces or an inner \begin…\end)
function texSplit(t, sep) {
  const out = []; let d = 0, st = 0;
  for (let i = 0; i < t.length; i++) {
    if (d === 0 && t.startsWith(sep, i)) { out.push(t.slice(st, i)); i += sep.length - 1; st = i + 1; continue; }
    if (t[i] === "\\") { if (t.startsWith("\\begin{", i)) d++; else if (t.startsWith("\\end{", i)) d--; i++; continue; }
    if (t[i] === "{") d++; else if (t[i] === "}") d--;
  }
  out.push(t.slice(st)); return out;
}
// table body -> rows of cells; a \multicolumn cell is followed by empty ones
function texRows(body) {
  const b = body.replace(/\\(hline|hdashline|toprule|midrule|bottomrule)\b/g, " ").replace(/\\cline\s*\{[^{}]*\}/g, " ")
    .replace(new RegExp(`\\\\multicolumn\\s*\\{\\s*(\\d+)\\s*\\}\\s*${ARG}\\s*${ARG}`, "g"), (m, n, sp, x) => x + " & ".repeat(Math.max(0, Math.min(12, n) - 1)));
  return texSplit(b, "\\\\").map(r => texSplit(r.replace(/^\s*\[[\d.]+\s*[a-z]{2}\]/, ""), "&").map(c => c.trim())).filter(r => r.some(Boolean));
}
// Tables arrive in several shapes (typed over many lines, no $ around them, $$…$$, tabular): bring them all to $\begin{array}…$ on one line
function tidyTables(s) {
  if (!/\\begin\{(array|tabular)\}/.test(s)) return s;
  const tab = new RegExp(`\\$*\\s*\\\\begin\\{tabular\\}\\s*(?:\\[[a-z]\\])?\\s*${ARG}([\\s\\S]*?)\\\\end\\{tabular\\}\\s*\\$*`, "g");
  s = s.replace(tab, (m, spec, body) => {
    // tabular cells are plain text with maths in $…$; array cells are the other way round
    const cell = c => c.split("$").map((x, k) => k % 2 || !x.trim() || /[\\{}]/.test(x.replace(/\\[%&_#]/g, "")) ? x : `\\text{${x.replace(/(^|[^\\])([%#_])/g, "$1\\$2")}}`).join("");
    return ` $\\begin{array}{${spec}}\\hline ${texRows(body).map(r => r.map(cell).join(" & ")).join(" \\\\ ")}\\end{array}$ `;
  });
  let out = "", last = 0, inMath = false;
  // whole outermost array blocks
  const re = /\\(begin|end)\{array\}/g; let d = 0, st = 0, m;
  while ((m = re.exec(s))) {
    if (m[1] === "begin") { if (d++ === 0) st = m.index; continue; }
    if (d === 0 || --d > 0) continue;
    const before = s.slice(last, st), end = m.index + m[0].length;
    const dbl = /\$\$\s*$/.test(before) && /^\s*\$\$/.test(s.slice(end));
    const pre = dbl ? before.replace(/\$\$\s*$/, "$") : before;
    if ((pre.match(/\$/g) || []).length % 2) inMath = !inMath;
    const block = s.slice(st, end).replace(/\s*\n\s*/g, " ");
    out += (inMath ? pre.replace(/\n(?=[^$]*$)/g, " ") : pre) + (inMath ? block : `$${block}$`); last = end;
    if (inMath) { const t = s.slice(last).match(/^\s*(\$\$?)/); if (t) { out += "$"; last += dbl ? t[0].length : t[0].indexOf("$") + 1; inMath = false; } }
  }
  return out + s.slice(last);
}
// one cell -> HTML: \text{…} becomes ordinary text (so it can wrap), the rest stays KaTeX
function cellHTML(c) {
  if (!c) return "";
  const parts = []; let last = 0;
  for (const m of c.matchAll(TEXT_CMD)) { parts.push({ x: c.slice(last, m.index) }, { t: m[2], f: m[1] }); last = m.index + m[0].length; }
  parts.push({ x: c.slice(last) });
  // text inside a fraction, a bracket pair or with a power on it cannot be taken out of the equation
  let d = 0;
  const whole = parts.some(p => { if (p.x === undefined) return d !== 0; d += (p.x.match(/\{/g) || []).length - (p.x.match(/\}/g) || []).length; return /^\s*[\^_]|\\(left|right|begin|end)\b/.test(p.x); });
  if (whole) return texHTML(c);
  const txt = t => esc(t.replace(/~|\\[, ]/g, " ").replace(/\\([%&_#])/g, "$1"));
  return parts.map(p => p.x !== undefined ? (p.x.trim() ? texHTML(p.x) : "") : p.f === "textbf" ? `<b>${txt(p.t)}</b>` : p.f === "textit" ? `<i>${txt(p.t)}</i>` : txt(p.t)).join("");
}
// maths holding a wide table -> HTML with a real <table>, or null when there is no table or it already fits
const ARR_RE = new RegExp(`^([\\s\\S]*?)\\\\begin\\{(array|matrix)\\}\\s*(?:\\[[a-z]\\])?\\s*([\\s\\S]*)\\\\end\\{\\2\\}([\\s\\S]*)$`);
function arrayTable(tex) {
  const m = String(tex).match(ARR_RE); if (!m) return null;
  let [, pre, env, body, post] = m, spec = "";
  if (env === "array") { const a = body.match(new RegExp(`^${ARG}`)); if (!a) return null; spec = a[1]; body = body.slice(a[0].length); }
  // size and spacing commands in front of the table are not needed any more
  pre = pre.replace(/\\(renewcommand|setlength)\s*\{?\\[a-zA-Z]+\}?\s*\{[^{}]*\}|\\def\\[a-zA-Z]+\s*\{[^{}]*\}|\\(tiny|scriptsize|footnotesize|small|normalsize|large|displaystyle|textstyle|centering)\b/g, "").trim(); post = post.trim();
  while (pre.endsWith("{") && post.startsWith("}")) { pre = pre.slice(0, -1).trim(); post = post.slice(1).trim(); }
  const bal = t => (t.match(/\{/g) || []).length === (t.match(/\}/g) || []).length;
  if (!bal(pre) || !bal(post) || /\\(left|right|begin|end)\b|[\^_]$/.test(pre) || /\\(left|right|begin|end)\b|^[\^_]/.test(post)) return null;   // part of a bigger equation
  let d = 0; for (const x of body.matchAll(/\\(begin|end)\{/g)) { d += x[1] === "begin" ? 1 : -1; if (d < 0) return null; }   // two arrays side by side
  let rows = texRows(body);
  const n = Math.max(0, ...rows.map(r => r.length)), ruled = spec.includes("|") || /\\(hline|toprule)/.test(body);
  if (n < 2 || (!ruled && (n < 4 || rows.length < 2))) return null;      // no lines and few columns: aligned equations, not a table
  rows = rows.map(r => [...r, ...Array(n - r.length).fill("")]);
  const w = c => textW(texPlain(c)) * 1.1 * qScale() + 12, odd = /[^lcr|:\s]/.test(spec) || /\\(multicolumn|cline|toprule)\b/.test(body);   // odd: KaTeX cannot draw it at all
  if (!odd && rows[0].reduce((a, _, k) => a + Math.max(...rows.map(r => w(r[k]))), 0) <= TAB_W) return null;
  if (n > rows.length && !/\\multicolumn\b/.test(body)) rows = rows[0].map((_, k) => rows.map(r => r[k]));
  return (pre ? texHTML(pre) : "") + `<table class="dtab"><tbody>${rows.map(r => `<tr>${r.map(c => `<td${texPlain(c).length <= 14 ? ' class="nw"' : ""}>${cellHTML(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>` + (post && !/^[.,;:]$/.test(post) ? texHTML(post) : "");
}
// last check on the sheet: a table or equation still wider than its place is made smaller, never cut off
function fitWide(el) {
  for (const t of el.querySelectorAll(".dtab,.katex")) {
    if (t.parentElement.closest(".dtab,.katex")) continue;
    const box = t.parentElement.closest("td,.s,.case,.o > span,.qc"); if (!box) continue;
    const cs = getComputedStyle(box), room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); if (room <= 0) continue;
    const isT = t.matches(".dtab"), width = () => isT ? t.getBoundingClientRect().width : Math.max(0, ...[...t.querySelectorAll(".katex-html > .base")].map(b => b.getBoundingClientRect().width));
    let w = width(), k = 1;
    for (let i = 0; i < 6 && w > room + 0.5 && k > 0.3; i++) {
      if (isT && k * room / w < 0.75) t.querySelectorAll("td.nw").forEach(c => c.classList.remove("nw"));   // let short cells wrap before going tiny
      k *= room / w * 0.98; t.style.fontSize = (isT ? k : k * 1.04).toFixed(3) + "em"; w = width();
    }
  }
}
// "Statement I:", "Statement-2 –", or a "Statement II" that starts a sentence -> bold label (question text only, never the options)
const STMT_RE = /\bStatement\s*[-–]?\s*(?:IV|I{1,3}|[1-4])\b(?:\s*[:.)\-–])?/g;
// Statement II (and any after it) starts on a new line
const stmtB = h => h.replace(STMT_RE, (m, i, all) => {
  if (!/[:.)\-–]$/.test(m) && !/(^|[:.?;]\s*|\n\s*)$/.test(all.slice(0, i))) return m;
  const first = /^Statement\s*[-–]?\s*(I|1)\b(?!I)/.test(m);
  return (first || !all.slice(0, i).trim() ? "" : "<br>") + `<b>${m}</b>`;
});
// text with maths -> HTML (newlines are left to the caller); lab: bold the "Statement I:" labels
function mt(s, lab) {
  s = tidyTables(String(s ?? "")); let out = "", last = 0; const tx = lab ? t => stmtB(esc(t)) : esc;
  for (const m of s.matchAll(MATH_RE)) {
    out += tx(s.slice(last, m.index)); last = m.index + m[0].length;
    const tab = arrayTable(m[1]);
    if (tab) {   // no stray ":" on a line of its own above the table, or "." below it
      out = out.replace(/\s+([:.\-–])\s*$/, "\u00a0$1") + tab; last += (s.slice(last).match(/^\s*[.,;:](?=\s|$)/) || [""])[0].length; continue;
    }
    const punct = (s.slice(last).match(/^[.,;:!?)\]]+/) || [""])[0]; last += punct.length;   // keep "." or "," on the same line as the equation
    out += punct ? `<span class="mx">${texHTML(m[1])}${esc(punct)}</span>` : texHTML(m[1]);
  }
  return out + tx(s.slice(last));
}
// rough one-line version of the maths, for places that need plain text
const TEX_SYM = { times: "×", cdot: "·", pm: "±", mp: "∓", approx: "≈", propto: "∝", neq: "≠", ne: "≠", leq: "≤", le: "≤", geq: "≥", ge: "≥", infty: "∞", circ: "°", degree: "°", angle: "∠", perp: "⊥", parallel: "∥",
  rightarrow: "→", to: "→", Rightarrow: "⇒", rightleftharpoons: "⇌", therefore: "∴", because: "∵", hbar: "ℏ", int: "∫", oint: "∮", iint: "∬", sum: "Σ", prod: "Π", partial: "∂", Delta: "Δ", nabla: "∇",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", theta: "θ", lambda: "λ", mu: "μ", nu: "ν", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", omega: "ω", Omega: "Ω", Phi: "Φ", Sigma: "Σ", Lambda: "Λ", Theta: "Θ", Gamma: "Γ", eta: "η", chi: "χ", psi: "ψ", kappa: "κ", zeta: "ζ", xi: "ξ",
  sin: "sin ", cos: "cos ", tan: "tan ", cot: "cot ", sec: "sec ", csc: "cosec ", log: "log ", ln: "ln ", lim: "lim ", equiv: "≡", sim: "~", square: "□" };
function texPlain(t) {
  let s = t;
  for (let k = 0; k < 4; k++) s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (m, a, b) => `${a.length > 1 ? "(" + a + ")" : a}/${b.length > 1 ? "(" + b + ")" : b}`)
    .replace(/\\sqrt\[([^\]]*)\]\{([^{}]*)\}/g, "$1√($2)").replace(/\\sqrt\{([^{}]*)\}/g, "√($1)").replace(/\\(vec|hat|bar|overline|dot|ddot|tilde|text|mathrm|mathbf|operatorname)\{([^{}]*)\}/g, (m, c, a) => a + ({ vec: "⃗", hat: "̂", bar: "̄", overline: "̄", dot: "̇", ddot: "̈", tilde: "̃" }[c] || ""));
  return s.replace(/\\(left|right|big|Big|bigg|Bigg)\b/g, "").replace(/\\begin\{[a-z]*\}|\\end\{[a-z]*\}/g, "").replace(/\\\\/g, "; ").replace(/&/g, " ")
    .replace(/\\([a-zA-Z]+)/g, (m, n) => TEX_SYM[n] ?? n).replace(/\\[,;! ]/g, " ").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}
const plain = s => String(s ?? "").replace(MATH_RE, (m, t) => texPlain(t));
const roman = c => ({ 9: "IX", 10: "X", 11: "XI", 12: "XII" }[c] || c);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
};
const fmtDate = ms => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const DAY = 86400000;

const FONTS = {
  garamond: { fam: '"EB Garamond", Garamond, Georgia, serif', size: 14.6 },
  stix: { fam: '"STIX Two Text", "Times New Roman", serif', size: 13.6 },
  source: { fam: '"Source Serif 4", "Bookman Old Style", Georgia, serif', size: 13.4 },
  merriweather: { fam: 'Merriweather, Georgia, serif', size: 12.6 },          // wide letters, so a smaller base size
  notoserif: { fam: '"Noto Serif", Georgia, serif', size: 13 },
  arimo: { fam: 'Arimo, Arial, Helvetica, sans-serif', size: 13.2 }           // looks like Arial
};
const DEFAULTS = { academy: "", teacher: "", phone: "", wm: "", logo: "", logoSize: 25, cls: "", topic: "",
  group: false, marks: false, key: true, wmOn: true, srcOn: false, font: "garamond", qScale: 100, imgSizes: {},
  tp: false, tpTime: "", tpMM: "", tpIns: "", tpNeg: "1", tpAns: true, tpEval: true, bp: null };
// Test paper: default instructions (teacher can change them; empty = no box)
const TP_INS = "All questions are compulsory.\nMarks for each question are shown against it.\nUse of calculator is not allowed.";
DEFAULTS.tpIns = TP_INS;

let api, user = null, profile = null;
let settings = { ...DEFAULTS };          // branding + worksheet options, saved to the teacher's account
let chapterMap = {};                     // "10|Physics" -> [chapters that have questions]
let syllabus = defaultSyllabus();        // subjects, chapters, concepts (see syllabus.js)
let fConcept = "";                       // concept filter on the questions screen ("" all, "\u0000" none)
let current = [];                        // questions of the chapter on screen
let picked = new Map();                  // ticked questions (any chapter), kept on this device
const imgCache = {};                     // question id -> diagram data URL
let loadToken = 0;
const curFont = () => FONTS[settings.font] || FONTS.garamond;
const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
const subjList = (cls, all) => (syllabus.s[cls] || []).filter(x => all || !x.h);
const chapList = (cls, subj, all) => (syllabus.c[cls + "|" + subj] || []).filter(x => all || !x.h);
const conList = (cls, subj, ch, all) => ((findItem(syllabus.c[cls + "|" + subj], ch) || {}).k || []).filter(x => all || !x.h);
async function loadSyllabus() {
  let saved = null;
  try { saved = await api.syllabus(); } catch (e) { saved = null; }
  syllabus = mergeChapterMap(saved && saved.s ? JSON.parse(JSON.stringify(saved)) : defaultSyllabus(), chapterMap);
  for (const c of CLASSES) syllabus.s[c] ??= [];
}
async function saveSyllabus() { await api.saveSyllabus(cleanSyllabus(syllabus)); }

function fillSel(el, vals, allLabel) {
  el.innerHTML = (allLabel ? `<option value="">${esc(allLabel)}</option>` : "") +
    vals.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
}
let tt;
function toast(m, ms = 2600) { const t = $("toast"); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, ms); }
function screen(name) { for (const s of ["scrLoading", "scrLogin", "scrPending", "scrApp"]) $(s).hidden = s !== name; }

// ================= Sign in =================
const AUTH_ERRORS = {
  "auth/invalid-credential": "Email or password is wrong. Try again or reset your password.",
  "auth/wrong-password": "Email or password is wrong. Try again or reset your password.",
  "auth/user-not-found": "No account with this email. Tap “Create account” to make one.",
  "auth/email-already-in-use": "An account with this email already exists. Sign in instead.",
  "auth/weak-password": "Password should be at least 6 characters.",
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/popup-closed-by-user": "Google sign-in was closed before finishing.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups and try again.",
  "auth/network-request-failed": "No internet connection. Check your network and try again.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
  "auth/unauthorized-domain": "This website address is not allowed yet. Add it in Firebase > Authentication > Settings > Authorized domains."
};
const authErr = e => AUTH_ERRORS[e && e.code] || (e && e.message) || "Something went wrong. Try again.";
let authMode = "signin";
function setAuthMode(m) {
  authMode = m;
  $("nameL").hidden = m !== "signup";
  $("passL").hidden = m === "reset";
  $("authGo").textContent = { signin: "Sign in", signup: "Create account", reset: "Send reset link" }[m];
  $("authPass").autocomplete = m === "signup" ? "new-password" : "current-password";
  $("toSignup").hidden = m === "signup";
  $("toSignin").hidden = m === "signin";
  $("toReset").hidden = m === "reset";
  $("authMsg").textContent = ""; $("authMsg").className = "authmsg";
}
$("pwEye").onclick = () => {
  const show = $("authPass").type === "password";
  $("authPass").type = show ? "text" : "password";
  $("pwEye").setAttribute("aria-pressed", String(show)); $("pwEye").setAttribute("aria-label", show ? "Hide password" : "Show password");
};
$("toSignup").onclick = () => setAuthMode("signup");
$("toSignin").onclick = () => setAuthMode("signin");
$("toReset").onclick = () => setAuthMode("reset");
$("gBtn").onclick = async () => {
  $("authMsg").textContent = "";
  try { await api.signInGoogle(); } catch (e) { $("authMsg").textContent = authErr(e); }
};
$("authForm").addEventListener("submit", async e => {
  e.preventDefault();
  const email = $("authEmail").value.trim(), pass = $("authPass").value, name = $("authName").value.trim();
  const msg = $("authMsg"); msg.className = "authmsg";
  if (!email) { msg.textContent = "Enter your email."; return; }
  if (authMode !== "reset" && pass.length < 6) { msg.textContent = "Password should be at least 6 characters."; return; }
  if (authMode === "signup" && !name) { msg.textContent = "Enter your name."; return; }
  $("authGo").disabled = true;
  try {
    if (authMode === "signin") await api.signInEmail(email, pass);
    else if (authMode === "signup") await api.signUpEmail(email, pass, name);
    else { await api.resetPassword(email); msg.className = "authmsg ok"; msg.textContent = "Reset link sent. Check your email inbox and spam folder."; }
  } catch (err) { msg.textContent = authErr(err); }
  finally { $("authGo").disabled = false; }
});

// ================= Access check =================
const isActive = () => profile && (profile.admin || (!profile.blocked && profile.planUntil && profile.planUntil > Date.now()));
function showPending() {
  const name = profile.name || user.name || "";
  $("pendTitle").textContent = profile.blocked ? "Account blocked" : profile.planUntil ? "Subscription ended" : "Account created";
  $("pendPlans").hidden = !!profile.blocked;
  $("pendText").textContent = profile.blocked ? `Your account (${user.email}) is blocked. Please contact the academy.` : profile.planUntil
    ? `Your subscription ended on ${fmtDate(profile.planUntil)}. Renew it to keep making worksheets.`
    : `${name ? "Hi " + name + ", your" : "Your"} account (${user.email}) is ready. You can start making worksheets once your subscription is activated.`;
  $("pendPlans").textContent = APP.plansText;
  $("pendPhone").textContent = APP.contactPhone;
  const text = encodeURIComponent(`Hello, please activate my ${APP.name} account: ${user.email}`);
  $("pendWa").href = `https://wa.me/91${APP.contactPhone.replace(/\D/g, "").slice(-10)}?text=${text}`;
  $("pendCall").href = `tel:+91${APP.contactPhone.replace(/\D/g, "").slice(-10)}`;
  screen("scrPending");
}
$("pendCheck").onclick = async () => {
  $("pendCheck").disabled = true;
  try { profile = await api.loadProfile(user, store.get("wave_ref", null)); enter(); } catch (e) { toast("Could not check. Try again."); }
  finally { $("pendCheck").disabled = false; }
};
$("pendOut").onclick = () => api.signOut();
$("signOut").onclick = () => api.signOut();

function enter() { if (!isActive()) { showPending(); return; } startApp(); }

async function startApp() {
  settings = { ...DEFAULTS, teacher: profile.name || user.name || "", ...profile.branding };
  const nm = profile.name || user.name || user.email;
  const parts = APP.name.match(/^(.*?)\s*(Worksheets?)$/i);
  $("hdrTitle").textContent = parts ? parts[1] : APP.name;
  $("hdrSub").textContent = parts ? parts[2] : "";
  $("drName").textContent = nm;
  $("drRole").textContent = profile.admin ? "Admin" : "Teacher";
  $("drPhone").textContent = settings.phone || "";
  $("drAdmin").hidden = !profile.admin;
  if (profile.admin) setTimeout(fixExamsOnce, 1500);
  const ph = APP.contactPhone.replace(/\D/g, "").slice(-10);
  $("drCall").href = `tel:+91${ph}`;
  $("drWa").href = `https://wa.me/91${ph}?text=${encodeURIComponent("Hello, I need help with " + APP.name)}`;
  paintAvatars();
  $("pfName").textContent = nm; $("pfEmail").textContent = user.email || "";
  $("pfPlan").textContent = planText();
  $("drVer").textContent = `Version ${APP_VERSION} · ${APP_DATE}`;
  $("pfVer").textContent = `App version ${APP_VERSION} · updated ${APP_DATE}`;
  if (OFFLINE) { $("teachersPanel").hidden = true; $("backupPanel").hidden = false; $("installPanel").hidden = isInstalled(); $("signOut").hidden = true; $("signOut2").hidden = true; }
  picked = new Map(store.get("ws_picked_" + user.uid, []).map(q => [q.id, q]));
  currentDraft = store.get("ws_draft_" + user.uid, null);
  fillSettingsUI(); logoUI(); updateCounts(false);
  screen("scrApp");
  history.replaceState({ v: "home" }, "", location.pathname + "#home");
  show("home", { push: false });
  try { chapterMap = await api.chapters(); }
  catch (e) { chapterMap = {}; toast("Could not load chapters. Check your internet."); }
  await loadSyllabus();
  initHome();
  if (OFFLINE) backupReminder();
  checkForUpdate();
}
// Tell the user when a newer version is on the website (phones often keep the old files for a while)
async function checkForUpdate() {
  try {
    const r = await fetch("version.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) return;
    const { version } = await r.json();
    if (version && version !== APP_VERSION) {
      const b = $("updBar"); b.hidden = false;
      b.innerHTML = `New version ${esc(version)} is ready. <button class="link" id="updGo">Update now</button>`;
      $("updGo").onclick = () => { location.href = location.pathname + "?v=" + encodeURIComponent(version) + "#home"; };
    }
  } catch (e) { /* offline: nothing to check */ }
}
function planText() {
  if (profile.admin) return "Admin · full access";
  if (!profile.planUntil) return "No active plan";
  return `Pro plan · active till ${fmtDate(profile.planUntil)}`;
}
function initials(s) { return (s || "?").split(/[\s@._]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join(""); }
// Teacher's photo: the uploaded one, else the Google account photo, else initials.
// settings.photo: "" = use Google photo if any, "none" = initials only, data URL = uploaded photo
const photoSrc = () => settings.photo && settings.photo !== "none" ? settings.photo : settings.photo === "none" ? "" : (user.photo || "");
function paintAvatars() {
  const ini = esc(initials(settings.teacher || profile.name || user.name || user.email)), src = photoSrc();
  ["hdrAvatar", "drAvatar", "pfAvatar"].forEach(id => {
    const el = $(id); el.classList.toggle("ph", !!src);
    if (!src) { el.innerHTML = ini; return; }
    el.innerHTML = `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">`;
    el.querySelector("img").onerror = () => { el.classList.remove("ph"); el.innerHTML = ini; };
  });
  $("phRemove").hidden = !src;
  $("phNote").textContent = settings.photo && settings.photo !== "none" ? "Your photo shows at the top right of the app." : src ? "Showing your Google account photo. Upload another one if you like." : "No photo yet. Your initials are shown at the top right.";
}
// Pick a photo, crop the middle square, shrink to 256 px
document.querySelectorAll(".photoIn").forEach(inp => inp.addEventListener("change", e => {
  const f = e.target.files && e.target.files[0]; setTimeout(() => { e.target.value = ""; }, 0); if (!f) return;
  if (f.type && !/^image\//.test(f.type)) { $("phMsg").textContent = "Please choose a photo (JPG or PNG)."; return; }
  $("phMsg").textContent = "Preparing photo…";
  const url = URL.createObjectURL(f), img = new Image();
  img.onload = () => {
    // shrink big camera photos first, then let the teacher place the circle
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    $("phMsg").textContent = ""; openCrop(c);
  };
  img.onerror = () => { URL.revokeObjectURL(url); $("phMsg").textContent = "Could not open that photo. Try a JPG or PNG."; };
  img.src = url;
}));
$("phRemove").onclick = () => { settings.photo = "none"; saveSet(); toast("Photo removed"); };
// ---- crop screen: drag to move, slider to zoom, the circle is what is kept
const crop = { src: null, W: 0, H: 0, z: 1, ox: 0, oy: 0, B: 300 };
function openCrop(canvas) {
  crop.src = canvas; crop.W = canvas.width; crop.H = canvas.height; crop.z = 1; crop.ox = 0; crop.oy = 0;
  $("cropImg").src = canvas.toDataURL("image/jpeg", 0.9); $("cropZoom").value = "1";
  $("cropModal").hidden = false; requestAnimationFrame(cropDraw);
}
function cropGeom() {
  crop.B = $("cropBox").clientWidth || 300;
  const s = crop.B / Math.min(crop.W, crop.H) * crop.z, w = crop.W * s, h = crop.H * s;
  const mx = (w - crop.B) / 2, my = (h - crop.B) / 2;
  crop.ox = Math.max(-mx, Math.min(mx, crop.ox)); crop.oy = Math.max(-my, Math.min(my, crop.oy));
  return { s, x: crop.B / 2 - w / 2 + crop.ox, y: crop.B / 2 - h / 2 + crop.oy };
}
function cropDraw() { const g = cropGeom(); $("cropImg").style.width = crop.W + "px"; $("cropImg").style.transform = `translate(${g.x}px,${g.y}px) scale(${g.s})`; }
$("cropZoom").addEventListener("input", () => { crop.z = +$("cropZoom").value; cropDraw(); });
(() => {
  const box = $("cropBox"), pts = new Map(); let last = null, pinch = null;
  box.addEventListener("pointerdown", e => { box.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = { x: e.clientX, y: e.clientY };
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: crop.z }; } });
  box.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()]; crop.z = Math.max(1, Math.min(4, pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)); $("cropZoom").value = crop.z; cropDraw(); return; }
    crop.ox += e.clientX - last.x; crop.oy += e.clientY - last.y; last = { x: e.clientX, y: e.clientY }; cropDraw();
  });
  const up = e => { pts.delete(e.pointerId); pinch = null; const r = [...pts.values()][0]; if (r) last = { ...r }; };
  box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  box.addEventListener("wheel", e => { e.preventDefault(); crop.z = Math.max(1, Math.min(4, crop.z * (e.deltaY < 0 ? 1.08 : 0.93))); $("cropZoom").value = crop.z; cropDraw(); }, { passive: false });
})();
$("cropSave").onclick = () => {
  const g = cropGeom(), k = 256 / crop.B, c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 256, 256); x.imageSmoothingQuality = "high";
  x.drawImage(crop.src, g.x * k, g.y * k, crop.W * g.s * k, crop.H * g.s * k);
  settings.photo = c.toDataURL("image/jpeg", 0.85); saveSet(); $("cropModal").hidden = true; toast("Photo updated");
};
$("cropX").onclick = $("cropCancel").onclick = () => { $("cropModal").hidden = true; };

// ================= Settings (saved to the account) =================
let saveTimer;
function saveSet() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try { await api.saveBranding(user.uid, settings); } catch (e) { toast("Could not save your settings. Check your internet."); }
  }, 900);
  paintAvatars(); $("drPhone").textContent = settings.phone || "";
}
const bind = [["sAcademy", "academy"], ["sTeacher", "teacher"], ["sPhone", "phone"], ["sWm", "wm"], ["wClass", "cls"], ["wTopic", "topic"], ["wTpTime", "tpTime"], ["wTpMM", "tpMM"], ["wTpIns", "tpIns"], ["wTpNeg", "tpNeg"]];
const checks = [["wGroup", "group"], ["wMarks", "marks"], ["wKey", "key"], ["wWm", "wmOn"], ["wSrc", "srcOn"], ["wTpAns", "tpAns"], ["wTpEval", "tpEval"]];
bind.forEach(([id, k]) => $(id).addEventListener("input", () => { settings[k] = $(id).value; saveSet(); schedule(); }));
checks.forEach(([id, k]) => $(id).addEventListener("change", () => { settings[k] = $(id).checked; saveSet(); schedule(); }));
$("wFont").onchange = () => { settings.font = $("wFont").value; saveSet(); schedule(); };
// text size of the worksheet only (PDF / print); the slides keep their own sizes
const qScale = () => Math.min(140, Math.max(80, +settings.qScale || 100)) / 100;
$("wSize").addEventListener("input", () => { settings.qScale = +$("wSize").value; $("wSizeVal").textContent = settings.qScale + "%"; saveSet(); schedule(); });
function fillSettingsUI() {
  bind.forEach(([id, k]) => { $(id).value = settings[k] || ""; });
  checks.forEach(([id, k]) => { $(id).checked = !!settings[k]; });
  $("wFont").value = settings.font;
  $("wSize").value = String(settings.qScale || 100); $("wSizeVal").textContent = (settings.qScale || 100) + "%";
  $("wTp").checked = !!settings.tp; $("tpBox").hidden = !settings.tp;
}
// ---- Test paper: Time (5 min per question) and M.M. (marks added up), unless the teacher typed them
function tpAuto() {
  const qs = [...picked.values()], mins = qs.length * 5, h = Math.floor(mins / 60), m = mins % 60;
  const time = !mins ? "" : (h ? `${h} Hour${h > 1 ? "s" : ""}` : "") + (h && m ? " " : "") + (m ? `${m} Minutes` : "");
  const mm = qs.reduce((a, q) => a + (+q.marks || DEF_MARKS[q.type] || 1), 0);
  return { time, mm: String(+mm.toFixed(2)) };
}
const tpVals = () => { const a = tpAuto(); return { time: (settings.tpTime || "").trim() || a.time, mm: (settings.tpMM || "").trim() || a.mm }; };
function tpPlaceholders() { const a = tpAuto(); $("wTpTime").placeholder = a.time ? `Auto: ${a.time}` : "Auto"; $("wTpMM").placeholder = a.mm ? `Auto: ${a.mm}` : "Auto"; }
$("wTp").addEventListener("change", () => {
  settings.tp = $("wTp").checked; $("tpBox").hidden = !settings.tp;
  if (settings.tp) { settings.marks = true; settings.key = false; $("wMarks").checked = true; $("wKey").checked = false; toast("Test paper: marks shown, answer key off"); }
  saveSet(); schedule();
});
$("tpInsDef").onclick = () => { settings.tpIns = TP_INS; $("wTpIns").value = TP_INS; saveSet(); schedule(); };

// ================= Navigation =================
const VIEWS = ["home", "chapters", "bank", "ws", "saved", "drafts", "set", "refer", "feedback", "help", "admin", "syl"];
let curView = "home";
const nav = { cls: 10, subject: "", chapter: "" };
function show(v, { push = true } = {}) {
  if (!VIEWS.includes(v) || ((v === "admin" || v === "syl") && !profile.admin)) v = "home";
  if ((v === "chapters" && !nav.subject) || (v === "bank" && !nav.chapter)) v = "home";
  VIEWS.forEach(x => { $("v-" + x).hidden = x !== v; });
  curView = v; closeDrawer();
  $("bbHome").classList.toggle("on", ["home", "chapters", "bank"].includes(v));
  $("hdrAvatar").classList.toggle("on", v === "set");
  $("goWs").classList.toggle("on", v === "ws");
  document.querySelectorAll(".dr-list [data-go]").forEach(b => b.classList.toggle("on", b.dataset.go === v));
  if (push) history.pushState({ v }, "", "#" + v);
  if (v === "home") renderHome();
  if (v === "chapters") renderChapters();
  if (v === "ws") { renderPreview(); $("draftNote").hidden = !currentDraft; if (currentDraft) $("draftNote").textContent = `Editing draft: ${currentDraft.name}`; }
  if (v === "saved") renderWorksheets("saved");
  if (v === "drafts") renderWorksheets("draft");
  if (v === "refer") renderRefer();
  if (v === "admin") { if (OFFLINE) renderBackup(); else { loadUsers(); loadFeedback(); } }
  if (v === "syl") { if (!sylAt.subject) sylAt.cls = nav.cls || 10; renderSyl(); }
  scrollTo(0, 0);
}
addEventListener("popstate", e => {
  if ($("drawer").classList.contains("open")) { closeDrawer(); history.pushState({ v: curView }, "", "#" + curView); return; }
  const m = [...document.querySelectorAll(".modal")].find(x => !x.hidden);
  if (m) { m.hidden = true; history.pushState({ v: curView }, "", "#" + curView); return; }
  if (!$("scrApp").hidden) show((e.state && e.state.v) || "home", { push: false });
});
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]"); if (g && !$("scrApp").hidden) { e.preventDefault(); show(g.dataset.go); return; }
  if (e.target.closest("[data-back]")) { e.preventDefault(); history.back(); }
});
function openDrawer() { $("drawer").classList.add("open"); $("drawer").setAttribute("aria-hidden", "false"); $("scrim").hidden = false; }
function closeDrawer() { $("drawer").classList.remove("open"); $("drawer").setAttribute("aria-hidden", "true"); $("scrim").hidden = true; }
$("menuBtn").onclick = openDrawer;
$("scrim").onclick = closeDrawer;
$("hdrAvatar").onclick = () => show("set");
$("signOut2").onclick = () => api.signOut();

// ================= Home: exam, class, subjects =================
const SUBJECT_ICONS = {
  Maths: { bg: "#e7f0ff", svg: '<rect x="10" y="10" width="28" height="28" rx="6" fill="#2f6fde"/><path d="M17 20h14M24 13v14" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M17 33h14" stroke="#ffd36b" stroke-width="3" stroke-linecap="round"/><circle cx="36" cy="36" r="7" fill="#f4ae22"/><path d="M33 36h6" stroke="#0e2a47" stroke-width="2.4" stroke-linecap="round"/>' },
  Physics: { bg: "#e5f6f8", svg: '<circle cx="24" cy="24" r="4.5" fill="#0f8fa1"/><g fill="none" stroke="#0e2a47" stroke-width="2.4"><ellipse cx="24" cy="24" rx="17" ry="6.5"/><ellipse cx="24" cy="24" rx="17" ry="6.5" transform="rotate(60 24 24)"/><ellipse cx="24" cy="24" rx="17" ry="6.5" transform="rotate(-60 24 24)"/></g><circle cx="41" cy="24" r="2.6" fill="#f4ae22"/>' },
  Chemistry: { bg: "#f0ebff", svg: '<path d="M19 8h10M21 8v11L11 36a3 3 0 0 0 2.6 4.5h20.8A3 3 0 0 0 37 36L27 19V8" fill="#fff" stroke="#5b3fc4" stroke-width="2.4" stroke-linejoin="round"/><path d="M14.5 31h19L37 36a3 3 0 0 1-2.6 4.5H13.6A3 3 0 0 1 11 36z" fill="#8f6cf0"/><circle cx="21" cy="35" r="2" fill="#fff"/><circle cx="27" cy="33" r="1.4" fill="#fff"/>' },
  Biology: { bg: "#e6f6ec", svg: '<path d="M16 8c0 10 16 12 16 24 0 4-2 7-4 8M32 8c0 10-16 12-16 24 0 4 2 7 4 8" fill="none" stroke="#1d8657" stroke-width="2.6" stroke-linecap="round"/><path d="M18 14h12M17.5 20h13M18 28h12M19.5 34h9" stroke="#f4ae22" stroke-width="2.4" stroke-linecap="round"/>' },
  Science: { bg: "#fff3d4", svg: '<circle cx="24" cy="20" r="11" fill="#ffd36b" stroke="#b26500" stroke-width="2"/><path d="M19 34h10M20 38h8" stroke="#0e2a47" stroke-width="2.6" stroke-linecap="round"/><path d="M20 30v-4c-2-1-4-4-4-6M28 30v-4c2-1 4-4 4-6" fill="none" stroke="#b26500" stroke-width="2"/><path d="M24 4v3M38 8l-2 2M10 8l2 2M42 20h-3M6 20h3" stroke="#f4ae22" stroke-width="2.2" stroke-linecap="round"/>' },
  _: { bg: "#eef2f6", svg: '<path d="M10 10h12a4 4 0 0 1 4 4v24a3 3 0 0 0-3-3H10zM38 10H26a4 4 0 0 0-4 4v24a3 3 0 0 1 3-3h13z" fill="#fff" stroke="#0e2a47" stroke-width="2.2" stroke-linejoin="round"/>' }
};
const diffOpts = Object.entries(DIFFS);
const diffChip = q => DIFFS[q.diff] ? `<span class="chip diff-${q.diff}">${DIFFS[q.diff]}</span>` : "";
function initHome() {
  fillSel($("fClass"), CLASSES.map(c => [String(c), "Class " + roman(c)]));
  fillSel($("fType"), TYPE_ORDER.map(k => [k, TYPES[k]]), "All types");
  fillSel($("fMarks"), [1, 2, 3, 4, 5].map(m => [String(m), m + (m === 1 ? " mark" : " marks")]), "All marks");
  fillSel($("fDiff"), [...diffOpts, ["none", "Not set"]], "All levels");
  fillSel($("aDiff"), diffOpts, "Not set");
  fillSel($("wdDiff"), diffOpts, "Not set");
  fillSel($("fSrc"), SOURCES.map(x => [x, x]), "All sources");
  fillSel($("wdSrc"), SOURCES.map(x => [x, x]), "None");
  const last = store.get("ws_last", { cls: "10" });
  $("fClass").value = last.cls || "10";
  nav.cls = +$("fClass").value;
  renderHome();
}
$("fClass").onchange = () => { nav.cls = +$("fClass").value; nav.subject = ""; nav.chapter = ""; saveLast(); renderSubjects(true); };
function saveLast() { store.set("ws_last", { cls: $("fClass").value }); }
// Subjects of a class in the admin's order. Teachers don't see hidden ones; the admin sees them marked.
// Names in the question bank are matched loosely (case and extra spaces), like the syllabus does.
const nameKey = x => String(x || "").trim().replace(/\s+/g, " ").toLowerCase();
const chaptersWithQs = (cls, subj) => {
  const has = new Set();
  for (const [k, chs] of Object.entries(chapterMap)) { const [c, s] = k.split("|"); if (c == cls && nameKey(s) === nameKey(subj)) (chs || []).forEach(ch => has.add(nameKey(ch))); }
  return has;
};
// Chapters with questions. The admin also sees syllabus chapters that have no questions yet (marked "empty"),
// so a chapter added in Admin → Syllabus shows up straight away.
const visibleChapters = (cls, subj) => {
  const has = chaptersWithQs(cls, subj);
  return chapList(cls, subj, profile.admin).map(c => ({ ...c, empty: !has.has(nameKey(c.n)) })).filter(c => profile.admin || !c.empty);
};
function subjectsFor(cls) {
  return subjList(cls, profile.admin).map(s => { const chs = visibleChapters(cls, s.n);
    return { name: s.n, hidden: !!s.h, n: chs.filter(c => !c.empty).length, all: chs.length }; });
}
function renderHome() { renderPro(); renderSubjects(false); }
function renderPro() {
  const b = $("proBanner"); let title, sub, warn = false;
  if (profile.admin) { title = "Admin access"; sub = "Manage questions, teachers and feedback"; }
  else {
    const left = Math.ceil((profile.planUntil - Date.now()) / DAY);
    warn = left <= 7;
    title = warn ? `Plan ends in ${left} day${left === 1 ? "" : "s"}` : "Pro version active";
    sub = warn ? `Ends ${fmtDate(profile.planUntil)} · tap to renew on WhatsApp` : `Active till ${fmtDate(profile.planUntil)}`;
  }
  b.className = "pro" + (warn ? " warn" : "");
  b.innerHTML = `<span class="pro-txt"><b>${esc(title)}</b><span>${esc(sub)}</span></span><span class="crown"><svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M4 17l-1-9 5 4 4-7 4 7 5-4-1 9z" fill="#fff" stroke="#b26500" stroke-width="1.4" stroke-linejoin="round"/><rect x="5" y="18" width="14" height="2.4" rx="1" fill="#fff"/></svg></span>`;
  b.onclick = () => { if (profile.admin) show("admin"); else if (warn) window.open($("drWa").href, "_blank"); else show("set"); };
}
function renderSubjects() {
  const list = subjectsFor(nav.cls);
  $("subjGrid").innerHTML = list.map(s => {
    const ic = SUBJECT_ICONS[s.name] || SUBJECT_ICONS._;
    const label = s.n ? s.n + " chapter" + (s.n === 1 ? "" : "s") : s.all ? s.all + " chapter" + (s.all === 1 ? "" : "s") + " · no questions yet" : "Coming soon";
    return `<button class="subj${s.n ? "" : " empty"}" data-subj="${esc(s.name)}"><span class="disc" style="background:${ic.bg}"><svg class="sv" viewBox="0 0 48 48" aria-hidden="true">${ic.svg}</svg></span>${esc(s.name)}<small>${s.hidden ? "Hidden · " : ""}${label}</small></button>`;
  }).join("") || `<div class="empty">No subjects for this class yet.${profile.admin ? " Add them in Admin → Syllabus." : ""}</div>`;
}
$("subjGrid").addEventListener("click", e => {
  const b = e.target.closest("[data-subj]"); if (!b) return;
  const n = visibleChapters(nav.cls, b.dataset.subj).length;
  if (!n) { toast(profile.admin ? "No chapters yet. Add them in Admin → Syllabus." : "Questions for this subject are coming soon."); return; }
  nav.subject = b.dataset.subj; nav.chapter = ""; show("chapters");
});

// ================= Chapters =================
function renderChapters() {
  $("chTitle").textContent = nav.subject; $("chSub").textContent = `Class ${roman(nav.cls)} · choose a chapter`;
  const chs = visibleChapters(nav.cls, nav.subject);
  const ticked = ch => [...picked.values()].filter(q => q.cls === nav.cls && q.subject === nav.subject && q.chapter === ch).length;
  $("chList").innerHTML = chs.length ? chs.map((c, i) => { const t = ticked(c.n), k = (c.k || []).filter(x => profile.admin || !x.h).length;
    return `<button class="chap${c.empty ? " empty" : ""}" data-ch="${esc(c.n)}"><span class="num">${i + 1}</span><span class="nm">${esc(c.n)}${k || c.h || c.empty ? `<small>${[c.h ? "Hidden" : "", c.empty ? "No questions yet" : "", k ? k + " concept" + (k === 1 ? "" : "s") : ""].filter(Boolean).join(" · ")}</small>` : ""}</span>${t ? `<span class="tk">${t} ticked</span>` : ""}<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`; }).join("")
    : `<div class="empty">No chapters yet.</div>`;
}
$("chList").addEventListener("click", e => {
  const b = e.target.closest("[data-ch]"); if (!b) return;
  nav.chapter = b.dataset.ch; $("fType").value = ""; $("fSrc").value = ""; $("fMarks").value = ""; $("fDiff").value = ""; $("fSearch").value = ""; fConcept = "";
  show("bank"); loadQuestions();
});

// ================= Questions of one chapter =================
["fType", "fSrc", "fMarks", "fDiff"].forEach(id => $(id).onchange = renderList);
$("fSearch").addEventListener("input", renderList);
async function loadQuestions() {
  const { cls, subject, chapter } = nav;
  $("qTitle").textContent = chapter; $("qSub").textContent = `Class ${roman(cls)} · ${subject}`;
  const token = ++loadToken;
  current = [];
  $("qlist").innerHTML = `<div class="loadingrow">Loading questions…</div>`; $("shownInfo").textContent = "";
  try {
    const qs = await api.questions(cls, subject, chapter);
    if (token !== loadToken) return;
    current = qs.sort((a, b) => (a.seq || 0) - (b.seq || 0));
  } catch (e) {
    if (token !== loadToken) return;
    $("qlist").innerHTML = `<div class="empty">Could not load questions. Check your internet and try again.</div>`;
    return;
  }
  renderList();
}
// Questions a teacher may see: not in a concept the admin has hidden
function usable() {
  if (profile.admin) return current;
  const hid = new Set(conList(nav.cls, nav.subject, nav.chapter, true).filter(x => x.h).map(x => x.n.toLowerCase()));
  return hid.size ? current.filter(q => !q.concept || !hid.has(q.concept.toLowerCase())) : current;
}
// Concept chips: syllabus order first, then any other concept found on the questions
function renderConcepts() {
  const qs = usable(), box = $("cChips");
  const count = new Map(); let none = 0;
  qs.forEach(q => { if (q.concept) { const k = q.concept.toLowerCase(); count.set(k, (count.get(k) || 0) + 1); } else none++; });
  const names = [];
  conList(nav.cls, nav.subject, nav.chapter, profile.admin).forEach(c => { if (count.has(c.n.toLowerCase())) names.push(c.n); });
  qs.forEach(q => { if (q.concept && !names.some(n => sameName(n, q.concept))) names.push(q.concept); });
  if (!names.length) { box.hidden = true; fConcept = ""; return; }
  if (fConcept && fConcept !== "\u0000" && !names.some(n => sameName(n, fConcept))) fConcept = "";
  const chip = (v, label, n) => `<button type="button" class="cchip${fConcept === v ? " on" : ""}" data-con="${esc(v)}">${esc(label)} <span>${n}</span></button>`;
  box.innerHTML = chip("", "All", qs.length) + names.map(n => chip(n, n, count.get(n.toLowerCase()))).join("") + (none ? chip("\u0000", "No concept", none) : "");
  box.hidden = false;
}
$("cChips").addEventListener("click", e => { const b = e.target.closest("[data-con]"); if (!b) return; fConcept = b.dataset.con; renderList(); });
function shown() {
  const t = $("fType").value, sr = $("fSrc").value, w = $("fSearch").value.trim().toLowerCase();
  const mk = $("fMarks").value, df = $("fDiff").value;
  return usable().filter(q => (!t || (t === "PR" ? isProof(q) : q.type === t)) && (!sr || (q.src || []).some(x => x.s === sr)) && (!mk || +q.marks === +mk) && (!df || (df === "none" ? !q.diff : q.diff === df)) &&
    (!fConcept || (fConcept === "\u0000" ? !q.concept : sameName(q.concept, fConcept))) &&
    (!w || ((q.text || "") + " " + (q.case || "") + " " + (q.reason || "")).toLowerCase().includes(w)));
}
function renderList() {
  if (!nav.chapter) return;
  renderConcepts();
  const list = shown(), total = usable().length;
  $("shownInfo").textContent = `${list.length} of ${total} questions`;
  $("mvBtn").hidden = !profile.admin || !list.length;
  $("qlist").innerHTML = list.length ? list.map(q => `<label class="q ${picked.has(q.id) ? "on" : ""}" data-id="${esc(q.id)}">
    <input type="checkbox" ${picked.has(q.id) ? "checked" : ""} aria-label="Use this question">
    <div class="txt"><div class="chips"><span class="chip t">${TYPES[q.type] || esc(q.type)}</span>${q.concept && !fConcept ? `<span class="chip conchip">${esc(q.concept)}</span>` : ""}<span class="chip">${esc((q.exam || []).join(" · "))}</span>${q.marks ? `<span class="chip">${esc(q.marks)} mark${q.marks == 1 ? "" : "s"}</span>` : ""}${diffChip(q)}${q.proof && q.type !== "PR" ? `<span class="chip proofchip">Proof</span>` : ""}${q.hasImg ? `<span class="chip imgchip">Diagram</span>` : ""}${hasOImg(q) ? `<span class="chip imgchip">Option pictures</span>` : ""}${hasSImg(q) ? `<span class="chip imgchip">Sub-question pictures</span>` : ""}${q.src && q.src.length ? `<span class="chip srcchip">${esc(srcText(q))}</span>` : ""}</div>
    ${q.ctitle ? `<div><b>${mt(q.ctitle)}</b></div>` : ""}${q.case ? `<div class="opts">${mt(q.case)}</div>` : ""}<div>${mt(q.text).replace(/\n/g, "<br>")}</div>
    ${q.type === "AR" ? `<div class="opts">R: ${mt(q.reason)}</div>` : ""}${q.type === "TF" ? `<div class="opts">(True / False)</div>` : ""}
    ${q.hasImg ? `<img class="qthumb${imgCache[q.id] ? "" : " loading"}" data-qimg="${esc(q.id)}" alt="Diagram, tap to enlarge"${imgCache[q.id] ? ` src="${imgCache[q.id]}"` : ""}>` : ""}
    ${isMCQ(q.type) ? `<div class="opts">${(q.opts || []).map((o, i) => "abcd"[i] + ") " + mt(o)).join(" &nbsp; ")}</div>` : ""}
    ${profile.admin ? `<div class="qadm"><button class="btn qedit" type="button" data-edit="${esc(q.id)}">Edit</button><button class="btn qdel" type="button" data-del="${esc(q.id)}">Delete</button></div>` : ""}</div></label>`).join("")
    : `<div class="empty">${total ? "No questions match this filter." : "No questions in this chapter yet."}</div>`;
  watchThumbs();
}
// Diagrams load only when their card comes on screen
let thumbQ = new Set(), thumbT = null;
const thumbObs = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { thumbObs.unobserve(en.target); thumbQ.add(en.target.dataset.qimg); clearTimeout(thumbT); thumbT = setTimeout(loadThumbs, 120); } }), { rootMargin: "300px" }) : null;
async function loadThumbs() {
  const ids = [...thumbQ].filter(id => !imgCache[id]); thumbQ = new Set();
  if (ids.length) { try { Object.assign(imgCache, await api.images(ids)); } catch (e) { /* try again next time */ } }
  document.querySelectorAll("#qlist .qthumb.loading").forEach(im => { const d = imgCache[im.dataset.qimg]; if (d) { im.src = d; im.classList.remove("loading"); } });
}
function watchThumbs() { document.querySelectorAll("#qlist .qthumb.loading").forEach(im => { if (thumbObs) thumbObs.observe(im); else thumbQ.add(im.dataset.qimg); }); if (!thumbObs) loadThumbs(); }
$("imgX").onclick = () => { $("imgModal").hidden = true; };
$("imgModal").addEventListener("click", e => { if (e.target.id === "imgModal") $("imgModal").hidden = true; });
$("qlist").addEventListener("click", async e => {
  const th = e.target.closest(".qthumb");
  if (th) { e.preventDefault(); if (th.getAttribute("src")) { $("imgBig").src = th.src; $("imgModal").hidden = false; } return; }
  const ed = e.target.closest("[data-edit]");
  if (ed) { e.preventDefault(); const q = current.find(x => x.id === ed.dataset.edit); if (q) openEdit(q); return; }
  const del = e.target.closest("[data-del]");
  if (!del) return;
  e.preventDefault();
  if (del.dataset.armed !== "1") { del.dataset.armed = "1"; del.textContent = "Tap again to delete"; setTimeout(() => { if (del.isConnected) { del.dataset.armed = ""; del.textContent = "Delete"; } }, 4000); return; }
  const q = current.find(x => x.id === del.dataset.del); if (!q) return;
  del.disabled = true; del.textContent = "Deleting…";
  try { await api.deleteQuestion(q); current = current.filter(x => x.id !== q.id); picked.delete(q.id); savePicked(); renderList(); updateCounts(); toast("Question deleted"); }
  catch (err) { del.disabled = false; del.textContent = "Delete"; toast("Could not delete. Try again."); }
});
$("qlist").addEventListener("change", e => {
  const lab = e.target.closest(".q"); if (!lab) return;
  const q = current.find(x => x.id === lab.dataset.id); if (!q) return;
  if (e.target.checked) pick(q); else picked.delete(q.id);
  lab.classList.toggle("on", e.target.checked); savePicked(); updateCounts(true);
});
function pick(q) {
  const { img, ...rest } = q; picked.set(q.id, rest);
  if (!settings.topic) { settings.topic = q.chapter; $("wTopic").value = q.chapter; saveSet(); }
  if (!settings.cls) { settings.cls = `Class ${roman(q.cls)} _ ${q.subject}`; $("wClass").value = settings.cls; saveSet(); }
}
function savePicked() { store.set("ws_picked_" + user.uid, [...picked.values()]); }
function updateCounts(animate) {
  const n = picked.size, b = $("tabCount");
  b.textContent = n; b.classList.toggle("zero", !n);
  if (animate) { b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); }
  $("selInfo").textContent = `${n} question${n === 1 ? "" : "s"}`;
  $("dlPdf").disabled = !n;
}
// Select all: the shown questions go on the worksheet by exam year, newest first (2025, 2024 … 2019).
// Questions with no year come last; same year keeps the list order. Ones ticked earlier are re-placed too.
const qYear = q => Math.max(0, ...(q.src || []).map(x => +x.y || 0));
$("selAll").onclick = () => { shown().map((q, i) => ({ q, i })).sort((a, b) => (qYear(b.q) - qYear(a.q)) || (a.i - b.i)).forEach(({ q }) => { picked.delete(q.id); pick(q); }); savePicked(); renderList(); updateCounts(true); };
$("selNone").onclick = () => { shown().forEach(q => picked.delete(q.id)); savePicked(); renderList(); updateCounts(true); };

// Only four exams: CBSE, JEE, NEET, OLYMPIAD. Old or typed names are mapped to these.
const EXAMS = ["CBSE", "JEE", "NEET", "OLYMPIAD"];
function examOf(w) {
  w = String(w || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!w) return "";
  if (/^(CBSE|BOARD|NCERT|SAMPLE|PYQ|EXEMPLAR|STATE)/.test(w)) return "CBSE";
  if (/^(JEE|IIT|AIEEE|MAIN|ADV|BITSAT)/.test(w)) return "JEE";
  if (/^(NEET|AIPMT|AIIMS|JIPMER)/.test(w)) return "NEET";
  if (/(OLYMP|^NSO|^IMO|^NSE|^IJSO|^KVPY|^NTSE|^INPHO|^IPHO|^INCHO|^INBO|^IOQ|^PRMO|^RMO|^INMO|^IEO|^NSTSE)/.test(w)) return "OLYMPIAD";
  return "";
}
// exam list (array or text) + sources -> clean list in fixed order; never empty
function normExam(exam, src) {
  const raw = Array.isArray(exam) ? exam : String(exam || "").split(/[,\/;|]+/);
  const set = new Set();
  for (const r of raw) { const whole = examOf(r); if (whole) set.add(whole); else String(r || "").split(/\s+/).forEach(w => { const e = examOf(w); if (e) set.add(e); }); }
  for (const x of src || []) { const e = examOf(x.s); if (e && e !== "CBSE") set.add(e); }
  const out = EXAMS.filter(e => set.has(e)); return out.length ? out : ["CBSE"];
}
const examsFromSrc = q => normExam(q.exam, q.src);
// One time, when the admin opens the app: put every old question on the four exams
async function fixExamsOnce() {
  let flags = {};
  try { flags = (await api.getPrivate("flags")) || {}; } catch (e) { if (store.get("exam4_done", false)) return; }
  if (flags.exam4) return;
  try {
    const n = await api.fixExams(q => normExam(q.exam, q.src), (seen) => toast(`Updating exams of old questions… ${seen} checked`, 60000));
    try { await api.setPrivate("flags", { ...flags, exam4: Date.now() }); } catch (e) {} store.set("exam4_done", true);
    if (n) { toast(`${n} old question${n === 1 ? "" : "s"} now use CBSE / JEE / NEET / OLYMPIAD`); current = current.map(q => ({ ...q, exam: normExam(q.exam, q.src) })); if (nav.chapter) renderList(); }
    else $("toast").hidden = true;
  } catch (e) { toast("Could not update old exams now. It will try again next time."); }
}
// the four tick-boxes used in Add question and Word import
function exBox(id) { $(id).innerHTML = EXAMS.map(e => `<label class="exck"><input type="checkbox" value="${e}"><span>${e}</span></label>`).join(""); }
const getEx = id => { const v = [...$(id).querySelectorAll("input:checked")].map(i => i.value); return v.length ? v : ["CBSE"]; };
function setEx(id, list) { const s = new Set(normExam(list)); $(id).querySelectorAll("input").forEach(i => { i.checked = s.has(i.value); }); }
exBox("aExam"); exBox("wdExam"); setEx("aExam", ["CBSE"]); setEx("wdExam", ["CBSE"]);
// ================= Admin: move questions to another class / subject / chapter =================
// Works on the questions shown in the list, so the filters and search above it can narrow the choice first.
// A question is "CBSE" when its exam or source says so, and "mixed" when it is also marked JEE / NEET / Olympiad.
function mvGroup(q) {
  const ex = new Set([...(q.exam || []), ...(q.src || []).map(x => x.s)].map(examOf).filter(Boolean));
  return !ex.has("CBSE") ? "other" : ex.size > 1 ? "mixed" : "cbse";
}
// "JEE PHYSICS" → "physics", to suggest the matching school subject
const plainSubj = s => nameKey(String(s || "").replace(/\b(cbse|jee|neet|mains?|adv(anced)?|olympiad)\b/gi, " "));
const isExamSubj = s => /\b(jee|neet|olympiad)\b/i.test(s);
$("mvBtn").onclick = async () => {
  if (!profile.admin) return;
  const from = { ...nav }, list = shown();
  const sets = [["cbse", "CBSE only", list.filter(q => mvGroup(q) === "cbse")], ["mixed", "CBSE and also JEE / NEET", list.filter(q => mvGroup(q) === "mixed")],
    ["tick", "Ticked for the worksheet", list.filter(q => picked.has(q.id))], ["all", "All questions in this list", list]].filter(x => x[2].length);
  const twin = cls => { const o = subjNames(cls).filter(s => plainSubj(s) === plainSubj(from.subject) && !(cls === from.cls && s === from.subject)); return o.find(s => !isExamSubj(s)) || o[0] || ""; };
  const chosen = () => { const ids = new Set([...$("mvList").querySelectorAll("input:checked")].map(i => i.value)); return list.filter(q => ids.has(q.id)); };
  const dest = () => ({ cls: +$("mvCls").value, subject: $("mvSub").value, chapter: $("mvCh").value });
  const v = await ask({ title: "Move questions", html: `<label class="f">Which questions<select id="mvSet">${sets.map(([k, t, l]) => `<option value="${k}">${t} (${l.length})</option>`).join("")}</select></label>
    <div class="note" id="mvCount"></div><div class="mvlist" id="mvList"></div>
    <label class="f">To class<select id="mvCls">${CLASSES.map(c => `<option value="${c}"${c === from.cls ? " selected" : ""}>Class ${roman(c)}</option>`).join("")}</select></label>
    <label class="f">Subject<select id="mvSub"></select></label>
    <label class="f">Chapter<select id="mvCh"></select></label>`,
    buttons: [{ label: "Cancel", value: null }, { label: "Move", value: "ok", cls: "primary", check: () => { const d = dest();
      return !chosen().length ? "Tick at least one question." : !d.subject ? "Choose a subject." : !d.chapter ? "Choose a chapter."
        : d.cls === from.cls && d.subject === from.subject && d.chapter === from.chapter ? "The questions are already in this chapter." : ""; } }],
    onOpen: () => {
      const count = () => { $("mvCount").textContent = `${chosen().length} questions will move. Untick any that should stay.`; };
      const fillList = () => { const l = (sets.find(x => x[0] === $("mvSet").value) || sets[0])[2];
        $("mvList").innerHTML = l.map(q => `<label><input type="checkbox" value="${esc(q.id)}" checked><span>${esc(plain(q.text || q.case).slice(0, 140))}<small>${esc([(q.exam || []).join(" · "), srcText(q)].filter(Boolean).join(" | "))}</small></span></label>`).join(""); count(); };
      const fillCh = () => { const c = +$("mvCls").value, s = $("mvSub").value, chs = s ? chapList(c, s, true).map(x => x.n) : [], same = chs.find(n => sameName(n, from.chapter));
        $("mvCh").innerHTML = `<option value="">Choose a chapter</option>` + chs.map(n => `<option value="${esc(n)}"${n === same ? " selected" : ""}>${esc(n)}</option>`).join("") + (s && !same ? `<option value="${esc(from.chapter)}">New chapter: ${esc(from.chapter)}</option>` : ""); };
      const fillSub = () => { const c = +$("mvCls").value, t = twin(c);
        $("mvSub").innerHTML = `<option value="">Choose a subject</option>` + subjNames(c).map(s => `<option value="${esc(s)}"${s === t ? " selected" : ""}>${esc(s)}</option>`).join(""); fillCh(); };
      $("mvSet").onchange = fillList; $("mvList").onchange = count; $("mvCls").onchange = fillSub; $("mvSub").onchange = fillCh;
      fillList(); fillSub();
    } });
  if (v !== "ok") return;
  const qs = chosen(), to = dest();
  await busy("Moving…", async () => {
    await api.moveQuestions(qs, to, d => toast(`Moving… ${d} of ${qs.length}`, 60000));
    const moved = qs.map(q => ({ ...q, ...to }));
    moved.forEach(q => { if (picked.has(q.id)) picked.set(q.id, q); }); savePicked(); updateCounts(false);
    if (addFromQuestions(syllabus, moved)) await saveSyllabus();
    chapterMap = await api.chapters(); mergeChapterMap(syllabus, chapterMap);
    toast(`${qs.length} question${qs.length === 1 ? "" : "s"} moved to Class ${roman(to.cls)} · ${to.subject} · ${to.chapter}`, 6000);
  });
  renderHome(); if (curView === "bank" && nav.chapter === from.chapter) loadQuestions();
};

// Save questions to the online bank, then refresh chapters
async function saveToBank(list) {
  const base = Date.now() * 1000;
  const withSeq = list.map((q, i) => ({ ...q, exam: examsFromSrc(q), seq: base + i }));
  await api.addQuestions(withSeq, (d, t) => toast(`Saving ${d} of ${t}…`, 8000));
  if (OFFLINE) backupReminder();
  if (addFromQuestions(syllabus, withSeq)) { try { await saveSyllabus(); } catch (e) { toast("Questions saved, but the syllabus could not be updated."); } }
  chapterMap = await api.chapters();
  mergeChapterMap(syllabus, chapterMap);
  const f = withSeq[0];
  if (f) { nav.cls = f.cls; $("fClass").value = String(f.cls); saveLast(); }
  renderHome();
  if (f && curView === "bank" && nav.subject === f.subject && nav.chapter === f.chapter) loadQuestions();
  return withSeq.length;
}
// ================= Duplicate check (same class + subject + chapter) =================
// similarity 0–1 from letter-triplets of the text + options, ignoring spaces, punctuation and LaTeX commands
function dupKey(q) {
  const s = [q.case, q.text, q.reason, ...(isMCQ(q.type) ? q.opts || [] : [])].join(" ").toLowerCase()
    .replace(/\\(d?frac|sqrt|vec|hat|overrightarrow|left|right|mathrm|text|rm|times|cdot|quad|qquad|displaystyle)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, "");
  const g = new Set(); for (let i = 0; i + 3 <= s.length; i++) g.add(s.slice(i, i + 3)); if (!g.size && s) g.add(s);
  return g;
}
function dupScore(a, b) { if (!a.size || !b.size) return 0; let n = 0; const [x, y] = a.size < b.size ? [a, b] : [b, a]; for (const t of x) if (y.has(t)) n++; return 2 * n / (a.size + b.size); }
const DUP_MIN = 0.65, DUP_SAME = 0.9;
// One dialog: the new question + the similar ones in the bank. Resolves with what the admin chose.
function dupDialog(nq, matches, step) {
  return new Promise(async res => {
    const cards = [{ q: nq, isNew: true }, ...matches.map(m => ({ q: m.q, score: m.score }))];
    const need = matches.flatMap(m => [...(m.q.hasImg ? [m.q.id] : []), ...oIdsOf(m.q)]).filter(id => !imgCache[id]);
    if (need.length) { try { Object.assign(imgCache, await api.images(need)); } catch (e) {} }
    $("dupTitle").textContent = (matches.some(m => m.score >= DUP_SAME) ? "Same question already in the bank" : "Similar question found") + (step ? ` (${step})` : "");
    $("dupMsg").textContent = "";
    $("dupList").innerHTML = cards.map((c, i) => { const q = c.q, img = c.isNew ? q.img : imgCache[q.id];
      const tag = c.isNew ? `<span class="dtag new">${nq._editing ? "Your edited question" : "New question"}</span>` : `<span class="dtag ${c.score >= DUP_SAME ? "same" : "sim"}">In bank · ${Math.round(c.score * 100)}% ${c.score >= DUP_SAME ? "same" : "similar"}</span>`;
      const opts = isMCQ(q.type) ? `<ol class="dopts" type="a">${(q.opts || []).map((o, k) => `<li${String(q.ans || "").toLowerCase() === "abcd"[k] ? ' class="ok"' : ""}>${mt(o)}${hasOImg(q) && oSrc(q, k) ? `<img class="wothumb" src="${oSrc(q, k)}" alt="">` : ""}</li>`).join("")}</ol>` : "";
      return `<div class="dupc${c.isNew ? " isnew" : ""}" data-i="${i}">
        <div class="dtop"><label class="dkeep"><input type="checkbox" checked data-k="${i}"><span>Keep</span></label>${tag}<label class="dword"><input type="radio" name="dupWord" value="${i}"><span>Use this wording</span></label></div>
        <div class="chips"><span class="chip t">${TYPES[q.type] || esc(q.type)}</span><span class="chip">${esc(normExam(q.exam, q.src).join(" · "))}</span>${q.marks ? `<span class="chip">${esc(q.marks)} mark${q.marks == 1 ? "" : "s"}</span>` : ""}${diffChip(q)}${q.src && q.src.length ? `<span class="chip srcchip">${esc(srcText(q))}</span>` : ""}${q.concept ? `<span class="chip conchip">${esc(q.concept)}</span>` : ""}</div>
        ${q.case ? `<div class="dtxt dcase">${mt(q.case)}</div>` : ""}<div class="dtxt">${mt(q.text)}</div>${q.type === "AR" && q.reason ? `<div class="dtxt"><b>R:</b> ${mt(q.reason)}</div>` : ""}${opts}
        ${img ? `<img class="dimg" src="${img}" alt="Diagram">` : q.hasImg ? `<span class="chip imgchip">Diagram</span>` : ""}
        ${!isMCQ(q.type) && q.ans ? `<div class="dans">Answer: ${mt(q.ans)}</div>` : ""}</div>`; }).join("");
    const ticked = () => [...$("dupList").querySelectorAll("[data-k]")].filter(x => x.checked).map(x => +x.dataset.k);
    const paint = () => { const t = new Set(ticked()); $("dupList").querySelectorAll(".dupc").forEach(el => el.classList.toggle("off", !t.has(+el.dataset.i)));
      const del = cards.filter((c, i) => !c.isNew && !t.has(i)).length; $("dupSave").textContent = del ? `Save ticked · delete ${del} old` : "Save ticked"; };
    $("dupList").onchange = paint; paint();
    const done = v => { $("dupModal").hidden = true; $("dupSave").onclick = $("dupMerge").onclick = $("dupCancel").onclick = $("dupX").onclick = null; res(v); };
    $("dupCancel").onclick = $("dupX").onclick = () => done({ act: "cancel" });
    $("dupSave").onclick = () => { const t = new Set(ticked()); if (!t.size) { $("dupMsg").textContent = "Tick at least one question, or tap Cancel."; return; }
      done({ act: "save", keepNew: t.has(0), del: cards.filter((c, i) => !c.isNew && !t.has(i)).map(c => c.q) }); };
    $("dupMerge").onclick = () => { const t = new Set(ticked()), w = $("dupList").querySelector("[name=dupWord]:checked");
      if (t.size < 2) { $("dupMsg").textContent = "Tick at least two questions to merge them."; return; }
      if (!w || !t.has(+w.value)) { $("dupMsg").textContent = "Choose “Use this wording” on one of the ticked questions."; return; }
      const k = +w.value, group = cards.filter((c, i) => t.has(i)), keep = cards[k];
      const src = []; for (const c of group) for (const x of c.q.src || []) if (!src.some(y => y.s === x.s && (y.y || "") === (x.y || ""))) src.push(x);
      const exam = normExam(group.flatMap(c => c.q.exam || []), src);
      const ans = keep.q.ans || (group.find(c => c.q.type === keep.q.type && c.q.ans) || {}).q?.ans || "";
      const concept = keep.q.concept || (group.find(c => c.q.concept) || {}).q?.concept || "";
      const diff = keep.q.diff || (group.find(c => c.q.diff) || {}).q?.diff || "";
      done({ act: "merge", keepNew: !!keep.isNew, keeper: keep.isNew ? null : keep.q, src, exam, ans, concept, diff,
        del: cards.filter((c, i) => !c.isNew && c !== keep).map(c => c.q) }); };
    $("dupModal").hidden = false; $("dupList").scrollTop = 0;
  });
}
// Check new questions against their chapters. Returns null if cancelled, else { keep: [...new questions to save], del: [...old], upd: [...old with changes] }
async function dedupe(list, opts = {}) {
  const out = { keep: [], del: new Map(), upd: new Map() }, bank = new Map();
  let todo = 0;
  for (const q of list) { const k = q.cls + "|" + q.subject + "|" + q.chapter;
    if (!bank.has(k)) { let qs = []; try { qs = await api.questions(q.cls, q.subject, q.chapter); } catch (e) {} bank.set(k, qs.map(x => ({ q: x, key: dupKey(x) }))); } }
  const found = list.map(q => { const kq = dupKey(q), here = bank.get(q.cls + "|" + q.subject + "|" + q.chapter);
    const m = here.filter(x => x.q.id !== opts.selfId).map(x => ({ q: x.q, score: dupScore(kq, x.key) })).filter(x => x.score >= DUP_MIN).sort((a, b) => b.score - a.score).slice(0, 6);
    if (m.length) todo++; return m; });
  let step = 0;
  for (let i = 0; i < list.length; i++) {
    const q = list[i], m = found[i].filter(x => !out.del.has(x.q.id)).map(x => ({ ...x, q: out.upd.get(x.q.id) || x.q }));
    if (!m.length) { out.keep.push(q); continue; }
    step++; const r = await dupDialog(opts.editing ? { ...q, _editing: true } : q, m, todo > 1 ? `${step} of ${todo}` : "");
    if (r.act === "cancel") return null;
    r.del.forEach(o => { out.del.set(o.id, o); out.upd.delete(o.id); });
    if (r.act === "save") { if (r.keepNew) out.keep.push(q); else if (opts.editing) out.dropSelf = true; continue; }
    const patch = { src: r.src, exam: r.exam, ...(r.ans ? { ans: r.ans } : {}), ...(r.concept ? { concept: r.concept } : {}), ...(r.diff ? { diff: r.diff } : {}) };
    if (r.keepNew) out.keep.push({ ...q, ...patch });
    else { out.upd.set(r.keeper.id, { ...r.keeper, ...patch }); if (opts.editing) out.dropSelf = true; }
  }
  return out;
}
// Delete / update the old questions the admin chose in the duplicate dialogs
async function applyDedupe(d) {
  for (const q of d.del.values()) { await api.deleteQuestion(q); picked.delete(q.id); delete imgCache[q.id]; current = current.filter(x => x.id !== q.id); }
  for (const q of d.upd.values()) { const data = { ...q }; delete data.id; delete data.hasImg; delete data.createdAt; delete data.updatedAt;
    const saved = await api.updateQuestion(q.id, data, "keep"); const i = current.findIndex(x => x.id === q.id); if (i >= 0) current[i] = saved; if (picked.has(q.id)) picked.set(q.id, saved); }
  if (d.del.size || d.upd.size) { savePicked(); try { chapterMap = await api.chapters(); mergeChapterMap(syllabus, chapterMap); } catch (e) {} if (curView === "bank" && nav.chapter) renderList(); updateCounts(); }
  return { deleted: d.del.size, merged: d.upd.size };
}
const dedupeNote = (r, saved) => [saved ? `${saved} saved` : "", r.merged ? `${r.merged} merged into old` : "", r.deleted ? `${r.deleted} old deleted` : ""].filter(Boolean).join(" · ");
// option pictures: q.oimg = [aspect ratio or 0] × 4, pictures in imgCache["<id>_o<k>"] (or q.oimgs while not saved yet)
const hasOImg = q => isMCQ(q.type) && Array.isArray(q.oimg) && q.oimg.some(Boolean);
const oSrc = (q, k) => (q.oimgs && typeof q.oimgs[k] === "string" && q.oimgs[k].startsWith("data:")) ? q.oimgs[k] : imgCache[q.id + "_o" + k] || null;
const oIdsOf = q => (hasOImg(q) || hasSImg(q)) ? q.oimg.map((a, k) => a ? q.id + "_o" + k : null).filter(Boolean) : [];
// case study: sub-question pictures use the same slots (q.oimg[k], "<id>_o<k>"), k = sub-question in writing order
const hasSImg = q => q.type === "CS" && Array.isArray(q.oimg) && q.oimg.some(Boolean);
const sSrc = (q, k) => hasSImg(q) && q.oimg[k] ? oSrc(q, k) : null;
// written answer for the key: a case study lists its sub-questions' answers, "(i) (b)", "(ii) 2.5 m/s" …
const wAns = q => { if (q.type !== "CS" || String(q.ans || "").trim()) return String(q.ans || "");
  const { items } = parseCase(q.text), A = x => x.ans ? (x.mcq && /^[abcd]$/.test(x.ans) ? `(${x.ans})` : x.ans) : "–";
  return items.filter(it => !it.plain).map((it, i) => { let t = `(${ROMAN[i] || i + 1}) ${A(it)}`; for (let a = it.alt; a; a = a.alt) t += ` OR ${A(a)}`; return t; }).join("\n"); };
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
// sub-questions as worksheet blocks: (i) text, its picture, its options, then OR and the other choice
function csHTML(q) {
  const { items } = parseCase(q.text), W = q.oimgW || 60;
  const one = (it, lab) => `<div class="s">${lab}${mt(it.text).replace(/\n/g, "<br>")}</div>`
    + (sSrc(q, it.k) ? `<div class="qimg"><img src="${sSrc(q, it.k)}" alt="" style="width:${W}%;aspect-ratio:${q.oimg[it.k] || 1.5}"></div>` : hasSImg(q) && q.oimg[it.k] ? `<div class="qimg"><div class="oimiss" style="width:${W}%;aspect-ratio:${q.oimg[it.k]}"></div></div>` : "")
    + (it.mcq ? optsHTML(it.opts) : "");
  return items.map((it, i) => { if (it.plain) return one(it, "");
    const rn = `(${ROMAN[i] || i + 1})`;
    if (bpDraw) {   // board paper: "(iii) (A) … OR (iii) (B) …", marks 1, 1, 2 in the marks column
      const mk = items.length === 3 ? [1, 1, 2][i] : items.length === 4 ? 1 : 0, L = t => `${mk ? `<span class="bpm">${mk}</span>` : ""}<b class="csn">${rn}${t ? ` (${t})` : ""}</b> `;
      let h = one(it, L(it.alt ? "A" : "")), k = 1; for (let a = it.alt; a; a = a.alt) h += `<div class="s csor">OR</div>` + one(a, L("ABCD"[k++]));
      return h;
    }
    const lab = `<b class="csn">${rn}</b> `; let h = one(it, lab);
    for (let a = it.alt; a; a = a.alt) h += `<div class="s csor">OR</div>` + one(a, lab);
    return h; }).join("");
}
// 4 in a row when the pictures are small and the option texts short, else 2 × 2
function oLayout(q, list) { const W = q.oimgW || 60, short = list.every(o => !o || textW(plain(o)) <= 50); const per = W <= 45 && short ? 4 : 2; return { per, pct: per === 4 ? Math.min(100, W * 2) : W }; }
function oGridHTML(q, list, lab) {
  const { per, pct } = oLayout(q, list);
  const cell = (o, i) => { const s = oSrc(q, i), ar = q.oimg[i] || 1;
    return `<div class="oi"><span class="l"${lab ? ` style="${lab}"` : ""}>${optL(i)}</span><div class="ob">${o ? `<div>${mt(o)}</div>` : ""}${s ? `<img src="${s}" alt="" style="width:${pct}%;aspect-ratio:${ar}">` : q.oimg[i] ? `<div class="oimiss" style="width:${pct}%;aspect-ratio:${ar}"></div>` : ""}</div></div>`; };
  const rows = []; for (let i = 0; i < list.length; i += per) rows.push(`<div class="ogi c${per}">${list.slice(i, i + per).map((o, j) => cell(o, i + j)).join("")}</div>`);
  return rows;
}
async function loadPickedImages() {
  const need = [...picked.values()].flatMap(q => [...(q.hasImg ? [q.id] : []), ...oIdsOf(q)]).filter(id => !imgCache[id]);
  if (need.length) { try { Object.assign(imgCache, await api.images(need)); } catch (e) { toast("Some diagrams could not be loaded."); } }
}

// ================= My Worksheets & Drafts =================
let currentDraft = null;           // {id, name} while editing a draft
let lastSavedSig = "";
const WS_KEYS = ["cls", "topic", "group", "marks", "key", "wmOn", "srcOn", "font", "qScale", "imgSizes", "tp", "tpTime", "tpMM", "tpIns", "tpNeg", "tpAns", "tpEval", "bp"];
// Diagram size: the teacher's choice for this worksheet, else the admin's default
const effW = q => ((settings.imgSizes || {})[q.id]) || q.imgW || 70;
function snapshot(kind, name) {
  const qs = JSON.parse(JSON.stringify([...picked.values()]));
  return { kind, name, count: qs.length, questions: qs, ws: Object.fromEntries(WS_KEYS.map(k => [k, settings[k]])), updatedAt: Date.now() };
}
async function autoSaveWorksheet() {
  const sig = [...picked.keys()].join(",") + "|" + settings.topic + "|" + settings.cls;
  if (sig === lastSavedSig) return;
  try { await api.saveWorksheet(null, snapshot("saved", settings.topic || "Worksheet")); lastSavedSig = sig; } catch (e) { /* history is a convenience */ }
}
$("draftBtn").onclick = () => {
  if (!picked.size) { toast("Tick some questions first"); return; }
  $("dmName").value = currentDraft ? currentDraft.name : (settings.topic || "Draft") + " · " + fmtDate(Date.now());
  $("dmMsg").textContent = ""; $("draftModal").hidden = false; $("dmName").focus();
};
$("dmX").onclick = $("dmCancel").onclick = () => { $("draftModal").hidden = true; };
$("dmSave").onclick = async () => {
  const name = $("dmName").value.trim() || "Draft"; const b = $("dmSave"); b.disabled = true; $("dmMsg").textContent = "Saving…";
  try {
    const id = await api.saveWorksheet(currentDraft ? currentDraft.id : null, snapshot("draft", name));
    currentDraft = { id, name }; store.set("ws_draft_" + user.uid, currentDraft);
    $("draftModal").hidden = true; $("draftNote").hidden = false; $("draftNote").textContent = `Editing draft: ${name}`; toast("Draft saved");
  } catch (e) { $("dmMsg").textContent = "Could not save. Check your internet and try again."; }
  finally { b.disabled = false; }
};
$("wsClear").onclick = () => {
  const b = $("wsClear");
  if (picked.size && b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "Tap again to clear"; setTimeout(() => { b.dataset.armed = ""; b.textContent = "Start new"; }, 4000); return; }
  b.dataset.armed = ""; b.textContent = "Start new";
  bpEnd(); picked.clear(); savePicked(); currentDraft = null; store.set("ws_draft_" + user.uid, null); settings.imgSizes = {}; settings.tpTime = ""; settings.tpMM = ""; $("wTpTime").value = ""; $("wTpMM").value = "";
  settings.topic = ""; settings.cls = ""; $("wTopic").value = ""; $("wClass").value = ""; saveSet();
  updateCounts(true); renderPreview(); $("draftNote").hidden = true; toast("Started a new worksheet");
};
let wsCache = [];
async function renderWorksheets(kind) {
  const box = $(kind === "draft" ? "draftList" : "savedList");
  box.innerHTML = `<div class="loadingrow">Loading…</div>`;
  try { wsCache = await api.listWorksheets(kind); }
  catch (e) { box.innerHTML = `<div class="empty">Could not load. Check your internet.</div>`; return; }
  box.innerHTML = wsCache.length ? wsCache.map(w => `<div class="wrow"><div class="wt"><span class="wico${kind === "draft" ? " d" : ""}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${kind === "draft" ? '<path d="M4 20h4L19 9l-4-4L4 16z"/>' : '<path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5"/>'}</svg></span>
    <div class="wm"><b>${esc(w.name)}</b><span>${w.count} question${w.count === 1 ? "" : "s"} · ${fmtDate(w.updatedAt)}${w.ws && w.ws.cls ? " · " + esc(w.ws.cls) : ""}</span></div></div>
    <div class="wa"><button class="btn primary" data-wopen="${esc(w.id)}">${kind === "draft" ? "Continue" : "Open"}</button>${kind === "draft" ? "" : `<button class="btn" data-wpdf="${esc(w.id)}">Download</button>`}<button class="btn del" data-wdel="${esc(w.id)}">Delete</button></div></div>`).join("")
    : `<div class="empty">${kind === "draft" ? "No drafts yet. On the worksheet screen, tap “Save as draft”." : "No worksheets yet. Every PDF you download will appear here."}</div>`;
}
async function openWorksheet(id, thenPdf) {
  const w = await api.getWorksheet(id); if (!w) { toast("That worksheet was not found"); return; }
  picked = new Map((w.questions || []).map(q => [q.id, q])); savePicked();
  bpEnd(); Object.assign(settings, { bp: null }, w.ws || {}); settings.imgSizes = { ...((w.ws || {}).imgSizes || {}) }; fillSettingsUI(); saveSet();
  currentDraft = w.kind === "draft" ? { id: w.id, name: w.name } : null; store.set("ws_draft_" + user.uid, currentDraft);
  lastSavedSig = w.kind === "saved" ? [...picked.keys()].join(",") + "|" + settings.topic + "|" + settings.cls : "";
  updateCounts(true); show("ws");
  if (thenPdf) $("dlPdf").click();
}
["savedList", "draftList"].forEach(id => $(id).addEventListener("click", async e => {
  const o = e.target.closest("[data-wopen]"), p = e.target.closest("[data-wpdf]"), d = e.target.closest("[data-wdel]");
  try {
    if (o) await openWorksheet(o.dataset.wopen, false);
    else if (p) await openWorksheet(p.dataset.wpdf, true);
    else if (d) {
      if (d.dataset.armed !== "1") { d.dataset.armed = "1"; d.textContent = "Tap again"; setTimeout(() => { if (d.isConnected) { d.dataset.armed = ""; d.textContent = "Delete"; } }, 4000); return; }
      await api.deleteWorksheet(d.dataset.wdel);
      if (currentDraft && currentDraft.id === d.dataset.wdel) { currentDraft = null; store.set("ws_draft_" + user.uid, null); }
      renderWorksheets(id === "draftList" ? "draft" : "saved"); toast("Deleted");
    }
  } catch (err) { toast("Could not do that. Check your internet."); }
}));

// ================= Refer & Earn =================
function referLink() { return location.origin + location.pathname + "?ref=" + encodeURIComponent(user.uid); }
function renderRefer() {
  const link = referLink();
  $("refLink").value = link;
  $("refWa").href = "https://wa.me/?text=" + encodeURIComponent(`I make my worksheets with ${APP.name}. Pick questions, get a ready PDF in a minute. Join with my link: ${link}`);
  const n = profile.refRewards || 0;
  $("refEarned").textContent = n ? `You have earned ${n} free month${n === 1 ? "" : "s"} so far. Thank you!` : "Your free months will show here.";
}
$("refCopy").onclick = async () => {
  try { await navigator.clipboard.writeText($("refLink").value); toast("Link copied"); }
  catch (e) { $("refLink").select(); toast("Press and hold to copy the link"); }
};

// ================= Feedback =================
let fbRating = 0;
$("fbStars").addEventListener("click", e => {
  const b = e.target.closest("[data-r]"); if (!b) return;
  fbRating = +b.dataset.r;
  [...$("fbStars").children].forEach(x => x.classList.toggle("on", +x.dataset.r <= fbRating));
});
$("fbSend").onclick = async () => {
  const text = $("fbText").value.trim();
  if (!text && !fbRating) { $("fbMsg").textContent = "Choose stars or write a message first."; return; }
  $("fbSend").disabled = true; $("fbMsg").textContent = "Sending…";
  try {
    await api.sendFeedback({ rating: fbRating, text, name: profile.name || user.name || "", email: user.email || "" });
    $("fbText").value = ""; fbRating = 0; [...$("fbStars").children].forEach(x => x.classList.remove("on"));
    $("fbMsg").textContent = "Thank you! Your feedback was sent."; toast("Feedback sent");
  } catch (e) { $("fbMsg").textContent = "Could not send. Check your internet and try again."; }
  finally { $("fbSend").disabled = false; }
};
async function loadFeedback() {
  $("fbList").innerHTML = `<div class="loadingrow">Loading…</div>`;
  try {
    const list = await api.listFeedback();
    $("fbList").innerHTML = list.length ? list.map(f => `<div class="fbitem">${f.rating ? `<span class="st">${"★".repeat(f.rating)}${"☆".repeat(5 - f.rating)}</span>` : ""}${f.text ? `<p>${esc(f.text)}</p>` : ""}
      <div class="meta"><span>${esc(f.name || "")} · ${esc(f.email || "")}${f.createdAt ? " · " + fmtDate(f.createdAt) : ""}</span><button class="btn" data-fbdel="${esc(f.id)}">Delete</button></div></div>`).join("")
      : `<div class="empty">No feedback yet.</div>`;
  } catch (e) { $("fbList").innerHTML = `<div class="empty">Could not load feedback. Make sure the new security rules are published.</div>`; }
}
$("fbReload").onclick = loadFeedback;
$("fbList").addEventListener("click", async e => {
  const b = e.target.closest("[data-fbdel]"); if (!b) return;
  try { await api.deleteFeedback(b.dataset.fbdel); b.closest(".fbitem").remove(); } catch (err) { toast("Could not delete."); }
});

// ================= Add one question (admin) =================
// ---- add question
fillSel($("aType"),TYPE_ORDER.map(k=>[k,TYPES[k]]));
function addTypeUI(){const t=$("aType").value;$("aOpts").hidden=!isMCQ(t);$("aReasonL").hidden=t!=="AR";$("aCaseL").hidden=t!=="CS";
  $("aCTitleL").hidden=$("aCaseHint").hidden=t!=="CS";$("aImgLabel").textContent=t==="CS"?"Passage picture (optional)":"Diagram / image (optional)";subPicUI();
  $("aTextLabel").textContent=t==="AR"?"Assertion (A)":t==="CS"?"Sub-questions (Q1., Q2. …)":t==="TF"?"Statement":t==="FB"?"Question (type ______ for the blank)":"Question";
  $("aAns").placeholder={MCQ:"e.g. b",MCQJ:"e.g. b",AR:"e.g. a",TF:"True or False",FB:"Word for the blank",NUM:"e.g. 9"}[t]||"Model answer (optional)";
  $("aMarks").value=DEF_MARKS[t]||1;ansPickUI();}
// MCQ / Assertion–Reason: tick the correct option instead of typing the letter (the letter still lives in #aAns)
function ansPickUI(){const t=$("aType").value,on=isMCQ(t)||t==="AR";$("aAnsL").hidden=on;$("aAnsPick").hidden=!on;if(!on)return;
  const cur=($("aAns").value.trim().match(/^\(?([a-dA-D])\)?$/)||[])[1];const a=cur?cur.toLowerCase():"";
  $("aAnsBtns").innerHTML="abcd".split("").map((L,i)=>{const txt=t==="AR"?AR_OPTS[i]:$("aO"+i).value.trim();
    const oi=t!=="AR"&&typeof aOImg!=="undefined"&&aOImg[i];
    return `<button type="button" class="apb${a===L?" on":""}" role="radio" aria-checked="${a===L}" data-l="${L}"><b>${L}</b><span>${txt?mt(txt):oi?"":'<i class="muted">empty</i>'}${oi?`<img class="apimg" src="${oi.src}" alt="">`:""}</span></button>`}).join("")}
$("aAnsBtns").addEventListener("click",e=>{const b=e.target.closest(".apb");if(!b)return;$("aAns").value=$("aAns").value.trim().toLowerCase()===b.dataset.l?"":b.dataset.l;ansPickUI()});
["aO0","aO1","aO2","aO3"].forEach(id=>$(id).addEventListener("input",()=>{clearTimeout(ansPickUI.t);ansPickUI.t=setTimeout(ansPickUI,250)}));
$("aType").onchange=addTypeUI;
// ---- Class → Subject → Chapter → Concept pickers (shared by Add question and Word import)
const NEW="__new";
function fillPick(sel,inp,names,{none,newLabel,keep}={}){
  const prev=keep!==undefined?keep:sel.value;
  sel.innerHTML=(none!==undefined?`<option value="">${esc(none)}</option>`:"")+names.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join("")+(newLabel?`<option value="${NEW}">${esc(newLabel)}</option>`:"");
  const hit=names.find(n=>sameName(n,prev));
  sel.value=hit!==undefined?hit:prev===NEW&&newLabel?NEW:none!==undefined?"":names.length?names[0]:(newLabel?NEW:"");
  if(inp)inp.hidden=sel.value!==NEW;
}
const pickVal=(sel,inp)=>sel.value===NEW?inp.value.trim():sel.value;
function subjNames(cls){return subjList(cls,true).map(x=>x.n)}
function addFill(level,keep={}){
  const cls=+$("aClass").value;
  if(level<=0)fillPick($("aSubject"),null,subjNames(cls),{keep:keep.subject});
  if(level<=1)fillPick($("aChapter"),$("aChapterNew"),chapList(cls,$("aSubject").value,true).map(x=>x.n),{newLabel:"+ New chapter…",keep:keep.chapter});
  if(level<=2)fillPick($("aConcept"),$("aConceptNew"),$("aChapter").value===NEW?[]:conList(cls,$("aSubject").value,$("aChapter").value,true).map(x=>x.n),{none:"No concept",newLabel:"+ New concept…",keep:keep.concept});
}
$("aClass").onchange=()=>addFill(0);
$("aSubject").onchange=()=>addFill(1);
$("aChapter").onchange=()=>{$("aChapterNew").hidden=$("aChapter").value!==NEW;if(!$("aChapterNew").hidden)$("aChapterNew").focus();addFill(2)};
$("aConcept").onchange=()=>{$("aConceptNew").hidden=$("aConcept").value!==NEW;if(!$("aConceptNew").hidden)$("aConceptNew").focus()};
let addKeep=null;   // remember the last chapter/concept so several questions can be added in a row
let editing=null;   // the question being edited, or null when adding a new one
const ADD_FIELDS=["aText","aReason","aCase","aCTitle","aO0","aO1","aO2","aO3","aAns","aDiff","aChapterNew","aConceptNew"];
function clearAddForm(){ADD_FIELDS.forEach(i=>$(i).value="");$("aSrcRows").innerHTML="";aImg=null;$("aImgW").value="70";aImgUI();$("aErr").textContent="";$("aImgMsg").textContent="";$("aPasteNote").hidden=true;aOImg=[null,null,null,null];$("aOW").value="60";oImgUI();aSImg=[];subPicUI()}
function addMode(isEdit){$("addTitle").textContent=isEdit?"Edit question":"Add a question";$("addSave").textContent=isEdit?"Save changes":"Save question"}
$("addOpen").onclick=()=>{if(editing){editing=null;clearAddForm();setEx("aExam",["CBSE"])}addMode(false);$("addModal").hidden=false;
  const k=addKeep&&(!nav.chapter||(addKeep.cls===nav.cls&&addKeep.subject===nav.subject&&addKeep.chapter===nav.chapter))?addKeep:{cls:nav.cls||10,subject:nav.subject,chapter:nav.chapter,concept:fConcept&&fConcept!=="\u0000"?fConcept:""};
  $("aClass").value=String(k.cls||10);addFill(0,k);$("aErr").textContent="";addTypeUI();$("aText").focus()};
$("addCancel").onclick=$("addX").onclick=()=>{$("addModal").hidden=true};
$("addModal").addEventListener("click",e=>{if(e.target.id==="addModal")$("addModal").hidden=true});

function srcRow(s="",y=""){const d=document.createElement("div");d.className="srcrow";
  d.innerHTML=`<select aria-label="Source">${(s&&!SOURCES.includes(s)?[s,...SOURCES]:SOURCES).map(x=>`<option${x===s?" selected":""}>${esc(x)}</option>`).join("")}</select><input type="text" inputmode="numeric" maxlength="4" placeholder="Year" aria-label="Year" value="${esc(y)}"><button class="btn" type="button" aria-label="Remove source">✕</button>`;
  d.querySelector("button").onclick=()=>d.remove();$("aSrcRows").appendChild(d)}
$("aSrcAdd").onclick=()=>srcRow();
function readSrcRows(){return [...$("aSrcRows").children].map(r=>({s:r.querySelector("select").value,y:(r.querySelector("input").value.trim().match(/^(19|20)\d{2}$/)||[""])[0]}))}
let aImg=null;
function aImgUI(){const on=!!aImg;$("aImgPrev").hidden=!on;$("aImgCrop").hidden=!on;$("aImgSize").hidden=!on;$("aImgDel").hidden=!on;if(on){$("aImgPrev").src=aImg.src;$("aImgWPrev").src=aImg.src}aImgWUI();$("aImgBtn").firstChild.nodeValue=on?"Change image":"Add image"}
function aImgWUI(){const v=+$("aImgW").value;$("aImgWVal").textContent=v+"%";$("aImgWPrev").style.width=v+"%"}
$("aImgW").addEventListener("input",aImgWUI);
// any picture (file, pasted, existing) -> canvas on white, max 2000 px so cropping stays sharp
function imgCanvas(src,max=2000){return new Promise((res,rej)=>{const img=new Image();img.onload=()=>{const k=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement("canvas");c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));
  const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);res(c)};img.onerror=()=>rej(new Error("badimage"));img.src=src})}
// a picture for the question: open the crop screen, then keep the result (max 900 px)
async function aImgFrom(blob){$("aImgMsg").textContent="Preparing image…";const url=URL.createObjectURL(blob);
  try{const c=await imgCanvas(url);$("aImgMsg").textContent="";dcOpen(c,out=>{aImg=out;aImgUI()})}
  catch(e){$("aImgMsg").textContent="Could not open that image. Use JPG or PNG."}finally{URL.revokeObjectURL(url)}}
$("aImgIn").addEventListener("change",e=>{const f=e.target.files&&e.target.files[0];setTimeout(()=>{e.target.value=""},0);if(f)aImgFrom(f)});
$("aImgPaste").onclick=async()=>{
  if(!navigator.clipboard||!navigator.clipboard.read){$("aImgMsg").textContent="This browser cannot paste from this button. Press Ctrl + V, or use Add image.";return}
  try{for(const it of await navigator.clipboard.read()){const t=it.types.find(x=>x.startsWith("image/"));if(t){aImgFrom(await it.getType(t));return}}
    $("aImgMsg").textContent="No picture is copied. Copy an image or take a screenshot first."}
  catch(e){$("aImgMsg").textContent="Paste was not allowed. Press Ctrl + V, or use Add image."}};
$("aImgCrop").onclick=async()=>{if(!aImg)return;try{dcOpen(await imgCanvas(aImg.src),out=>{aImg=out;aImgUI()})}catch(e){$("aImgMsg").textContent="Could not open the image to crop."}};
// Ctrl+V with a copied picture while the question form is open (text pastes into boxes as usual)
document.addEventListener("paste",e=>{
  if($("addModal").hidden||!$("eqModal").hidden||!$("dcModal").hidden||e.defaultPrevented)return;
  const cd=e.clipboardData;if(!cd)return;const it=[...cd.items].find(i=>i.kind==="file"&&i.type.startsWith("image/"));if(!it)return;
  const t=e.target,inBox=t&&(t.tagName==="TEXTAREA"||(t.tagName==="INPUT"&&/^(text|search|)$/.test(t.type)));
  if(inBox&&(cd.getData("text/plain")||"").trim())return;
  e.preventDefault();const f=it.getAsFile();if(!f)return;const ok=t&&/^aO[0-3]$/.test(t.id)?+t.id[2]:-1;if(ok>=0)oImgFrom(ok,f);else aImgFrom(f)});
// ---- pictures inside options (MCQ): aOImg[k] = {src, ar, existing}
var aOImg=[null,null,null,null];
const OPT_PX=500;
function oImgUI(){document.querySelectorAll("#aOpts .obar").forEach(bar=>{const k=+bar.dataset.k,o=aOImg[k],th=bar.querySelector(".othumb");
    th.hidden=!o||!o.src;if(o&&o.src)th.src=o.src;bar.querySelector("[data-op=crop]").hidden=!o;bar.querySelector("[data-op=del]").hidden=!o;
    bar.querySelector(".filebtn").firstChild.nodeValue=o?"Change":"+ Image"});
  const any=aOImg.some(Boolean);$("aOSize").hidden=!any;$("aOWVal").textContent=$("aOW").value+"%";ansPickUI()}
async function oImgFrom(k,blob){const url=URL.createObjectURL(blob);
  try{const c=await imgCanvas(url);dcOpen(c,out=>{aOImg[k]=out;oImgUI()},OPT_PX)}catch(e){$("aErr").textContent="Could not open that picture. Use JPG or PNG."}finally{URL.revokeObjectURL(url)}}
$("aOpts").addEventListener("change",e=>{const k=e.target.dataset.oin;if(k==null)return;const f=e.target.files&&e.target.files[0];setTimeout(()=>{e.target.value=""},0);if(f)oImgFrom(+k,f)});
$("aOpts").addEventListener("click",async e=>{const b=e.target.closest("[data-op]");if(!b)return;const k=+b.closest(".obar").dataset.k;
  if(b.dataset.op==="del"){aOImg[k]=null;oImgUI();return}
  if(b.dataset.op==="crop"&&aOImg[k]){try{dcOpen(await imgCanvas(aOImg[k].src),out=>{aOImg[k]=out;oImgUI()},OPT_PX)}catch(err){}return}
  if(b.dataset.op==="paste"){if(!navigator.clipboard||!navigator.clipboard.read){$("aErr").textContent="This browser cannot paste from this button. Click in the option box and press Ctrl + V.";return}
    try{for(const it of await navigator.clipboard.read()){const t=it.types.find(x=>x.startsWith("image/"));if(t){oImgFrom(k,await it.getType(t));return}}$("aErr").textContent="No picture is copied."}
    catch(err){$("aErr").textContent="Paste was not allowed. Click in the option box and press Ctrl + V."}}});
$("aOW").addEventListener("input",()=>{$("aOWVal").textContent=$("aOW").value+"%"});
// ---- case study: a picture for each sub-question, aSImg[k] = {src, ar, existing}; k as in parseCase
var aSImg=[];
function subPicUI(){const on=$("aType").value==="CS";$("aSubPics").hidden=!on;if(!on)return;
  const {items}=parseCase($("aText").value);const rows=[];
  items.forEach((it,i)=>{for(let x=it,first=true;x;x=x.alt,first=false)rows.push({x,lab:it.plain?`Line ${i+1}`:`Q${x.n}${first?"":" (OR)"}`})});
  const extra=aSImg.map((o,k)=>o&&k>=rows.length?k:-1).filter(k=>k>=0);   // pictures whose sub-question was deleted from the text
  $("aSubPicList").innerHTML=rows.length||extra.length?[...rows.map(r=>({k:r.x.k,lab:r.lab,txt:plain(r.x.text)+(r.x.pic&&!aSImg[r.x.k]?" · [Diagram] – add its picture":"")})),...extra.map(k=>({k,lab:"No question",txt:"This picture's sub-question is gone. Remove it or add the question back."}))]
    .map(r=>{const o=aSImg[r.k];return `<div class="sprow" data-k="${r.k}"><b>${esc(r.lab)}</b><span class="sptxt">${esc(r.txt)}</span><span class="btn sm filebtn">${o?"Change":"+ Image"}<input type="file" accept="image/*" data-sin="${r.k}" aria-label="Picture for ${esc(r.lab)}"></span><button class="btn sm" type="button" data-sp="paste">Paste</button>${o?`<img class="othumb" src="${o.src}" alt="${esc(r.lab)} picture"><button class="btn sm" type="button" data-sp="crop">Crop</button><button class="btn sm" type="button" data-sp="del" aria-label="Remove picture">✕</button>`:""}</div>`}).join("")
    :`<span class="muted">Write Q1., Q2. … above to add a picture to a sub-question.</span>`}
$("aText").addEventListener("input",()=>{if($("aType").value!=="CS")return;clearTimeout(subPicUI.t);subPicUI.t=setTimeout(subPicUI,300)});
async function sImgFrom(k,blob){const url=URL.createObjectURL(blob);
  try{const c=await imgCanvas(url);dcOpen(c,out=>{aSImg[k]=out;subPicUI()})}catch(e){$("aErr").textContent="Could not open that picture. Use JPG or PNG."}finally{URL.revokeObjectURL(url)}}
$("aSubPicList").addEventListener("change",e=>{const k=e.target.dataset.sin;if(k==null)return;const f=e.target.files&&e.target.files[0];setTimeout(()=>{e.target.value=""},0);if(f)sImgFrom(+k,f)});
$("aSubPicList").addEventListener("click",async e=>{const b=e.target.closest("[data-sp]");if(!b)return;const k=+b.closest(".sprow").dataset.k;
  if(b.dataset.sp==="del"){aSImg[k]=null;subPicUI();return}
  if(b.dataset.sp==="crop"&&aSImg[k]){try{dcOpen(await imgCanvas(aSImg[k].src),out=>{aSImg[k]=out;subPicUI()})}catch(err){}return}
  if(b.dataset.sp==="paste"){if(!navigator.clipboard||!navigator.clipboard.read){$("aErr").textContent="This browser cannot paste from this button. Use + Image.";return}
    try{for(const it of await navigator.clipboard.read()){const t=it.types.find(x=>x.startsWith("image/"));if(t){sImgFrom(k,await it.getType(t));return}}$("aErr").textContent="No picture is copied."}
    catch(err){$("aErr").textContent="Paste was not allowed. Use + Image."}}});
// a whole case study pasted into the question box: "Case Study: …" … "End Case Study"
function fillCaseBlock(cb){$("aType").value="CS";addTypeUI();
  $("aCTitle").value=cb.title;$("aCase").value=cb.passage;$("aText").value=cb.subs;subPicUI();
  const n=caseSlots(parseCase(cb.subs).items).length;
  if(cb.pic&&!aImg)$("aImgMsg").textContent="The passage has a [Diagram] line – add its picture with Add image.";
  toast(`Case study filled: ${n} sub-question${n===1?"":"s"}`)}
// ---- diagram crop: a rectangle with four corner handles (values are 0–1 of the picture)
const dc={c:null,cb:null,r:{x:0,y:0,w:1,h:1}};
function dcOpen(canvas,cb,max=900){dc.max=max;dc.c=canvas;dc.cb=cb;dc.r={x:0,y:0,w:1,h:1};$("dcImg").src=canvas.toDataURL("image/jpeg",0.9);$("dcModal").hidden=false;dcDraw()}
function dcDraw(){const r=dc.r,s=$("dcRect").style;s.left=r.x*100+"%";s.top=r.y*100+"%";s.width=r.w*100+"%";s.height=r.h*100+"%"}
function dcDone(r){const c=dc.c,sx=Math.round(r.x*c.width),sy=Math.round(r.y*c.height),sw=Math.max(1,Math.round(r.w*c.width)),sh=Math.max(1,Math.round(r.h*c.height));
  const k=Math.min(1,(dc.max||900)/Math.max(sw,sh)),o=document.createElement("canvas");o.width=Math.max(1,Math.round(sw*k));o.height=Math.max(1,Math.round(sh*k));
  const x=o.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,o.width,o.height);x.imageSmoothingQuality="high";x.drawImage(c,sx,sy,sw,sh,0,0,o.width,o.height);
  $("dcModal").hidden=true;const cb=dc.cb;dc.c=dc.cb=null;cb&&cb({src:o.toDataURL("image/jpeg",0.88),ar:o.width/o.height})}
$("dcSave").onclick=()=>dcDone(dc.r);
$("dcAll").onclick=()=>dcDone({x:0,y:0,w:1,h:1});
$("dcX").onclick=$("dcCancel").onclick=()=>{$("dcModal").hidden=true;dc.c=dc.cb=null};
(()=>{const st=$("dcStage");let drag=null;const MIN=0.04;
  st.addEventListener("pointerdown",e=>{const h=e.target.dataset&&e.target.dataset.h,inRect=e.target.closest("#dcRect");if(!h&&!inRect)return;
    e.preventDefault();st.setPointerCapture(e.pointerId);const b=st.getBoundingClientRect();drag={h:h||"move",b,x:e.clientX,y:e.clientY,r:{...dc.r}}});
  st.addEventListener("pointermove",e=>{if(!drag)return;const dx=(e.clientX-drag.x)/drag.b.width,dy=(e.clientY-drag.y)/drag.b.height,o=drag.r;let x0=o.x,y0=o.y,x1=o.x+o.w,y1=o.y+o.h;
    if(drag.h==="move"){const nx=Math.max(0,Math.min(1-o.w,o.x+dx)),ny=Math.max(0,Math.min(1-o.h,o.y+dy));dc.r={x:nx,y:ny,w:o.w,h:o.h};dcDraw();return}
    if(drag.h.includes("w"))x0=Math.max(0,Math.min(x1-MIN,x0+dx));if(drag.h.includes("e"))x1=Math.min(1,Math.max(x0+MIN,x1+dx));
    if(drag.h.includes("n"))y0=Math.max(0,Math.min(y1-MIN,y0+dy));if(drag.h.includes("s"))y1=Math.min(1,Math.max(y0+MIN,y1+dy));
    dc.r={x:x0,y:y0,w:x1-x0,h:y1-y0};dcDraw()});
  const up=()=>{drag=null};st.addEventListener("pointerup",up);st.addEventListener("pointercancel",up)})();
$("aImgDel").onclick=()=>{aImg=null;aImgUI()};
// Open the form filled with an existing question
async function openEdit(q){
  editing=q;clearAddForm();addMode(true);
  $("aType").value=q.type;addTypeUI();
  setEx("aExam",q.exam||[]);$("aClass").value=String(q.cls);
  addFill(0,{subject:q.subject,chapter:q.chapter,concept:q.concept||""});
  $("aMarks").value=q.marks??"";$("aDiff").value=q.diff||"";$("aText").value=q.text||"";$("aReason").value=q.reason||"";$("aCase").value=q.case||"";$("aCTitle").value=q.ctitle||"";$("aAns").value=q.ans||"";
  if(isMCQ(q.type))(q.opts||[]).forEach((o,i)=>{if(i<4)$("aO"+i).value=o});ansPickUI();
  (q.src||[]).forEach(x=>srcRow(x.s,x.y));
  $("aImgW").value=String(q.imgW||70);aImgWUI();
  $("addModal").hidden=false;
  if(isMCQ(q.type)&&Array.isArray(q.oimg)&&q.oimg.some(Boolean)){$("aOW").value=String(q.oimgW||60);
    const ids=q.oimg.map((a,k)=>a?q.id+"_o"+k:null).filter(Boolean),need=ids.filter(x=>!imgCache[x]);
    if(need.length){try{Object.assign(imgCache,await api.images(need))}catch(e){}}
    if(editing!==q)return;
    aOImg=q.oimg.map((a,k)=>a?{src:imgCache[q.id+"_o"+k]||"",ar:a,existing:true}:null);oImgUI()}
  if(hasSImg(q)){const ids=oIdsOf(q),need=ids.filter(x=>!imgCache[x]);
    if(need.length){try{Object.assign(imgCache,await api.images(need))}catch(e){}}
    if(editing!==q)return;
    aSImg=q.oimg.map((a,k)=>a?{src:imgCache[q.id+"_o"+k]||"",ar:a,existing:true}:null);subPicUI()}
  if(q.hasImg){$("aImgMsg").textContent="Loading diagram…";
    try{if(!imgCache[q.id])Object.assign(imgCache,await api.images([q.id]));}catch(e){}
    if(editing!==q)return;
    if(imgCache[q.id]){aImg={src:imgCache[q.id],ar:q.imgAR||1.5,existing:true};$("aImgMsg").textContent=""}else $("aImgMsg").textContent="The diagram could not be loaded. Saving keeps the old one unless you remove or change it.";
    aImgUI()}
}
$("addSave").onclick=async()=>{
  const t=$("aType").value,text=$("aText").value.trim(),chapter=pickVal($("aChapter"),$("aChapterNew")),concept=pickVal($("aConcept"),$("aConceptNew"));
  const opts=[0,1,2,3].map(i=>$("aO"+i).value.trim());
  if(!text){$("aErr").textContent="Write the question first.";return}
  if(!$("aSubject").value){$("aErr").textContent="This class has no subjects. Add one in Admin → Syllabus.";return}
  if(!chapter){$("aErr").textContent="Choose a chapter, or type the new chapter's name.";return}
  if($("aConcept").value===NEW&&!concept){$("aErr").textContent="Type the new concept's name, or choose No concept.";return}
  if(isMCQ(t)&&opts.some((o,i)=>!o&&!aOImg[i])){$("aErr").textContent="Fill all four options (text or picture).";return}
  if((isMCQ(t)||t==="AR")&&$("aAns").value.trim()&&!/^\(?[a-dA-D]\)?$/.test($("aAns").value.trim())){$("aErr").textContent="Tick the correct option.";return}
  if(t==="AR"&&!$("aReason").value.trim()){$("aErr").textContent="Write the Reason (R).";return}
  const q={exam:getEx("aExam"),cls:+$("aClass").value,subject:$("aSubject").value,chapter,type:t,text,ans:t==="TF"?tfAns($("aAns").value.trim()):$("aAns").value.trim(),marks:+$("aMarks").value||1};
  if(!q.exam.length)q.exam=["CBSE"];
  if(isMCQ(t))q.opts=opts; if(t==="AR"){q.opts=AR_OPTS;q.reason=$("aReason").value.trim()} if(t==="CS"){q.case=$("aCase").value.trim();if($("aCTitle").value.trim())q.ctitle=$("aCTitle").value.trim()}
  if(concept)q.concept=concept;
  if($("aDiff").value)q.diff=$("aDiff").value;
  if(aImg){q.img=aImg.src;q.imgAR=aImg.ar;q.imgW=+$("aImgW").value}
  if(isMCQ(t)&&aOImg.some(Boolean)){q.oimg=aOImg.map(o=>o?+o.ar.toFixed(4):0);q.oimgs=aOImg.map(o=>o?(o.existing?"keep":o.src):null);q.oimgW=+$("aOW").value}
  else if(t==="CS"&&aSImg.some(Boolean)){const n=caseSlots(parseCase(text).items).length,m=Math.max(n,(editing&&editing.oimg||[]).length);
    const keep=[...Array(m)].map((_,k)=>k<n?aSImg[k]||null:null);   // a picture whose sub-question was deleted goes too
    if(keep.some(Boolean)){q.oimg=keep.map(o=>o?+o.ar.toFixed(4):0).slice(0,n);q.oimgs=keep.map(o=>o?(o.existing?"keep":o.src):null);q.oimgW=60}
    else if(editing&&editing.oimg)q.oimgs=keep}
  else if(editing&&editing.oimg)q.oimgs=[...Array(Math.max(4,editing.oimg.length))].map(()=>null);          // pictures removed
  const qsrc=readSrcRows();if(qsrc.length)q.src=qsrc;
  // look for the same / similar question in this chapter first
  $("addSave").disabled=true;$("aErr").textContent="Checking for similar questions…";
  let d,r;
  try{d=await dedupe([q],editing?{selfId:editing.id,editing:true}:{});if(!d){$("aErr").textContent="";$("addSave").disabled=false;return}
    r=await applyDedupe(d)}
  catch(err){$("aErr").textContent="Could not check or update the bank. Check your internet and try again.";$("addSave").disabled=false;return}
  $("addSave").disabled=false;$("aErr").textContent="";
  if(editing){
    if(d.dropSelf){try{await api.deleteQuestion(editing)}catch(e){$("aErr").textContent="Could not remove the edited question. Try again.";return}
      current=current.filter(x=>x.id!==editing.id);picked.delete(editing.id);savePicked();if(nav.chapter)renderList();updateCounts();
      editing=null;clearAddForm();addMode(false);setEx("aExam",["CBSE"]);$("addModal").hidden=true;toast(dedupeNote(r,0)||"Done");return}
    await saveEdit(editing,d.keep[0]);return}
  if(!d.keep.length){clearAddForm();$("addModal").hidden=true;toast(dedupeNote(r,0)||"Nothing saved");if(nav.chapter)loadQuestions();return}
  $("addSave").disabled=true;$("aErr").textContent="Saving…";
  try{await saveToBank(d.keep)}catch(err){$("aErr").textContent="Could not save. Check your internet and try again.";$("addSave").disabled=false;return}
  $("addSave").disabled=false;
  ["aText","aReason","aCase","aCTitle","aO0","aO1","aO2","aO3","aAns","aDiff","aChapterNew","aConceptNew"].forEach(i=>$(i).value="");aSImg=[];subPicUI();
  addKeep={cls:q.cls,subject:q.subject,chapter:q.chapter,concept:q.concept||""};$("aSrcRows").innerHTML="";aImg=null;aImgUI();$("aErr").textContent="";$("addModal").hidden=true;
  toast(r.deleted||r.merged?"Question saved · "+dedupeNote(r,0):"Question saved to the bank");
};



// Save an edited question in place (same id, same position)
async function saveEdit(old,q){
  const imgMode=aImg?(aImg.existing?"keep":"new"):(old.hasImg&&!$("aImgMsg").textContent.startsWith("The diagram could not")?"remove":"keep");
  const data={...q};delete data.img;
  if(imgMode==="keep"&&old.hasImg&&!aImg){data.imgAR=old.imgAR;data.imgW=old.imgW}
  data.seq=old.seq;data.exam=examsFromSrc(data);
  $("addSave").disabled=true;$("aErr").textContent="Saving changes…";
  let saved;
  try{saved=await api.updateQuestion(old.id,data,imgMode==="new"?q.img:imgMode);}
  catch(err){$("aErr").textContent="Could not save. Check your internet and try again.";$("addSave").disabled=false;return}
  $("addSave").disabled=false;
  if(imgMode==="new")imgCache[old.id]=q.img;if(imgMode==="remove")delete imgCache[old.id];
  if(q.oimgs)q.oimgs.forEach((d,k)=>{const x=old.id+"_o"+k;if(typeof d==="string"&&d.startsWith("data:"))imgCache[x]=d;else if(!d)delete imgCache[x]});
  if(addFromQuestions(syllabus,[saved])){try{await saveSyllabus()}catch(e){}}
  try{chapterMap=await api.chapters();mergeChapterMap(syllabus,chapterMap)}catch(e){}
  const i=current.findIndex(x=>x.id===old.id);
  const here=saved.cls===nav.cls&&saved.subject===nav.subject&&saved.chapter===nav.chapter;
  if(i>=0){if(here)current[i]=saved;else current.splice(i,1)}
  if(picked.has(old.id)){picked.set(old.id,saved);savePicked()}
  editing=null;clearAddForm();addMode(false);setEx("aExam",["CBSE"]);$("addModal").hidden=true;
  renderList();renderHome();toast(here?"Question updated":`Question updated and moved to ${saved.chapter}`);
}
// ===== Import from Excel / CSV / pasted rows =====
const TYPE_MAP={mcqj:"MCQJ","mcq jee neet":"MCQJ","mcq jee":"MCQJ","mcq neet":"MCQJ","jee mcq":"MCQJ","neet mcq":"MCQJ","jee neet mcq":"MCQJ",
  gr:"GR","give reason":"GR","give reasons":"GR",m1:"M1","1 marker":"M1","1 mark":"M1",m2:"VSA","2 marker":"VSA","2 marks":"VSA",m3:"SA","3 marker":"SA","3 marks":"SA",
  m5:"LA","5 marker":"LA","5 marks":"LA",pr:"PR",proof:"PR",proving:"PR","numerical type":"NUM","assertion / reason":"AR","fill in the blanks":"FB",
  mcq:"MCQ",ar:"AR","assertion reason":"AR","assertion-reason":"AR",sa:"SA",short:"SA","short answer":"SA",la:"LA",long:"LA","long answer":"LA",cs:"CS","case study":"CS",case:"CS",
  fb:"FB",fib:"FB",blank:"FB","fill in the blank":"FB","fill in the blanks":"FB","fill ups":"FB",tf:"TF","t/f":"TF","true false":"TF","true/false":"TF","true or false":"TF",
  num:"NUM",numerical:"NUM",integer:"NUM",numeric:"NUM",vsa:"VSA","very short":"VSA","very short answer":"VSA"};
let imReady=[];
const norm=h=>String(h||"").toLowerCase().replace(/\(.*?\)/g,"").replace(/[^a-z]/g,"");
const COLS={proof:"proof",proving:"proof",concept:"concept",subtopic:"concept",source:"src",year:"year",exam:"exam",class:"cls",subject:"subject",chapter:"chapter",type:"type",question:"text",assertion:"text",reason:"reason",passage:"case",optiona:"o0",optionb:"o1",optionc:"o2",optiond:"o3",answer:"ans",marks:"marks",difficulty:"diff",image:"img",imagesize:"imgSize"};
function imShow(step){$("imStart").hidden=step!=="start";$("imReview").hidden=step!=="review"}
function parseTSV(t){const rows=[];let row=[],cur="",q=false;
  for(let i=0;i<t.length;i++){const c=t[i];
    if(q){if(c=='"'){if(t[i+1]=='"'){cur+='"';i++}else q=false}else cur+=c}
    else if(c=='"'&&cur==="")q=true;else if(c=="\t"){row.push(cur);cur=""}else if(c=="\n"||c=="\r"){if(c=="\r"&&t[i+1]=="\n")i++;row.push(cur);rows.push(row);row=[];cur=""}else cur+=c}
  if(cur!==""||row.length){row.push(cur);rows.push(row)}return rows.filter(r=>r.some(x=>String(x).trim()))}
// "35%", "37", "Small", "Medium", "Full" -> percent of the column (10–100)
function sizePct(t){const s=String(t||"").trim().toLowerCase();const w={small:40,medium:70,full:100}[s];if(w)return w;
  const n=parseFloat(s);return Number.isFinite(n)?Math.max(10,Math.min(100,Math.round(n))):70}
// "MCQ – JEE/NEET", "2 Marker", "fill-in-the-blanks" -> lookup key
const typeKey=t=>String(t||"").toLowerCase().replace(/[–—\-\/_]+/g," ").replace(/\s+/g," ").trim();
const SUBJ_ALIAS={math:"Maths",maths:"Maths",mathematics:"Maths",bio:"Biology",phy:"Physics",chem:"Chemistry"};
function rowsToQuestions(rows,images){
  const out=[],probs=[];const newCh=new Set(),newCon=new Set();if(!rows.length){probs.push("The sheet is empty.");return {out,probs}}
  const head=rows[0].map(norm);const map=head.map(h=>COLS[h]);
  if(!map.includes("text")||!map.includes("type")){probs.push("Header row not found. Keep the template's first row (Exam, Class, Subject, Chapter, Concept, Type, Question…).");return {out,probs}}
  const isExample=r=>/^which vessel carries deoxygenated|^fishes have only two|^why is it necessary to separate|^draw a labelled diagram of a sectional|^\(i\) what do the two numbers|^in the circuit shown, what is the reading|^a ball is thrown vertically upward with speed 20|^the si unit of electric resistance is _|^resistivity of a wire depends on its length\.|^a ball is dropped from a height of 45 m|^prove that a line drawn parallel to one side|^give reason: the walls of the ventricles/i.test(r.text||"");
  let skipped=0,badDiff=0;
  rows.slice(1).forEach((r,ix)=>{const n=ix+2,v={};map.forEach((k,i)=>{if(k)v[k]=String(r[i]??"").trim()});
    if(!Object.values(v).some(Boolean))return;
    if(isExample(v)){skipped++;return}
    let type=TYPE_MAP[typeKey(v.type)];const err=[];
    if(type&&/^(y|yes|true|1|✓|proof)$/i.test(v.proof||"")&&!isMCQ(type)&&type!=="AR")type="PR";   // old "Proof" column
    if(!v.text)err.push("Question is empty");
    if(!type)err.push(`Type "${v.type||""}" should be MCQ, MCQJ, FB, TF, AR, GR, NUM, M1, M2, M3, PR, CS or M5`);
    const cls=parseInt(v.cls,10);if(![9,10,11,12].includes(cls))err.push("Class should be 9, 10, 11 or 12");
    if(!v.chapter)err.push("Chapter is empty");
    let ans=(v.ans||"").replace(/[()]/g,"");
    if(isMCQ(type)){if(!(v.o0&&v.o1&&v.o2&&v.o3))err.push("All four options are needed");ans=ans.toLowerCase();if(ans&&!/^[abcd]$/.test(ans))err.push("Answer should be a, b, c or d")}
    if(type==="AR"){if(!v.reason)err.push("Reason is empty");ans=ans.toLowerCase();if(ans&&!/^[abcd]$/.test(ans))err.push("Answer should be a, b, c or d")}
    if(type==="CS"&&!v.case)err.push("Passage is empty");
    if(type==="TF"){ans=tfAns(ans);if(ans&&!/^(True|False)$/.test(ans))err.push("Answer should be True or False")}
    let img=null;if(v.img){img=images[v.img.toLowerCase()];if(!img)err.push(`Image "${v.img}" was not selected`)}
    let subj=null,chapter=v.chapter,concept=v.concept||"";
    if([9,10,11,12].includes(cls)){const subs=subjNames(cls);
      subj=subs.find(x=>sameName(x,v.subject))||subs.find(x=>sameName(x,SUBJ_ALIAS[norm(v.subject)]));
      if(!subj)err.push(v.subject?`Subject "${v.subject}" is not in Class ${roman(cls)} (use ${subs.join(", ")}, or add it in Admin → Syllabus)`:"Subject is empty")}
    if(err.length){probs.push(`Row ${n}: ${err.join("; ")}`);return}
    const chItem=findItem(chapList(cls,subj,true),chapter);if(chItem)chapter=chItem.n;else newCh.add(cls+"|"+subj+"|"+chapter.toLowerCase());
    if(concept){const co=chItem&&findItem(chItem.k,concept);if(co)concept=co.n;else newCon.add(cls+"|"+subj+"|"+chapter.toLowerCase()+"|"+concept.toLowerCase())}
    const q={id:"i"+Date.now().toString(36)+ix,exam:normExam(v.exam||"CBSE"),cls,subject:subj,chapter,type,text:v.text,ans,
      marks:parseFloat(v.marks)||DEF_MARKS[type]};
    if(isMCQ(type))q.opts=[v.o0,v.o1,v.o2,v.o3];if(type==="AR"){q.opts=AR_OPTS;q.reason=v.reason}if(type==="CS")q.case=v.case;
    if(img){q.img=img.src;q.imgAR=img.ar;q.imgW=sizePct(v.imgSize)}
    const src=parseSources(v.src,v.year);if(src.length)q.src=src;
    if(concept)q.concept=concept;
    const diff=diffOf(v.diff);if(diff)q.diff=diff;else if(v.diff)badDiff++;
    out.push(q)});
  const notes=[];if(skipped)notes.push(`${skipped} yellow example row${skipped>1?"s":""} from the template skipped.`);
  if(badDiff)notes.push(`${badDiff} question${badDiff>1?"s have":" has"} a Difficulty that is not Easy, Moderate or Hard, so it is left as Not set.`);
  if(newCh.size||newCon.size)notes.push(`New in the syllabus: ${[newCh.size?`${newCh.size} chapter${newCh.size>1?"s":""}`:"",newCon.size?`${newCon.size} concept${newCon.size>1?"s":""}`:""].filter(Boolean).join(" and ")}. They will be added when you import. If that is a spelling mistake, fix the sheet first.`);
  return {out,probs,note:notes.join(" ")};
}
// a data-URL picture made smaller (keeps it if it is already small)
async function shrinkData(src,max){try{const c=await imgCanvas(src,max);return c.toDataURL("image/jpeg",0.88)}catch(e){return src}}
function shrinkImage(f){return new Promise(res=>{const url=URL.createObjectURL(f);const img=new Image();
  img.onload=()=>{const k=Math.min(1,900/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement("canvas");c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);
    const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);res({src:c.toDataURL("image/jpeg",0.88),ar:c.width/c.height})};
  img.onerror=()=>{URL.revokeObjectURL(url);res(null)};img.src=url})}
function imReviewShow({out,probs,note}){imReady=out;imShow("review");
  $("imSummary").textContent=out.length?`${out.length} question${out.length>1?"s":""} ready to import`:"No questions could be imported";
  $("imProblems").innerHTML=probs.length?`<b>${probs.length} row${probs.length>1?"s":""} need attention:</b><br>`+probs.map(esc).join("<br>"):"";if(note)$("imProblems").innerHTML+=(probs.length?"<br><br>":"")+esc(note);
  $("imGo").disabled=!out.length;$("imMsg").textContent=""}
$("imFile").addEventListener("change",async e=>{const files=[...(e.target.files||[])];setTimeout(()=>{e.target.value=""},0);if(!files.length)return;
  const sheetF=files.find(f=>/\.(xlsx|xls|csv)$/i.test(f.name)||/sheet|excel|csv/.test(f.type));
  if(!sheetF){$("imMsg").textContent="No Excel or CSV file was selected. Choose the filled template.";return}
  if(!window.XLSX){$("imMsg").textContent="The Excel reader did not load. Check your internet and reopen the page.";return}
  $("imMsg").textContent="Reading file…";
  try{const images={};for(const f of files.filter(f=>f!==sheetF&&/^image\//.test(f.type||"image/"))){const r=await shrinkImage(f);if(r)images[f.name.toLowerCase()]=r}
    const wbk=XLSX.read(await sheetF.arrayBuffer(),{type:"array"});
    const name=wbk.SheetNames.find(n=>/question/i.test(n))||wbk.SheetNames[0];
    const rows=XLSX.utils.sheet_to_json(wbk.Sheets[name],{header:1,defval:"",raw:false}).filter(r=>r.some(x=>String(x).trim()));
    imReviewShow(rowsToQuestions(rows,images))}
  catch(err){$("imMsg").textContent="Could not read that file. Save it as .xlsx or .csv and try again."}});
$("imPasteGo").onclick=()=>{const t=$("imPaste").value;if(!t.trim()){$("imMsg").textContent="Paste the copied rows first.";return}
  const rows=parseTSV(t);if(rows.length&&rows[0].length<3){$("imMsg").textContent="Rows were not recognised. Copy the cells straight from the sheet, including the header row.";return}
  imReviewShow(rowsToQuestions(rows,{}))};
$("imGo").onclick=async()=>{if(!imReady.length)return;const b=$("imGo");b.disabled=true;$("imMsg").textContent="Saving to the question bank…";
  try{$("imMsg").textContent="Checking for similar questions…";const d=await dedupe(imReady);if(!d){$("imMsg").textContent="Import cancelled. Nothing was changed.";return}
    const r=await applyDedupe(d);$("imMsg").textContent="Saving to the question bank…";const n=d.keep.length?await saveToBank(d.keep):0;if(!n&&nav.chapter)loadQuestions();
    imReady=[];$("imModal").hidden=true;$("imPaste").value="";toast(dedupeNote(r,n)||"Nothing to save")}
  catch(err){$("imMsg").textContent="Could not save. Check your internet and try again."}finally{b.disabled=false}};
$("imBack").onclick=()=>imShow("start");
$("impOpen").onclick=()=>{$("imModal").hidden=false;imShow("start");$("imMsg").textContent=""};
$("imClose").onclick=()=>{$("imModal").hidden=true};
$("imModal").addEventListener("click",e=>{if(e.target.id==="imModal")$("imModal").hidden=true});



// ===== Import from Word (.docx) =====
const W_NS="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const SUPS={"0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹","+":"⁺","-":"⁻","n":"ⁿ"};
const SUBS={"0":"₀","1":"₁","2":"₂","3":"₃","4":"₄","5":"₅","6":"₆","7":"₇","8":"₈","9":"₉","+":"₊","-":"₋"};
const toSup=t=>[...t].every(c=>SUPS[c])?[...t].map(c=>SUPS[c]).join(""):"^("+t+")";
const toSub=t=>[...t].every(c=>SUBS[c])?[...t].map(c=>SUBS[c]).join(""):"_("+t+")";
const ln=el=>el.localName;
const kids=(el,name)=>[...el.children].filter(c=>ln(c)===name);
const kid=(el,name)=>[...el.children].find(c=>ln(c)===name);
const attr=(el,name)=>{if(!el)return null;for(const a of el.attributes)if(a.localName===name)return a.value;return null};
// Word equation (OMML) to LaTeX, so it is kept as a real equation: $\frac{a}{b}$, $\int_0^1$, $\vec{F}$ …
const TEX_CHR={"∫":"\\int","∬":"\\iint","∭":"\\iiint","∮":"\\oint","∑":"\\sum","∏":"\\prod","⋃":"\\bigcup","⋂":"\\bigcap"};
const TEX_DELIM={"(":"(",")":")","[":"[","]":"]","{":"\\{","}":"\\}","|":"|","‖":"\\|","⟨":"\\langle","⟩":"\\rangle","⌊":"\\lfloor","⌋":"\\rfloor","⌈":"\\lceil","⌉":"\\rceil","":"."};
const TEX_ACC={"\u0302":"\\hat","^":"\\hat","\u20d7":"\\vec","→":"\\vec","\u20d1":"\\vec","\u0305":"\\bar","¯":"\\bar","\u0304":"\\bar","\u0307":"\\dot","˙":"\\dot","\u0308":"\\ddot","¨":"\\ddot","~":"\\tilde","\u0303":"\\tilde"};
const TEX_UNI={"×":"\\times ","·":"\\cdot ","⋅":"\\cdot ","±":"\\pm ","∓":"\\mp ","≈":"\\approx ","∝":"\\propto ","≠":"\\neq ","≤":"\\leq ","≥":"\\geq ","∞":"\\infty ","→":"\\rightarrow ","⇒":"\\Rightarrow ","⇌":"\\rightleftharpoons ","∴":"\\therefore ","∵":"\\because ","∂":"\\partial ","∇":"\\nabla ","Δ":"\\Delta ","∠":"\\angle ","⊥":"\\perp ","∥":"\\parallel ","°":"^{\\circ}","−":"-","ℏ":"\\hbar ","…":"\\ldots ","′":"'"};
function texEsc(t){return t.replace(/\\/g,"\\backslash ").replace(/([{}%#&_$])/g,"\\$1").replace(/\^/g,"\\hat{}").replace(/[×·⋅±∓≈∝≠≤≥∞→⇒⇌∴∵∂∇Δ∠⊥∥°−ℏ…′]/g,c=>TEX_UNI[c])}
function ommlTex(n){const name=ln(n),c=k=>{const e=kid(n,k);return e?ommlTex(e):""};const pr=k=>kid(n,k);
  const val=(prName,child,def)=>{const p=pr(prName);const e=p&&kid(p,child);const v=attr(e,"val");return v==null?def:v};
  switch(name){
    case "t":return texEsc(n.textContent);
    case "r":{const rp=kid(n,"rPr");const sty=attr(rp&&kid(rp,"sty"),"val");const nor=rp&&kid(rp,"nor");
      const txt=[...n.children].filter(x=>ln(x)==="t").map(x=>x.textContent).join("");if(!txt)return "";
      if(nor||(/\s/.test(txt.trim())&&/[a-z]{2,}/i.test(txt)))return "\\text{"+txt.replace(/[{}\\]/g,"")+"}";
      const body=texEsc(txt).replace(/ /g,"\\ ");
      if(/^\s*(sin|cos|tan|cot|sec|csc|log|ln|exp|lim|max|min|det)\s*$/.test(txt))return "\\"+txt.trim()+" ";   // function names upright
      if(sty==="p"&&/[A-Za-z]{2,}/.test(txt)){return txt.trim().match(/^(sin|cos|tan|cot|sec|csc|log|ln|exp|lim|max|min|det)$/)?"\\"+txt.trim()+" ":"\\mathrm{"+body+"}"}
      if(sty==="b"||sty==="bi")return "\\mathbf{"+body+"}";return body}
    case "f":{const tp=val("fPr","type","bar");const a=c("num"),b=c("den");return tp==="lin"||tp==="skw"?`{${a}}/{${b}}`:tp==="noBar"?`\\genfrac{}{}{0pt}{}{${a}}{${b}}`:`\\frac{${a}}{${b}}`}
    case "sSup":return `{${c("e")}}^{${c("sup")}}`;
    case "sSub":return `{${c("e")}}_{${c("sub")}}`;
    case "sSubSup":return `{${c("e")}}_{${c("sub")}}^{${c("sup")}}`;
    case "sPre":return `{}_{${c("sub")}}^{${c("sup")}}{${c("e")}}`;
    case "rad":{const d=c("deg");const hide=val("radPr","degHide","0");return d&&!["1","on","true"].includes(hide)?`\\sqrt[${d}]{${c("e")}}`:`\\sqrt{${c("e")}}`}
    case "d":{const b=val("dPr","begChr","("),e=val("dPr","endChr",")"),sep=val("dPr","sepChr","|");
      const parts=kids(n,"e").map(ommlTex);return `\\left${TEX_DELIM[b]??b}${parts.join(sep==="|"?"\\mid ":texEsc(sep))}\\right${TEX_DELIM[e]??e}`}
    case "nary":{const ch=val("naryPr","chr","∫");const loc=val("naryPr","limLoc","");const sub=c("sub"),sup=c("sup");
      const subH=["1","on","true"].includes(val("naryPr","subHide","0")),supH=["1","on","true"].includes(val("naryPr","supHide","0"));
      const op=(TEX_CHR[ch]||texEsc(ch))+(loc==="undOvr"&&/int/.test(TEX_CHR[ch]||"")?"\\limits":"");
      return `${op}${!subH&&sub?`_{${sub}}`:""}${!supH&&sup?`^{${sup}}`:""} ${c("e")}`}
    case "acc":{const ch=val("accPr","chr","\u0302");const e=c("e");const cmd=TEX_ACC[ch];
      if(cmd==="\\hat"&&(e==="i"||e==="j"))return `\\hat{\\${e}math}`;return cmd?`${cmd}{${e}}`:`\\overset{${texEsc(ch)}}{${e}}`}
    case "bar":return val("barPr","pos","bot")==="top"?`\\overline{${c("e")}}`:`\\underline{${c("e")}}`;
    case "groupChr":{const pos=val("groupChrPr","pos","bot");return pos==="top"?`\\overbrace{${c("e")}}`:`\\underbrace{${c("e")}}`}
    case "m":{const rows=kids(n,"mr").map(r=>kids(r,"e").map(ommlTex).join(" & "));return `\\begin{matrix}${rows.join(" \\\\ ")}\\end{matrix}`}
    case "eqArr":return `\\begin{gathered}${kids(n,"e").map(ommlTex).join(" \\\\ ")}\\end{gathered}`;
    case "func":return `${c("fName")} ${c("e")}`;
    case "limLow":{const e=c("e");return /^\\?(lim|max|min)\s*$/.test(e.trim())||e.trim()==="\\lim"?`\\lim_{${c("lim")}}`:`\\underset{${c("lim")}}{${e}}`}
    case "limUpp":return `\\overset{${c("lim")}}{${c("e")}}`;
    case "box":case "borderBox":case "phant":return c("e");
    case "oMathPara":return kids(n,"oMath").map(ommlTex).join(" \\quad ");
  }
  if(/Pr$/.test(name))return "";
  return [...n.children].map(ommlTex).join("");
}
// Word equation (OMML) to readable text
function omml(n){const name=ln(n),c=k=>{const e=kid(n,k);return e?omml(e):""};
  if(name==="t")return n.textContent;
  if(name==="f"){const a=c("num"),b=c("den");return (a.length>1?"("+a+")":a)+"/"+(b.length>1?"("+b+")":b)}
  if(name==="sSup")return c("e")+toSup(c("sup"));
  if(name==="sSub")return c("e")+toSub(c("sub"));
  if(name==="sSubSup")return c("e")+toSub(c("sub"))+toSup(c("sup"));
  if(name==="rad"){const d=c("deg"),e=c("e");return (d?toSup(d):"")+"√"+(e.length>1?"("+e+")":e)}
  if(name==="d"){const beg=attr(kid(kid(n,"dPr")||n,"begChr")||null,"val")??"(",end=attr(kid(kid(n,"dPr")||n,"endChr")||null,"val")??")";return beg+kids(n,"e").map(omml).join(", ")+end}
  if(name==="nary"){const ch=attr(kid(kid(n,"naryPr")||n,"chr")||null,"val")||"∫";const lo=c("sub"),hi=c("sup");return ch+(lo?toSub(lo):"")+(hi?toSup(hi):"")+" "+c("e")}
  // accents: î ĵ k̂ (unit vectors), arrows, bars
  if(name==="acc"){const ch=attr(kid(kid(n,"accPr")||n,"chr")||null,"val")??"\u0302",e=c("e");
    if(ch==="\u0302"||ch==="^"){if(e==="i")return "î";if(e==="j")return "ĵ"}
    const cm={"\u0302":"\u0302","^":"\u0302","\u20d7":"\u20d7","→":"\u20d7","\u0305":"\u0305","¯":"\u0305","\u0307":"\u0307","˙":"\u0307","~":"\u0303","\u0303":"\u0303"}[ch]||ch;
    return e+cm}
  if(name==="bar")return c("e")+"\u0305";
  if(/Pr$/.test(name))return "";
  return [...n.children].map(omml).join("");
}
async function readDocx(file){
  if(!window.JSZip)throw new Error("nozip");
  const zip=await JSZip.loadAsync(await file.arrayBuffer());
  const xml=async p=>{const f=zip.file(p);return f?new DOMParser().parseFromString(await f.async("string"),"application/xml"):null};
  const doc=await xml("word/document.xml");if(!doc)throw new Error("notdocx");
  const rels={};const rx=await xml("word/_rels/document.xml.rels");
  if(rx)for(const r of rx.getElementsByTagName("Relationship"))rels[r.getAttribute("Id")]=r.getAttribute("Target");
  // numbering formats, so auto-numbered lists (1. 2. / a) b)) are understood
  const fmt={};const nx=await xml("word/numbering.xml");
  if(nx){const abs={};for(const a of nx.getElementsByTagNameNS(W_NS,"abstractNum")){const id=attr(a,"abstractNumId");abs[id]={};for(const l of kids(a,"lvl"))abs[id][attr(l,"ilvl")]=attr(kid(l,"numFmt"),"val")}
    for(const nm of nx.getElementsByTagNameNS(W_NS,"num")){fmt[attr(nm,"numId")]=abs[attr(kid(nm,"abstractNumId"),"val")]||{}}}
  const styleNum={};const sx=await xml("word/styles.xml");
  if(sx)for(const st of sx.getElementsByTagNameNS(W_NS,"style")){const np=kid(kid(st,"pPr")||st,"numPr");if(np)styleNum[attr(st,"styleId")]={id:attr(kid(np,"numId")||null,"val"),lv:attr(kid(np,"ilvl")||null,"val")}}
  const imgCache={};
  async function image(rid){const t=rels[rid];if(!t)return null;if(imgCache[rid])return imgCache[rid];
    const f=zip.file("word/"+t.replace(/^\.?\//,""))||zip.file(t.replace(/^\/?/,""));if(!f||!/\.(png|jpe?g|gif|bmp|webp)$/i.test(t))return null;
    const blob=new Blob([await f.async("uint8array")],{type:/png$/i.test(t)?"image/png":"image/jpeg"});
    return imgCache[rid]=await shrinkImage(blob)}
  async function para(p){let text="",imgs=[];
    const walk=async n=>{for(const ch of n.children){const nm=ln(ch);
      if(nm==="r"){const rp=kid(ch,"rPr"),va=attr(kid(rp||ch,"vertAlign")||null,"val");
        for(const x of ch.children){const xn=ln(x);
          if(xn==="t"){const t=x.textContent;text+=va==="superscript"?toSup(t):va==="subscript"?toSub(t):t}
          else if(xn==="tab")text+="\t";else if(xn==="br"||xn==="cr")text+="\n";
          else if(xn==="drawing"||xn==="pict"||xn==="object"){for(const b of x.getElementsByTagName("*"))if(ln(b)==="blip"||ln(b)==="imagedata"){const id=attr(b,"embed")||attr(b,"id");const im=id&&await image(id);if(im)imgs.push(im)}}}}
      else if(nm==="oMath"||nm==="oMathPara"){const tx=ommlTex(ch).replace(/^(\s|\\ )+|(\s|\\ )+$/g,"");if(tx)text+="$"+tx+"$"}
      else if(nm==="hyperlink"||nm==="smartTag"||nm==="ins"||nm==="sdt"||nm==="sdtContent"||nm==="fldSimple")await walk(ch)}};
    await walk(p);
    const ppr=kid(p,"pPr"),np=ppr&&kid(ppr,"numPr"),sn=styleNum[attr(ppr&&kid(ppr,"pStyle")||null,"val")]||{};let list=null;
    const id=attr(np&&kid(np,"numId")||null,"val")||sn.id,lv=attr(np&&kid(np,"ilvl")||null,"val")||sn.lv||"0";
    if(id&&id!=="0")list={fmt:(fmt[id]||{})[lv]||(lv==="0"?"decimal":"lowerLetter"),id,lv};
    return {text:text.replace(/\u00a0/g," "),imgs,list}}
  const out=[];
  async function block(el){for(const ch of el.children){const nm=ln(ch);
    if(nm==="p")out.push(await para(ch));
    else if(nm==="tbl"){const rows=[];for(const tr of kids(ch,"tr")){const cells=[];for(const tc of kids(tr,"tc")){const ps=[];for(const p of kids(tc,"p"))ps.push(await para(p));cells.push(ps)}rows.push(cells)}
      out.push({table:rows.map(r=>r.map(c=>c.map(p=>p.text).join(" ").trim()))});
      for(const r of rows)for(const c of r)for(const p of c)out.push(p)}
    else if(nm==="sdt"){const sc=kid(ch,"sdtContent");if(sc)await block(sc)}}}
  await block(kid(doc.documentElement,"body"));
  // page headers often carry "Class 11th _ Physics", "Concept _ Centre of Mass"
  const head=[];
  for(const name of Object.keys(zip.files).filter(n=>/^word\/header\d*\.xml$/.test(n)).sort()){const hx=await xml(name);if(!hx)continue;
    for(const p of hx.getElementsByTagNameNS(W_NS,"p")){const t=[...p.getElementsByTagNameNS(W_NS,"t")].map(x=>x.textContent).join("").trim();if(t&&!head.some(h=>h.text===t))head.push({text:t,imgs:[],list:null,header:true})}}
  return [...head,...out];
}
// Turn the paragraphs into questions
function parseWord(paras){
  const meta={};const qs=[];const key={};let cur=null,inKey=false,last="text";
  let qNum=null;
  const lf=p=>p.list?p.list.fmt:"";
  const isQList=p=>{if(!p.list||!/decimal/i.test(p.list.fmt))return false;if(qNum===null){qNum=p.list.id;return true}return p.list.id===qNum&&p.list.lv==="0"};
  const isOptList=p=>p.list&&cur&&(/letter|bullet/i.test(p.list.fmt)||(/decimal/i.test(p.list.fmt)&&!(p.list.id===qNum&&p.list.lv==="0")));
  const startQ=t=>{cur={text:t||"",opts:[],oimgs:[],imgs:[],ans:"",reason:"",assert:"",casePas:"",lines:[],src:[]};qs.push(cur);last="text"};
  const addOpt=(L,t)=>{if(!cur)return;const i="abcd".indexOf(L.toLowerCase());if(i<0)return;cur.opts[i]=(t||"").trim();last="opt"+i};
  const keyPairs=t=>{let m,re=/(?:Q\.?\s*)?(\d{1,3})\s*[.)\-:–]?\s*\(?([a-dA-D])\)?(?![a-z])/g,found=0;while((m=re.exec(t))){key[+m[1]]=m[2].toLowerCase();found++}return found};
  const OPT_SPLIT=/(?:^|\s)\(?([a-dA-D])\)\s*|(?:^|\t|\s{2,})([a-dA-D])[.)]\s+/g;
  // "Case Study: title" … "End Case Study": one case study question with its passage, sub-questions and their pictures
  let cs=null;
  const caseLine=(p,t)=>{
    if(/^end\s*(of\s*)?case\s*study\b/i.test(t)){cs=null;cur=null;return}
    if(p.list&&t&&!isCaseSub(t)&&!/^\(?[a-dA-D]\)/.test(t)){if(/decimal/i.test(p.list.fmt)){t=`Q${++cs.autoN}. ${t}`;cs.optN=0}else if(/letter/i.test(p.list.fmt))t=`(${"abcd"[Math.min(3,cs.optN++)]}) ${t}`}
    if(!cs.inSubs&&isCaseSub(t))cs.inSubs=true;
    if(!cs.inSubs){if(t&&!isCasePic(t))cs.passage.push(t);cur.imgs.push(...p.imgs);return}
    if(isCaseSub(t)){cs.slot++;cs.optN=0}
    if(t)cs.subs.push(t);
    if(p.imgs.length){if(cs.slot<0)cur.imgs.push(...p.imgs);else if(!cs.simgs[cs.slot])cs.simgs[cs.slot]=p.imgs[0]}};
  for(const p of paras){
    if(p.table){const t=p.table;
      if(t.length>=2&&/^q/i.test(t[0][0]||"")&&/^ans/i.test(t[1][0]||"")){for(let r=0;r+1<t.length;r+=2)t[r].forEach((v,i)=>{const n=parseInt(v,10),a=(t[r+1][i]||"").trim().toLowerCase().replace(/[()]/g,"");if(n&&/^[a-d]$/.test(a))key[n]=a});p.skipCells=true}
      continue}
    let t=p.text.trim();
    // an empty line with Word's own number (1. 2. 3.) starts a question whose text is on the next lines
    if(!t&&!p.imgs.length){if(!inKey&&!p.header&&isQList(p))startQ("");continue}
    if(!qs.length||p.header){const m1=t.match(/(?:topic|chapter)\s*[:\-–_]\s*(.+)/i);if(m1)meta.chapter=m1[1].trim();
      const mc=t.match(/concept\s*[:\-–_]\s*(.+)/i);if(mc)meta.concept=mc[1].trim();
      const m2=t.match(/class\s*[:\-–_]?\s*(XII|XI|IX|X|\d{1,2})(?:st|nd|rd|th)?\b/i);if(m2)meta.cls={IX:9,X:10,XI:11,XII:12}[m2[1].toUpperCase()]||parseInt(m2[1],10);
      const m3=t.match(/\b(maths?|mathematics|physics|chemistry|biology)\b/i);if(m3)meta.subject=({math:"Maths",maths:"Maths",mathematics:"Maths"})[m3[1].toLowerCase()]||m3[1][0].toUpperCase()+m3[1].slice(1).toLowerCase()}
    if(p.header)continue;
    if(!qs.length&&!meta.title&&t&&!p.list&&t.length<=120&&!/^(?:Q(?:ues(?:tion)?)?\.?\s*)?\d{1,3}\s*[.):\-–]/i.test(t))meta.title=t.replace(/\s+/g," ");
    if(/^(answer\s*key|answers|answer\s*sheet|solutions?)\s*[:\-]?\s*$/i.test(t)){inKey=true;continue}
    if(inKey){keyPairs(t);continue}
    if(cs){caseLine(p,t);continue}
    const ch=t.match(/^case\s*study\b\s*(?:\d+\s*)?[:.\-–]?\s*(.*)$/i);
    if(ch&&!/^case\s*study\s*(based|questions?)\b/i.test(t)){startQ("");cs=cur.cs={title:ch[1].trim(),passage:[],subs:[],simgs:[],slot:-1,inSubs:false,autoN:0,optN:0};cur.imgs.push(...p.imgs);continue}
    // answer line inside a question
    const am=t.match(/^(?:ans(?:wer)?|correct\s*option)\s*[.:\-–]\s*(.*)$/i);
    if(am){if(cur){const a=am[1].trim();const l=a.match(/^\(?([a-dA-D])\)?(?:\W|$)/);cur.ans=l?l[1].toLowerCase():a;last="ans"}continue}
    // a line that is only a source, e.g. "JEE Mains: 2026", "JEE Adv.", "[NEET 2019]"
    if(cur&&t.length<=60&&/^\[?\s*(jee|neet|ncert|cbse|aipmt|aiims|iit|board|exemplar)/i.test(t)){const sr=parseSources(t.replace(/[\[\]]/g,""));if(sr.length){for(const x of sr)if(!cur.src.some(y=>y.s===x.s&&y.y===x.y))cur.src.push(x);continue}}
    // new question?
    let qm=t.match(/^(?:Q(?:ues(?:tion)?)?\.?\s*)(\d{1,3})\s*[.):\-–]?\s*(.*)$/is)||t.match(/^(\d{1,3})\s*[.)]\s+(.*)$/s);
    if(!qm&&isQList(p))qm=[null,null,t];
    if(qm){startQ("");t=(qm[2]||"").trim();if(!t){cur.imgs.push(...p.imgs);continue}}
    if(!cur){continue}
    // auto-lettered option
    if(!qm&&isOptList(p)&&!/roman/i.test(lf(p))){const L="abcd"[cur.opts.filter(x=>x!==undefined).length]||"d";addOpt(L,t);if(p.imgs.length)cur.oimgs["abcd".indexOf(L)]=p.imgs[0];continue}
    // assertion / reason
    const as=t.match(/^assertion\s*(?:\(A\))?\s*[:\-–]\s*(.*)$/is);if(as){cur.assert=as[1].trim();last="assert";cur.imgs.push(...p.imgs);continue}
    const rs=t.match(/^reason\s*(?:\(R\))?\s*[:\-–]\s*(.*)$/is);if(rs){cur.reason=rs[1].trim();last="reason";continue}
    // options written as text: "(a) Two (b) Four" or "a) Two"
    if(/^\(?[a-dA-D]\)\s*|^[a-dA-D][.)]\s+/.test(t)){
      const parts=[];let m;OPT_SPLIT.lastIndex=0;while((m=OPT_SPLIT.exec(t)))parts.push({L:m[1]||m[2],i:m.index,end:OPT_SPLIT.lastIndex});
      parts.forEach((x,k)=>addOpt(x.L,t.slice(x.end,k+1<parts.length?parts[k+1].i:undefined)));
      // pictures in an option line belong to those options (one each, in order)
      if(p.imgs.length&&p.imgs.length===parts.length)parts.forEach((x,k)=>{cur.oimgs["abcd".indexOf(x.L.toLowerCase())]=p.imgs[k]});
      else if(p.imgs.length&&parts.length===1)cur.oimgs["abcd".indexOf(parts[0].L.toLowerCase())]=p.imgs[0];else cur.imgs.push(...p.imgs);continue}
    // roman sub-questions belong to the question text
    if(/roman/i.test(lf(p)))t="("+["i","ii","iii","iv","v","vi"][cur.lines.length%6]+") "+t;
    // continuation text
    if(last==="ans"&&/^[A-Za-z .&-]{2,30}:$/.test(t))continue;   // section labels such as "HOTS:"
    if(last==="ans"){if(!/^[abcd]$/.test(cur.ans))cur.ans=(cur.ans+" "+t).trim();cur.imgs.push(...p.imgs);continue}   // answer written on the next line(s)
    if(last.startsWith("opt")){const i=+last.slice(3);if(t)cur.opts[i]+=" "+t;if(p.imgs.length&&!cur.oimgs[i]){cur.oimgs[i]=p.imgs[0];continue}}
    else if(last==="reason")cur.reason+=" "+t;
    else if(last==="assert")cur.assert+=" "+t;
    else cur.lines.push(t);
    cur.imgs.push(...p.imgs);
  }
  // finalise
  const res=qs.map((q,ix)=>{const n=ix+1;let type,text=q.lines.join("\n").trim(),issues=[],passage="";
    if(q.cs){const c=q.cs,subs=c.subs.join("\n"),slots=caseSlots(parseCase(subs).items).length,iss=[];
      if(!c.passage.length)iss.push("passage is empty");if(!slots)iss.push("no sub-questions (Q1., Q2. …) found");
      return {n,type:"CS",type0:"CS",text:subs,opts:[],oimgs:c.simgs.some(Boolean)?[...Array(slots)].map((_,k)=>c.simgs[k]||null):null,reason:"",passage:c.passage.join("\n"),ctitle:c.title,ans:"",img:q.imgs[0]||null,issues:iss,use:!!slots,src:q.src,marks:DEF_MARKS.CS}}
    if(q.assert||(/assertion/i.test(text)&&q.reason)){type="AR";text=q.assert||text.replace(/^.*?assertion\s*(?:\(A\))?\s*[:\-–]\s*/is,"")}
    else if([0,1,2,3].filter(i=>q.opts[i]||q.oimgs[i]).length>=2)type=[...q.src,...parseSources((text.match(/[\[(]([^\[\]()]{3,60})[\])]\s*$/)||[])[1]||"")].some(x=>/^(JEE|NEET)/.test(x.s))?"MCQJ":"MCQ";
    else if(/read the (following )?(passage|case|paragraph|text|source)|case\s*study|case\s*based/i.test(text)){type="CS";
      const ls=q.lines.slice();const intro=/^read the|case\s*(study|based)/i.test(ls[0]||"")?ls.shift():"";
      const subIx=ls.findIndex(l=>/^\(?(i|1|a)\)/i.test(l));passage=(subIx>0?ls.slice(0,subIx):ls.slice(0,1)).join(" ");text=(subIx>0?ls.slice(subIx):ls.slice(1)).join("\n")||intro}
    else if(/^\s*(state\s+)?(whether\s+)?(the following (statement )?is\s+)?true\s*(or|\/)\s*false|\(\s*true\s*\/\s*false\s*\)\s*$/i.test(text)){type="TF";text=text.replace(/\s*\(\s*true\s*\/\s*false\s*\)\s*$/i,"").replace(/^\s*state\s+(whether\s+)?(the following (statement )?is\s+)?true\s*(or|\/)\s*false\s*[:.\-–]?\s*/i,"")}
    else if(/_{3,}|\.{6,}|…{2,}/.test(text))type=/^-?\d+(\.\d+)?$/.test((q.ans||key[n]||"").trim())||/nearest integer|numerical value|integer value/i.test(text)?"NUM":"FB";
    else if(/nearest integer|numerical value|integer value/i.test(text))type="NUM";
    else type=/\b(explain|describe|draw|derive|discuss|elaborate|differentiate)\b/i.test(text)&&text.length>90?"LA":text.length<110?"VSA":"SA";
    let src=q.src.slice();
    const tm=text.match(/\s*[\[(]([^\[\]()]{3,60})[\])]\s*$/);
    if(tm){const p=parseSources(tm[1]);if(p.length&&/\d{4}|ncert|exemplar|jee|neet|cbse|pyq|sample|board/i.test(tm[1])){for(const x of p)if(!src.some(y=>y.s===x.s&&y.y===x.y))src.push(x);text=text.slice(0,tm.index).trim()}}
    let ans=q.ans||key[n]||"";
    if(isMCQ(type)){const o=[0,1,2,3].map(i=>(q.opts[i]||"").trim());if(o.some((x,i)=>!x&&!q.oimgs[i]))issues.push("fewer than 4 options");q.opts=o;if(!/^[abcd]$/.test(ans)){if(ans)issues.push("answer is not a–d");else issues.push("no answer found");ans=/^[abcd]$/.test(ans)?ans:""}}
    if(type==="AR"&&!q.reason)issues.push("Reason not found");
    if(type==="AR"&&!/^[abcd]$/.test(ans))issues.push("no answer found");
    if(type==="TF")ans=tfAns(ans);
    // "(3 Marks)" / "[2]" at the end of a written question sets its marks and Marker type
    let marks=DEF_MARKS[type];const mm=text.match(/\s*[\[(]\s*(\d{1,2})\s*(?:marks?)?\s*[\])]\s*$/i);
    if(mm&&+mm[1]>=1&&+mm[1]<=10){marks=+mm[1];text=text.slice(0,mm.index).trim();if(["M1","VSA","SA","LA"].includes(type))type={1:"M1",2:"VSA",3:"SA",5:"LA"}[marks]||type}
    if(!["MCQ","MCQJ","AR","TF","CS"].includes(type)){if(/^\s*give\s+reasons?\b/i.test(text)){type="GR";if(!mm)marks=1}else if(/\b(prove|show)\s+that\b/i.test(text)){type="PR";if(!mm)marks=3}}
    if(!text)issues.push("question text is empty");
    const oimgs=isMCQ(type)&&q.oimgs.some(Boolean)?[0,1,2,3].map(i=>q.oimgs[i]||null):null;
    return {n,type,type0:type,text,opts:q.opts,oimgs,reason:q.reason,passage,ans,img:q.imgs[0]||null,issues,use:!!text,src,marks}});
  return {meta,qs:res};
}
let wdData=null;
function wdFill(level,keep={}){
  const cls=+$("wdCls").value;
  if(level<=0)fillPick($("wdSubject"),null,subjNames(cls),{keep:keep.subject});
  if(level<=1){const chs=chapList(cls,$("wdSubject").value,true).map(x=>x.n);
    fillPick($("wdChapter"),$("wdChapterNew"),chs,{none:"Choose chapter…",newLabel:"+ New chapter…",keep:keep.chapter!==undefined?(chs.some(c=>sameName(c,keep.chapter))||!keep.chapter?keep.chapter:NEW):undefined});
    if(keep.chapter&&$("wdChapter").value===NEW)$("wdChapterNew").value=keep.chapter}
  if(level<=2){const cs=wdConcepts(),kc=keep.concept;
    fillPick($("wdConcept"),$("wdConceptNew"),cs,{none:"No concept",newLabel:"+ New concept…",keep:kc?(cs.some(c=>sameName(c,kc))?kc:NEW):undefined});
    if(kc&&$("wdConcept").value===NEW)$("wdConceptNew").value=kc}
}
const wdConcepts=()=>$("wdChapter").value===NEW?[]:conList(+$("wdCls").value,$("wdSubject").value,$("wdChapter").value,true).map(x=>x.n);
function wdRender(){const {qs}=wdData;
  const ok=qs.filter(q=>!q.issues.length).length;
  $("wdSummary").textContent=`${qs.length} question${qs.length===1?"":"s"} found · ${ok} look complete · ${qs.length-ok} need a check`;
  const cons=wdConcepts();
  $("wdList").innerHTML=qs.map((q,i)=>`<div class="wq ${q.issues.length?"warn":""}">
    <label class="check"><input type="checkbox" data-i="${i}" class="wdUse" ${q.use?"checked":""}> <b>Q${q.n}</b></label>
    <select data-i="${i}" class="wdType" aria-label="Question type">${TYPE_ORDER.map(k=>`<option value="${k}" ${k===q.type?"selected":""}>${TYPES[k]}</option>`).join("")}</select>
    <select data-i="${i}" class="wdCon" aria-label="Concept for Q${q.n}"><option value="">Concept: same as above</option><option value="\u0000" ${q.concept==="\u0000"?"selected":""}>No concept</option>${cons.map(c=>`<option value="${esc(c)}" ${q.concept===c?"selected":""}>${esc(c)}</option>`).join("")}</select>
    <select data-i="${i}" class="wdDf" aria-label="Difficulty for Q${q.n}"><option value="">Difficulty: same as above</option>${diffOpts.map(([k,t])=>`<option value="${k}" ${q.diff===k?"selected":""}>${t}</option>`).join("")}</select>
    <div class="wtxt">${q.ctitle?`<b>${esc(q.ctitle)}</b><br>`:""}${q.passage?`<div class="opts">${esc(q.passage).slice(0,160)}…</div>`:""}${mt(q.type==="AR"?"A: "+q.text:q.text).replace(/\n/g,"<br>")}
      ${q.type==="AR"?`<div class="opts">R: ${mt(q.reason)}</div>`:""}
      ${isMCQ(q.type)?`<div class="opts">${q.opts.map((o,j)=>"abcd"[j]+") "+(o?mt(o):q.oimgs&&q.oimgs[j]?"":"<i>missing</i>")+(q.oimgs&&q.oimgs[j]?`<img class="wothumb" src="${q.oimgs[j].src}" alt="Option ${"abcd"[j]} picture">`:"")).join(" &nbsp; ")}</div>`:""}
      ${q.img?`<img class="qthumb" src="${q.img.src}" alt="Diagram">`:""}
      ${q.type==="CS"&&q.oimgs&&q.oimgs.some(Boolean)?`<div class="opts">Sub-question pictures: ${q.oimgs.map(x=>x?`<img class="wothumb" src="${x.src}" alt="">`:"").join(" ")}</div>`:""}
      <div class="opts">${q.marks?`<span class="chip">${q.marks} mark${q.marks==1?"":"s"}</span> `:""}${q.src&&q.src.length?`<span class="chip srcchip">${esc(srcText(q))}</span> `:""}Answer: <b>${mt(q.ans||"–")}</b>${q.issues.length?` · <span style="color:var(--warn)">${esc(q.issues.join(", "))}</span>`:""}</div></div></div>`).join("")||`<div class="empty">No numbered questions were found. Questions should start with Q1., 1. or Word's own numbering.</div>`;
  $("wdGo").disabled=!qs.some(q=>q.use);
}
$("wdCls").onchange=()=>{wdFill(0);wdRender()};
$("wdSubject").onchange=()=>{wdFill(1);wdRender()};
$("wdChapter").onchange=()=>{$("wdChapterNew").hidden=$("wdChapter").value!==NEW;wdFill(2);wdData.qs.forEach(q=>{if(q.concept!=="\u0000")q.concept=""});wdRender()};
$("wdConcept").onchange=()=>{$("wdConceptNew").hidden=$("wdConcept").value!==NEW};
$("wdList").addEventListener("change",e=>{const i=+e.target.dataset.i;if(Number.isNaN(i))return;
  if(e.target.classList.contains("wdUse"))wdData.qs[i].use=e.target.checked;
  if(e.target.classList.contains("wdType")){wdData.qs[i].type=e.target.value;}
  if(e.target.classList.contains("wdCon")){wdData.qs[i].concept=e.target.value;}
  if(e.target.classList.contains("wdDf"))wdData.qs[i].diff=e.target.value;
  $("wdGo").disabled=!wdData.qs.some(q=>q.use)});
$("wdFile").addEventListener("change",async e=>{const f=e.target.files&&e.target.files[0];setTimeout(()=>{e.target.value=""},0);if(!f)return;
  if(/\.doc$/i.test(f.name)){$("wdMsg").textContent="This is an old .doc file. Open it in Word and use Save As → Word Document (.docx), then try again.";return}
  $("wdMsg").textContent="Reading Word file…";
  try{const paras=await readDocx(f);wdData=parseWord(paras);wdFileName=f.name;$("wdMsg").textContent="";$("wdStart").hidden=true;$("wdReview").hidden=false;$("wdTextView").hidden=true;
    const m=wdData.meta;$("wdCls").value=String(m.cls||nav.cls||10);$("wdChapterNew").value="";$("wdConceptNew").value="";
    // a concept named in the file: find the chapter it already belongs to
    let ch=m.chapter||"";const sub=subjNames(+$("wdCls").value).find(s=>sameName(s,m.subject||nav.subject))||"";
    if(!ch&&m.concept&&sub){const hit=chapList(+$("wdCls").value,sub,true).find(c=>sameName(c.n,m.concept)||findItem(c.k,m.concept));if(hit){ch=hit.n;if(sameName(hit.n,m.concept))m.concept=""}}
    if(!ch&&!m.concept)ch=nav.chapter||"";
    $("wdDiff").value="";wdFill(0,{subject:sub,chapter:ch,concept:m.concept||""});wdRender()}
  catch(err){$("wdMsg").textContent=err&&err.message==="nozip"?"The Word reader did not load. Check your internet and reopen the page.":"Could not read that file. Make sure it is a .docx Word file."}});
$("wdGo").onclick=async()=>{const cls=+$("wdCls").value,subject=$("wdSubject").value,chapter=pickVal($("wdChapter"),$("wdChapterNew")),topCon=pickVal($("wdConcept"),$("wdConceptNew"));
  if(!subject){$("wdMsg").textContent="This class has no subjects. Add one in Admin → Syllabus.";return}
  if(!chapter){$("wdMsg").textContent="Choose a chapter, or type the new chapter's name.";return}
  const exam=getEx("wdExam");
  const add=wdData.qs.filter(q=>q.use).map((q,k)=>{const o={exam:exam.length?exam:["CBSE"],cls,subject,chapter,type:q.type,text:q.text,ans:q.type==="TF"?tfAns(q.ans):q.ans,marks:q.marks&&q.type===q.type0?q.marks:DEF_MARKS[q.type]||1};
    if(isMCQ(q.type))o.opts=q.opts.map(x=>x||"");if(q.type==="AR"){o.opts=AR_OPTS;o.reason=q.reason||""}if(q.type==="CS"){o.case=q.passage||"";if(q.ctitle)o.ctitle=q.ctitle}
    if(q.img){o.img=q.img.src;o.imgAR=q.img.ar;o.imgW=70}
    if(q.type==="CS"&&q.oimgs&&q.oimgs.some(Boolean)){o.oimg=q.oimgs.map(x=>x?+x.ar.toFixed(4):0);o.oimgs=q.oimgs.map(x=>x?x.src:null);o.oimgW=60}
    if(isMCQ(q.type)&&q.oimgs&&q.oimgs.some(Boolean)){o.oimg=q.oimgs.map(x=>x?+x.ar.toFixed(4):0);o.oimgs=q.oimgs.map(x=>x?x.src:null);o.oimgW=60}
    const common=$("wdSrc").value?[{s:$("wdSrc").value,y:/^(19|20)\d{2}$/.test($("wdYear").value.trim())?$("wdYear").value.trim():""}]:[];
    const sr=q.src&&q.src.length?q.src:common;if(sr.length)o.src=sr;
    const con=q.concept==="\u0000"?"":q.concept||topCon;if(con)o.concept=con;const df=q.diff||$("wdDiff").value;if(df)o.diff=df;return o});
  for(const o of add)if(o.oimgs)o.oimgs=await Promise.all(o.oimgs.map(d=>d?shrinkData(d,o.type==="CS"?900:OPT_PX):null));   // option pictures: 500 px, case study sub-question pictures: 900 px
  const b=$("wdGo");b.disabled=true;$("wdMsg").textContent="Checking for similar questions…";
  try{const d=await dedupe(add);if(!d){$("wdMsg").textContent="Import cancelled. Nothing was changed.";return}
    const r=await applyDedupe(d);$("wdMsg").textContent="Saving to the question bank…";
    if(d.keep.length)await saveToBank(d.keep);else if(nav.chapter)loadQuestions();
    $("wdModal").hidden=true;toast(dedupeNote(r,d.keep.length)||"Nothing to save")}
  catch(err){$("wdMsg").textContent="Could not save. Check your internet and try again."}finally{b.disabled=false}};
$("wdOpen").onclick=()=>{$("wdTitle").textContent="Import from Word";$("wdModal").hidden=false;$("wdStart").hidden=false;$("wdReview").hidden=true;$("wdTextView").hidden=true;$("wdMsg").textContent=""};
$("wdBack").onclick=()=>{$("wdStart").hidden=false;$("wdReview").hidden=true};
// ----- Text Extraction: the ticked questions as plain text for the test app (copy, or download as .txt) -----
let wdFileName="";
const wdTextNow=()=>{$("wdTxtOut").value=questionsText(wdData.qs.filter(q=>q.use),$("wdTxtTitle").value)};
$("wdTxt").onclick=()=>{if(!wdData||!wdData.qs.some(q=>q.use)){$("wdMsg").textContent="Tick at least one question first.";return}
  $("wdTxtTitle").value=(wdData.meta&&wdData.meta.title)||"";wdTextNow();
  $("wdReview").hidden=true;$("wdTextView").hidden=false;$("wdTitle").textContent="Text Extraction";
  const n=wdData.qs.filter(q=>q.use).length;$("wdMsg").textContent=`${n} question${n===1?"":"s"} in the text. Check it, then copy or download.`};
$("wdTxtTitle").addEventListener("input",wdTextNow);
$("wdTxtBack").onclick=()=>{$("wdTextView").hidden=true;$("wdReview").hidden=false;$("wdTitle").textContent=wdFileName?"Import from Word":"Import from photo";$("wdMsg").textContent=""};
$("wdTxtCopy").onclick=async()=>{const ta=$("wdTxtOut");
  try{await navigator.clipboard.writeText(ta.value);toast("Text copied")}
  catch(e){ta.focus();ta.select();let ok=false;try{ok=document.execCommand("copy")}catch(_){ok=false}toast(ok?"Text copied":"Select the text and copy it yourself")}};
$("wdTxtSave").onclick=async()=>{const name=`${(wdFileName||"questions").replace(/\.docx$/i,"").replace(/[^\w\- ]+/g,"").trim().replace(/\s+/g,"_")||"questions"}_text.txt`;
  const blob=new Blob([$("wdTxtOut").value],{type:"text/plain;charset=utf-8"});
  try{if(BRIDGE)BRIDGE.saveFile(await blobToB64(blob),name,"text/plain");else saveBlob(blob,name);toast(`${name} saved to Downloads`)}
  catch(e){$("wdMsg").textContent="Could not save the file. Use Copy text instead."}};
$("wdClose").onclick=()=>{$("wdModal").hidden=true};
$("wdModal").addEventListener("click",e=>{if(e.target.id==="wdModal")$("wdModal").hidden=true});


// ================= Logo =================
let pendingLogo=null,pendingSize=25;
const mm=v=>v*3.78;
function logoUI(){
  const have=!!settings.logo;$("logoNone").hidden=have;$("logoHave").hidden=!have;
  if(have){$("logoPrev").innerHTML=`<img src="${settings.logo}" alt="Your logo">`;$("logoInfo").textContent=`Size ${settings.logoSize||25} mm`}
}
function openModal(step){$("logoModal").hidden=false;$("logoMsg").textContent="";modalStep(step);
  setTimeout(()=>{(step==="edit"?$("lsAdd"):$("lmPick").querySelector("input")).focus()},50)}
function closeModal(){$("logoModal").hidden=true;pendingLogo=null}
function modalStep(step){$("lmPick").hidden=step!=="pick";$("lmEdit").hidden=step!=="edit";
  $("lmTitle").textContent=step==="edit"?"Adjust logo":"Upload logo";if(step==="edit")requestAnimationFrame(drawHdr)}
function drawHdr(){
  $("lsVal").textContent=pendingSize+" mm";$("lsRange").value=pendingSize;
  const box=$("hdrPrev"),w=box.clientWidth||340,sc=w/794;
  const p=pageShell(1,{logo:pendingLogo,size:pendingSize});
  const head=p.querySelector(".ws-head");const wrap=document.createElement("div");wrap.className="ws-page";wrap.style.fontFamily=curFont().fam;wrap.appendChild(head);
  wrap.style.transform=`scale(${sc})`;box.innerHTML="";box.appendChild(wrap);
  requestAnimationFrame(()=>{box.style.height=(wrap.offsetHeight*sc)+"px"});
}
// Trim the blank (white or transparent) border, then scale to a fixed 400px square:
// a big logo is shrunk, a small one is enlarged, so every logo comes out the same size on the sheet.
function fitLogo(img){
  const W=img.naturalWidth,Hh=img.naturalHeight,c=document.createElement("canvas");c.width=W;c.height=Hh;
  const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,W,Hh);x.drawImage(img,0,0);
  let l=W,t=Hh,r=-1,b=-1;
  try{const d=x.getImageData(0,0,W,Hh).data;
    for(let y=0;y<Hh;y++)for(let i=0;i<W;i++){const k=(y*W+i)*4;if(d[k]<240||d[k+1]<240||d[k+2]<240){if(i<l)l=i;if(i>r)r=i;if(y<t)t=y;if(y>b)b=y}}}catch(e){}
  if(r<0){l=0;t=0;r=W-1;b=Hh-1}
  const cw=r-l+1,ch=b-t+1,S=400,pad=8,k=(S-2*pad)/Math.max(cw,ch);
  const o=document.createElement("canvas");o.width=S;o.height=S;const ox=o.getContext("2d");
  ox.fillStyle="#fff";ox.fillRect(0,0,S,S);ox.imageSmoothingQuality="high";
  ox.drawImage(c,l,t,cw,ch,(S-cw*k)/2,(S-ch*k)/2,cw*k,ch*k);
  return o.toDataURL("image/png");
}
// Accept the picked image however the phone labels it (gallery picks often have no file extension)
function handleLogoFile(f){
  if(!f){$("logoMsg").textContent="No file was received. Please try choosing it again.";return}
  if(f.type&&!/^image\//.test(f.type)){$("logoMsg").textContent="That file is not an image. Please choose a JPG or PNG logo.";return}
  $("logoMsg").textContent="Preparing logo…";
  const done=img=>{try{pendingLogo=fitLogo(img);pendingSize=25;$("logoMsg").textContent="";modalStep("edit")}catch(err){$("logoMsg").textContent="Could not process that image. Try another JPG or PNG."}};
  const viaReader=()=>{const r=new FileReader();
    r.onerror=()=>{$("logoMsg").textContent="Could not read that file. Try another JPG or PNG."};
    r.onload=()=>{const img=new Image();img.onload=()=>done(img);img.onerror=()=>{$("logoMsg").textContent="This image format is not supported. Please use JPG or PNG."};img.src=r.result};
    r.readAsDataURL(f)};
  let url=null;try{url=URL.createObjectURL(f)}catch(e){}
  if(!url)return viaReader();
  const img=new Image();img.onload=()=>{done(img);try{URL.revokeObjectURL(url)}catch(e){}};img.onerror=()=>{try{URL.revokeObjectURL(url)}catch(e){}viaReader()};img.src=url;
}
document.querySelectorAll(".logoIn").forEach(el=>{
  const go=e=>{const f=e.target.files&&e.target.files[0];if(!f)return;handleLogoFile(f);setTimeout(()=>{try{e.target.value=""}catch(x){}},0)};
  el.addEventListener("change",go);
});
// Fallbacks: paste a copied image, or drop a file onto the popup
document.addEventListener("paste",e=>{if($("logoModal").hidden)return;const it=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith("image/"));if(it){e.preventDefault();handleLogoFile(it.getAsFile())}});
$("logoModal").addEventListener("dragover",e=>e.preventDefault());
$("logoModal").addEventListener("drop",e=>{e.preventDefault();const f=e.dataTransfer?.files?.[0];if(f)handleLogoFile(f)});
$("lsRange").addEventListener("input",()=>{pendingSize=+$("lsRange").value;drawHdr()});
$("lOpen").onclick=()=>openModal("pick");
$("lReplace").onclick=()=>openModal("pick");
$("lsResize").onclick=()=>{pendingLogo=settings.logo;pendingSize=settings.logoSize||25;openModal("edit")};
$("lmClose").onclick=closeModal;$("lsCancel").onclick=closeModal;
$("logoModal").addEventListener("click",e=>{if(e.target.id==="logoModal")closeModal()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("logoModal").hidden)closeModal()});
$("lsAdd").onclick=()=>{settings.logo=pendingLogo;settings.logoSize=pendingSize;saveSet();closeModal();logoUI();schedule();toast("Logo added")};
$("sLogoClear").onclick=()=>{settings.logo="";saveSet();logoUI();schedule();toast("Logo removed")};

// ================= Worksheet layout =================
function pageShell(n,lg){const L=lg?lg.logo:settings.logo,LS=mm(lg?lg.size:(settings.logoSize||25));
  const p=document.createElement("div");p.className="ws-page"+(settings.marks?" mkon":"");p.style.fontFamily=curFont().fam;p.style.setProperty("--qs",(curFont().size*qScale()).toFixed(2)+"px");p.style.setProperty("--qk",qScale());
  p.innerHTML=`<div class="ws-head"><div><h3>${esc(settings.academy)}</h3><div class="meta">${esc(settings.cls)}<br>Topic: ${esc(settings.topic)}</div></div>
  ${L?`<div class="ws-logo" style="width:${LS}px;height:${LS}px"><img src="${L}" alt=""></div>`:""}</div>
  ${settings.wmOn&&settings.wm?`<div class="ws-wm">${esc(settings.wm)}</div>`:""}
  ${settings.tp&&n===1&&!lg?tpHTML():""}
  <div class="ws-body"><div class="ws-col"></div><div class="ws-col"></div></div>
  <div class="ws-foot"><span>By ${esc(settings.teacher)}</span><span>☎ ${esc(settings.phone)}</span><span class="pg">Page ${n}</span></div>`;
  return p;
}
// Test paper strip on page 1: Time / M.M., a name line, general instructions
function tpHTML(){const v=tpVals(),ins=String(settings.tpIns||"").split("\n").map(x=>x.trim()).filter(Boolean);
  return `<div class="tp-strip"><span>Time: ${esc(v.time)}</span><span>M.M.: ${esc(v.mm)}</span></div>
  <div class="tp-stu"><span>Name:<i></i></span><span class="dt">Date:<i></i></span></div>
  ${ins.length?`<div class="tp-ins"><b>General Instructions</b><ol>${ins.map(x=>`<li>${mt(x)}</li>`).join("")}</ol></div>`:""}`}
let bpDraw=false;const optL=i=>bpDraw?`(${"ABCD"[i]})`:`${"abcd"[i]})`;   // bpDraw: a board paper is being drawn
let mctx;function textW(s){if(!mctx){mctx=document.createElement("canvas").getContext("2d")}mctx.font=curFont().size+'px '+curFont().fam;return mctx.measureText(s).width}
// option column is ~300px wide; if every option fits in half of it, show two per line
function optsHTML(list){const one=(o,i)=>`<div class="o"><span class="l">${optL(i)}</span><span>${mt(o)}</span></div>`;
  if(bpDraw){const w=Math.max(...list.map(o=>textW(plain(o))*(hasMath(o)?1.25:1))),per=w<=100?4:w<=235?2:1;   // full-width page: four, two or one in a line
    if(per===1)return list.map(one).join("");let h="";for(let i=0;i<list.length;i+=per)h+=`<div class="og c${per}">${list.slice(i,i+per).map((o,j)=>one(o,i+j)).join("")}</div>`;return h}
  // half column = ~145px, minus 22px label = ~123px for text; keep a safety margin so nothing wraps
  const short=list.every(o=>textW(plain(o))*(hasMath(o)?1.25:1)<=112);
  if(!short)return list.map(one).join("");
  let h="";for(let i=0;i<list.length;i+=2)h+=`<div class="og">${list.slice(i,i+2).map((o,j)=>one(o,i+j)).join("")}</div>`;return h}
// "Match List-I with List-II. List-I: (A) … (B) … List-II: (I) … (II) … Choose …" -> {intro, h1, h2, l1:[[label,text]], l2:[[label,text]], tail}, or null
const ML_SEQ = [["A","B","C","D","E","F"],["P","Q","R","S","T","U"],["a","b","c","d","e","f"],["p","q","r","s","t","u"],["I","II","III","IV","V","VI"],["i","ii","iii","iv","v","vi"],["1","2","3","4","5","6"]];
function parseMatchList(s) {
  s = String(s || "");
  // hide maths so a "(" inside an equation is never taken as a label
  const mask = s.replace(MATH_RE, m => "\u0001".repeat(m.length));
  const HDR = /\b(List|Column)\s*[-–]?\s*(I{1,2}|1|2)\b\s*[:.\-–]?\s*(?=\()/gi;
  const hs = [...mask.matchAll(HDR)];
  const h1 = hs.find(h => /^(I|1)$/i.test(h[2])), h2 = h1 && hs.find(h => h.index > h1.index && /^(II|2)$/i.test(h[2]));
  if (!h1 || !h2) return null;
  const items = (from, to) => {
    const lab = mask.slice(from).match(/^\(([^()\s]{1,3})\)/); if (!lab) return null;
    const seq = ML_SEQ.find(q => q[0] === lab[1]); if (!seq) return null;
    const starts = [from];
    for (let k = 1; k < seq.length; k++) {
      const re = new RegExp(`(^|\\s)\\(${seq[k]}\\)`, "g"); re.lastIndex = starts[k - 1] + 1;
      const m = re.exec(mask); if (!m || m.index >= to) break; starts.push(m.index + m[1].length);
    }
    if (starts.length < 2) return null;
    return starts.map((st, k) => { const end = k + 1 < starts.length ? starts[k + 1] : to; const L = `(${seq[k]})`;
      return [L, s.slice(st + L.length, end).trim()]; });
  };
  const a = items(h1.index + h1[0].length, h2.index), b0 = items(h2.index + h2[0].length, s.length);
  if (!a || !b0) return null;
  a[a.length - 1][1] = a[a.length - 1][1].replace(/[.;,]\s*$/, "");
  // the closing sentence ("Choose the correct answer …") is stuck to the last List-II item
  let tail = ""; const last = b0[b0.length - 1];
  const tm = last[1].match(/(^|[.?:;]\s+|\n\s*)((?:choose|select|pick|mark|identify|which|find|now|match|the correct)\b[\s\S]*)$/i);
  if (tm) { tail = tm[2].trim(); last[1] = last[1].slice(0, tm.index + tm[1].length).trim(); }
  const nm = h => `${h[1][0].toUpperCase()}${h[1].slice(1).toLowerCase()}-${h[2].toUpperCase()}`;
  return { intro: s.slice(0, h1.index).trim(), h1: nm(h1), h2: nm(h2), l1: a, l2: b0, tail };
}
function matchHTML(m) {
  const n = Math.max(m.l1.length, m.l2.length);
  let r = ""; for (let i = 0; i < n; i++) { const x = m.l1[i] || ["", ""], y = m.l2[i] || ["", ""];
    r += `<tr><td class="l">${esc(x[0])}</td><td>${mt(x[1])}</td><td class="l">${esc(y[0])}</td><td>${mt(y[1])}</td></tr>`; }
  return `<table class="mtl"><thead><tr><th colspan="2">${esc(m.h1)}</th><th colspan="2">${esc(m.h2)}</th></tr></thead><tbody>${r}</tbody></table>`;
}
// question text: a match list gets its two lists side by side
function qTextHTML(text,mk){const m=parseMatchList(text);if(!m)return `<div class="s">${mk}${mt(text,1)}</div>`;
  return (m.intro||mk?`<div class="s">${mk}${mt(m.intro)}</div>`:"")+matchHTML(m)+(m.tail?`<div class="s">${mt(m.tail)}</div>`:"")}
function qHTML(q,n){
  const mk=settings.marks?`<span class="mk">[${q.marks}]</span>`:"";
  // source & year: own line at the end of the question, right side, bold
  // test paper: objective questions get an answer box (on the source line when there is one)
  const ab=settings.tp&&settings.tpAns!==false&&KEY_TABLE.has(q.type)?`<span class="ab">Ans. <i class="${q.type==="FB"||q.type==="NUM"?"w":""}"></i></span>`:"";
  const st=settings.srcOn&&srcPrint(q)?`<div class="srcl${ab?" abrow":""}"><span>[${esc(srcPrint(q))}]</span>${ab}</div>`:ab?`<div class="abrow">${ab}</div>`:"";
  // no blank answer lines under written questions (removed on request)
  let b="";
  if(isMCQ(q.type))b=qTextHTML(q.text,mk)+(hasOImg(q)?oGridHTML(q,q.opts||[]).join(""):optsHTML(q.opts))+st;
  else if(q.type==="AR")b=`<div class="s ar">${mk}<b>Assertion (A):</b> ${mt(q.text)}</div><div class="s ar"><b>Reason (R):</b> ${mt(q.reason)}</div>`+optsHTML(AR_OPTS)+st;
  else if(q.type==="TF")b=`<div class="s">${mk}${mt(q.text)} (True / False)</div>`+st;
  else if(q.type!=="CS")b=qTextHTML(q.text,mk)+st;   // other types
  else if(q.type==="CS")b=`<div class="s">${mk}${q.ctitle?`<b>${mt(q.ctitle)}</b><br>`:""}Read the passage and answer the questions that follow.</div><div class="case">${mt(q.case).replace(/\n/g,"<br>")}</div>`+csHTML(q)+st;
  if(q.img){const im=`<div class="qimg"><img src="${q.img}" alt="" style="width:${effW(q)}%;aspect-ratio:${q.imgAR||1.5}"></div>`;
    const tmp=document.createElement("div");tmp.innerHTML=b;const kids=[...tmp.children];
    const after=q.type==="AR"?kids[1]:q.type==="CS"?kids[1]:kids[0];
    if(after)after.insertAdjacentHTML("afterend",im);b=tmp.innerHTML}
  const d=document.createElement("div");d.className="ws-q";d.innerHTML=`<span class="n ring">Q${n}</span><div class="qc">${b}</div>`;return d;
}
// Sections by marks: A = 1 mark, B = 2, C = 3, D = 4, E = 5; any other marks get F, G… after them.
// Inside a section, questions follow the type list (MCQ, MCQ JEE/NEET, Fill in the Blanks…).
const secOf=q=>+q.marks||DEF_MARKS[q.type]||1;
function wsSort(qs){return qs.slice().sort((a,b)=>secOf(a)-secOf(b)||TYPE_ORDER.indexOf(a.type)-TYPE_ORDER.indexOf(b.type))}
function secLetter(m,qs){if([1,2,3,4,5].includes(m))return "ABCDE"[m-1];
  const extra=[...new Set(qs.map(secOf))].filter(x=>![1,2,3,4,5].includes(x)).sort((a,b)=>a-b);return String.fromCharCode(70+extra.indexOf(m))}
// Answer as it goes in the key table: T / F for True-False
function keyAns(q){const a=String(q.ans||"").trim();if(!a)return "–";if(bpDraw&&/^[a-d]$/i.test(a))return a.toUpperCase();if(q.type==="TF"){const t=tfAns(a);return t==="True"?"T":t==="False"?"F":t}return a}
// Split question q so that everything above `limit` (px) stays; returns the continuation question, or null if nothing fits.
function splitQ(q,limit){
  const qc=q.querySelector(".qc");const blocks=[...qc.children];
  let i=blocks.findIndex(b=>b.getBoundingClientRect().bottom>limit+0.5);
  if(i<0)return "fits";
  const b=blocks[i];let cont=null;
  if(b.matches(".s,.o,.case")){
    const tw=document.createTreeWalker(b,NodeFilter.SHOW_TEXT);let node,cut=null,first=true;const seenK=new Set();
    outer:while((node=tw.nextNode())){if(node.parentElement.closest(".l,.mk"))continue;
      const kx=node.parentElement.closest(".dtab")||node.parentElement.closest(".katex");   // a table or an equation moves as one piece
      if(kx){if(seenK.has(kx))continue;seenK.add(kx);if(kx.getBoundingClientRect().bottom>limit+0.5){if(!first)cut={el:kx};break outer}first=false;continue}
      const re=/\S+/g;let m;
      while((m=re.exec(node.data))){const r=document.createRange();r.setStart(node,m.index);r.setEnd(node,m.index+m[0].length);
        const rs=r.getClientRects();const bot=rs.length?rs[rs.length-1].bottom:0;
        if(bot>limit+0.5){if(!first)cut={node,off:m.index};break outer}first=false}}
    if(cut){const r=document.createRange();if(cut.el)r.setStartBefore(cut.el);else r.setStart(cut.node,cut.off);r.setEndAfter(b.lastChild);const frag=r.extractContents();
      cont=b.cloneNode(false);if(b.classList.contains("o")){const l=document.createElement("span");l.className="l";cont.appendChild(l)}
      cont.appendChild(frag);if(!(cut.el&&cut.el.matches(".dtab")))b.classList.add("brk");cont.classList.add("cont")}
  }
  if(!cont&&i===0)return null;
  const rq=document.createElement("div");rq.className="ws-q";rq.innerHTML='<span class="n"></span><div class="qc"></div>';  // continuation: no number
  const rqc=rq.querySelector(".qc");if(cont)rqc.appendChild(cont);
  blocks.slice(cont?i+1:i).forEach(x=>rqc.appendChild(x));
  return rq;
}
// Answer key blocks for [{n: "5" or "21(A)", q}]
function keyItems(list){
  const items=[];
  // short answers (MCQ, FB, T/F, AR, Numerical) in a table; written answers listed below it
  const all=list.filter(x=>!isProof(x.q));   // proving questions have no key entry
  const obj=all.filter(x=>KEY_TABLE.has(x.q.type)),wr=all.filter(x=>!KEY_TABLE.has(x.q.type));
  if(obj.length||wr.length){
    const h=document.createElement("div");h.className="ws-sec";h.textContent="Answer Key";items.push(h);
    const mx=Math.max(0,...obj.map(x=>keyAns(x.q).length)),per=mx<=2?8:mx<=4?6:mx<=8?4:3;   // fewer, wider cells for longer answers
    for(let i=0;i<obj.length;i+=per){
      const part=obj.slice(i,i+per);while(part.length<per)part.push(null);
      const t=document.createElement("table");t.className="ws-ktab atom";
      t.innerHTML=`<tr><th>Q.</th>${part.map(x=>`<td>${x?x.n:""}</td>`).join("")}</tr><tr><th>Ans.</th>${part.map(x=>`<td class="ka">${x?mt(keyAns(x.q)):""}</td>`).join("")}</tr>`;
      items.push(t);
    }
    for(const x of wr){
      const d=document.createElement("div");d.className="ws-q wans";
      d.innerHTML=`<span class="n">Q${x.n}.</span><div class="qc">${String(wAns(x.q)||"–").split("\n").map(l=>`<div class="s">${mt(l)}</div>`).join("")}</div>`;
      items.push(d);
    }
  }
  return items;
}
function build(){
  if(bpOn())return buildBoard();
  const M=$("measure");M.innerHTML="";
  let qs=[...picked.values()].map(q=>q.hasImg?{...q,img:imgCache[q.id]||null}:q);
  if(settings.group)qs=wsSort(qs);
  if(!qs.length){return []}
  const items=[];let last=null,sec=0;
  qs.forEach((q,i)=>{if(settings.group&&secOf(q)!==last){const s=document.createElement("div");s.className="ws-sec";s.textContent=`Section ${secLetter(secOf(q),qs)}`;items.push(s);last=secOf(q)}items.push(qHTML(q,i+1))});
  if(settings.tp&&settings.tpEval!==false){
    const neg=Math.abs(parseFloat(settings.tpNeg)||0),mk=[...new Set(qs.map(q=>+q.marks||DEF_MARKS[q.type]||1))];
    const ev=document.createElement("div");ev.className="ev atom";
    ev.innerHTML=`<h4><span>Evaluation</span><span>For teacher's use</span></h4><table>
      <tr><th></th><th>Number</th><th>Marks</th></tr>
      <tr><td>Correct answers${mk.length===1?` <small>(× ${mk[0]})</small>`:""}</td><td></td><td></td></tr>
      <tr><td>Incorrect answers${neg?` <small>(× −${neg})</small>`:""}</td><td></td><td>${neg?"":"0"}</td></tr>
      <tr><td>Not attempted</td><td></td><td>0</td></tr>
      <tr class="tot"><td>Total marks</td><td colspan="2" class="tm">______ / ${esc(tpVals().mm)}</td></tr></table>
      <div class="sig"><span>Checked by: <i></i></span><span>Signature: <i></i></span></div>`;
    items.push(ev);
  }
  if(settings.key){
    items.push(...keyItems(qs.map((q,i)=>({n:i+1,q}))));
  }
  const pages=[];let page,cols,ci;
  const newPage=()=>{page=pageShell(pages.length+1);M.appendChild(page);pages.push(page);cols=page.querySelectorAll(".ws-col");ci=0};
  const advance=()=>{if(ci===0)ci=1;else newPage()};
  newPage();
  // fill column 1 completely before column 2, splitting a question across columns/pages when needed
  for(let el of items){
    for(let guard=0;guard<200;guard++){
      const col=cols[ci];col.appendChild(el);if(!guard)fitWide(el);
      const limit=col.getBoundingClientRect().bottom;
      if(el.classList.contains("atom")){
        if(el.getBoundingClientRect().bottom<=limit+0.5||col.children.length===1)break;
        col.removeChild(el);advance();continue;
      }
      if(el.classList.contains("ws-sec")){
        if(el.getBoundingClientRect().bottom+40<=limit||col.children.length===1)break;
        col.removeChild(el);advance();continue;
      }
      if(el.getBoundingClientRect().bottom<=limit+0.5)break;
      const rest=splitQ(el,limit);
      if(rest==="fits")break;
      if(rest===null){
        if(col.children.length===1)break;            // taller than a whole column; leave it
        col.removeChild(el);
        const prev=col.lastElementChild;if(prev&&prev.classList.contains("ws-sec")){col.removeChild(prev);advance();cols[ci].appendChild(prev)}else advance();
        continue;
      }
      advance();el=rest;
    }
  }
  const total=pages.length;pages.forEach((p,i)=>p.querySelector(".pg").textContent=`Page ${i+1}`);
  return pages;
}
// Load the worksheet font before measuring; otherwise lines are measured with a fallback font and columns break in the wrong place
async function ensureFonts(){const f=curFont(),fam=f.fam.split(",")[0];
  try{await Promise.race([Promise.all(["400","500","700","800"].map(w=>document.fonts.load(`${w} ${f.size}px ${fam}`,"Ab"))),new Promise(r=>setTimeout(r,4000))])}catch(e){}
  if([...picked.values()].some(q=>hasMath(q.text)||hasMath(q.case)||hasMath(q.reason)||(q.opts||[]).some(hasMath)||hasMath(q.ans))){
    try{await Promise.race([Promise.all(["KaTeX_Main","italic KaTeX_Math","KaTeX_Size1","KaTeX_Size2","KaTeX_AMS"].map(f=>document.fonts.load("16px "+f.replace(/^italic /,"")+(f.startsWith("italic")?"":""),"a"))),new Promise(r=>setTimeout(r,4000))])}catch(e){}
    try{await document.fonts.load("italic 16px KaTeX_Math","x")}catch(e){}}
  try{await document.fonts.ready}catch(e){}}
try{document.fonts.addEventListener("loadingdone",()=>{if(!$("v-ws").hidden)schedule()})}catch(e){}
let timer;function schedule(){clearTimeout(timer);timer=setTimeout(renderPreview,250)}
async function renderPreview(){
  $("wsHint").hidden=!!settings.academy;bpPanel();
  await ensureFonts();await loadPickedImages();
  const pages=build();const S=$("sheets");S.innerHTML="";
  if(!pages.length){S.innerHTML=`<div class="empty">Tick questions in the Questions tab to build a worksheet. You can tick from several chapters.</div>`;$("pageInfo").textContent="";return}
  const w=Math.min(794,S.clientWidth||794),sc=w/794;
  pages.forEach(p=>{const wrap=document.createElement("div");wrap.className="sheetwrap";wrap.style.width=w+"px";wrap.style.height=(1123*sc)+"px";
    const c=p.cloneNode(true);c.style.transform=`scale(${sc})`;wrap.appendChild(c);S.appendChild(wrap)});
  const n=picked.size;
  $("pageInfo").textContent=`${n} question${n===1?"":"s"} · ${pages.length} page${pages.length>1?"s":""} · A4`;
  renderImgSizes(); tpPlaceholders();
}
// Teacher's "Diagram sizes" list (rebuilt only when the set of diagrams changes, so sliding stays smooth)
let iszSig="";
// ================= Board paper (Maths X, CBSE sample paper format) =================
// settings.bp = {subj, slots:[{sec,a,b}], notes:[…], prev:{…}}: a and b are question ids, b = the OR choice ("" = none)
const bpOn=()=>!!(settings.bp&&settings.bp.slots&&settings.bp.slots.some(s=>picked.has(s.a)||(s.b&&picked.has(s.b))));
// The paper as it is now: unticked questions drop out, questions ticked later join their section
function bpRows(){
  const rows=[],seen=new Set();
  for(const s of settings.bp.slots){const l=[s.a,s.b].filter(id=>id&&picked.has(id));if(!l.length)continue;l.forEach(id=>seen.add(id));rows.push({sec:s.sec,a:picked.get(l[0]),b:l[1]?picked.get(l[1]):null})}
  for(const q of picked.values())if(!seen.has(q.id)){const m=secOf(q);rows.push({sec:(placeOf(q)||"").split("|")[0]||(m<=1?"A":m===2?"B":m===3?"C":m===4?"E":"D"),a:q,b:null})}
  const ar=x=>x.sec==="A"&&x.a.type==="AR"?1:0;
  rows.sort((x,y)=>x.sec<y.sec?-1:x.sec>y.sec?1:ar(x)-ar(y));   // stable: keeps the order inside a section
  rows.forEach((x,i)=>x.n=i+1);return rows;
}
const bpLabels=()=>bpRows().flatMap(x=>x.b?[{q:x.a,n:x.n+"(A)"},{q:x.b,n:x.n+"(B)"}]:[{q:x.a,n:x.n}]);
function bpBody(q){
  const br=h=>h.replace(/\n/g,"<br>"),im=q.img?`<div class="qimg"><img src="${q.img}" alt="" style="width:${(effW(q)*.5).toFixed(1)}%;aspect-ratio:${q.imgAR||1.5}"></div>`:"";
  const st=settings.srcOn&&srcPrint(q)?`<div class="srcl"><span>[${esc(srcPrint(q))}]</span></div>`:"";
  if(q.type==="AR")return `<div class="s"><b>Assertion (A):</b> ${br(mt(q.text))}</div>${im}<div class="s"><b>Reason (R):</b> ${br(mt(q.reason))}</div>`+st;
  if(q.type==="CS"){const ask=/answer\s+the\s+(following|questions)|based\s+on\s+the\s+(above|given)/i.test(q.case||"");
    return `${q.ctitle?`<div class="s"><b>${mt(q.ctitle)}</b></div>`:""}<div class="s">${br(mt(q.case))}</div>${im}${ask?"":`<div class="s bpask">Based on the above information, answer the following questions:</div>`}`+csHTML(q)+st}
  const t=document.createElement("div");t.innerHTML=br(qTextHTML(q.text,""));if(im)(t.children[0]||t).insertAdjacentHTML(t.children[0]?"afterend":"beforeend",im);
  return t.innerHTML+(isMCQ(q.type)?(hasOImg(q)?oGridHTML(q,q.opts||[]).join(""):optsHTML(q.opts||[])):"")+st;
}
function buildBoard(){bpDraw=true;const w=TAB_W;TAB_W=540;try{return drawBoard()}finally{bpDraw=false;TAB_W=w}}
function drawBoard(){
  const M=$("measure"),rows=bpRows(),img=q=>q.hasImg?{...q,img:imgCache[q.id]||null}:q,items=[],secs={};
  const add=(cls,html)=>{const d=document.createElement("div");d.className=cls;d.innerHTML=html;items.push(d);return d};
  for(const x of rows){const s=secs[x.sec]??={from:x.n,to:x.n,mcq:0,ar:0,or:0,n:0};s.to=x.n;s.n++;if(x.sec==="A")s[x.a.type==="AR"?"ar":"mcq"]++;
    if(x.sec==="E"?parseCase(x.a.text).items.some(it=>it.alt):x.b||hasOwnOr(x.a))s.or++}
  const total=rows.reduce((a,x)=>a+SEC_MARKS[x.sec],0),pl=(n,one,many)=>n===1?`1 ${one}`:`${n} ${many}`;
  add("bph",`${settings.academy?`<div class="bpac">${settings.logo?`<img src="${settings.logo}" alt="">`:""}<span>${esc(settings.academy)}</span></div>`:""}
    <div class="bpt">SUBJECT: ${esc(paperTitle(settings.bp.subj))}<br>QUESTION PAPER<br>CLASS – X (${session()})</div>
    <div class="bpmm"><span>Maximum Marks: ${esc((settings.tpMM||"").trim()||total)}</span><span>Time Allowed: ${esc((settings.tpTime||"").trim()||"3 hours")}</span></div>
    <div class="bpins"><b>General Instructions:</b><u>Read the following instructions very carefully and strictly follow them:</u><ol>${instructions(secs,rows.length).map(t=>`<li>${mt(t)}</li>`).join("")}</ol></div>`);
  let sec="",arShown=false;
  const row=(n,q,mk,cls)=>add("ws-q bpr"+(cls||""),`<span class="n">${n}.</span><div class="qc">${bpBody(img(q))}</div><span class="m">${mk}</span>`);
  for(const x of rows){const S=secs[x.sec],each=SEC_MARKS[x.sec];
    if(x.sec!==sec){sec=x.sec;
      const what={A:`${[S.mcq?pl(S.mcq,"multiple choice question","multiple choice questions"):"",S.ar?pl(S.ar,"question","questions")+" of assertion and reasoning type":""].filter(Boolean).join(" and ")} of 1 mark each`,
        B:pl(S.n,"Very Short Answer (VSA) type question","Very Short Answer (VSA) type questions")+" of 2 marks each",C:pl(S.n,"Short Answer (SA) type question","Short Answer (SA) type questions")+" of 3 marks each",
        D:pl(S.n,"Long Answer (LA) type question","Long Answer (LA) type questions")+" of 5 marks each",E:pl(S.n,"case-study-based question","case-study-based questions")+" of 4 marks each with sub parts"}[sec];
      add("bps glue",`<div class="bpsh"><b>SECTION – ${sec}</b><b class="t">(${S.n} x ${each} = ${S.n*each})</b></div><b>This section comprises of ${what}.</b>`);
      if(items.length===2)add("ws-q bpr bphd glue",`<span class="n">Q. No.</span><div class="qc">Questions</div><span class="m">Marks</span>`)}
    if(x.a.type==="AR"&&!arShown){arShown=true;const nums=S.ar===1?`Question number ${x.n} is an Assertion and Reason based question carrying 1 mark.`:`Questions number ${x.n} ${S.to-x.n===1?"and":"to"} ${S.to} are Assertion and Reason based questions carrying 1 mark each.`;
      add("ws-q bpr bpar glue",`<span class="n"></span><div class="qc"><div class="s c"><b>Assertion-Reason Based Questions</b></div><div class="s"><b>Directions: ${nums} Two statements are given, one labelled Assertion (A) and the other labelled Reason (R). Select the correct answer from the options (A), (B), (C) and (D) as given below:</b></div>${
        ["Both Assertion (A) and Reason (R) are true and Reason (R) is the correct explanation of Assertion (A).","Both Assertion (A) and Reason (R) are true but Reason (R) is not the correct explanation of Assertion (A).","Assertion (A) is true but Reason (R) is false.","Assertion (A) is false but Reason (R) is true."].map((t,i)=>`<div class="o"><span class="l">(${"ABCD"[i]})</span><span>${t}</span></div>`).join("")}</div><span class="m"></span>`)}
    const parts=x.a.type==="CS"&&[3,4].includes(parseCase(x.a.text).items.filter(it=>!it.plain).length);   // marks stand against the sub-parts
    row(x.b?x.n+"(A)":x.n,x.a,parts?"":each);
    if(x.b){add("ws-q bpr bpor glue",`<span class="n"></span><div class="qc">OR</div><span class="m"></span>`);row(x.n+"(B)",x.b,"")}
  }
  const pages=[];let col;
  const newPage=()=>{const p=pageShell(pages.length+1);p.classList.add("bp");p.querySelector(".ws-head").remove();const st=p.querySelector(".tp-strip,.tp-stu,.tp-ins");if(st)p.querySelectorAll(".tp-strip,.tp-stu,.tp-ins").forEach(e=>e.remove());
    p.querySelector(".ws-body").innerHTML=`<div class="ws-col"></div>`;p.style.setProperty("--qs",(curFont().size*1.1*qScale()).toFixed(2)+"px");M.appendChild(p);pages.push(p);col=p.querySelector(".ws-col")};
  const place=list=>{for(let el of list)for(let guard=0;guard<60;guard++){
      col.appendChild(el);if(!guard)fitWide(el);const box=col.getBoundingClientRect(),limit=box.bottom-1;
      if(el.getBoundingClientRect().bottom<=limit+.5)break;
      // long questions continue on the next page when a good part fits here; the rest move as a whole
      const h=el.getBoundingClientRect().height,room=limit-el.getBoundingClientRect().top,first=col.children.length===1;
      if(el.matches(".ws-q:not(.glue)")&&(first||(h>box.height*.3&&room>150))){const rest=splitQ(el,limit-10);   // 10px: the padding under the last line
        if(rest&&rest!=="fits"){rest.className=el.className;if(el.matches(".bpr")){const m=document.createElement("span");m.className="m";rest.appendChild(m)}newPage();el=rest;continue}}
      if(first)break;                                  // taller than a page; leave it
      const move=[el];col.removeChild(el);
      while(col.children.length>1&&col.lastElementChild.classList.contains("glue")){move.unshift(col.lastElementChild);col.removeChild(col.lastElementChild)}   // a heading or "OR" goes along
      newPage();move.slice(0,-1).forEach(x=>col.appendChild(x));
    }};
  M.innerHTML="";newPage();place(items);
  if(settings.key){const k=keyItems(bpLabels());if(k.length){newPage();place(k)}}
  pages.forEach((p,i)=>{p.querySelector(".pg").textContent=`Page ${i+1} of ${pages.length}`;const c=p.querySelector(".ws-col");[...c.children].filter(e=>e.matches(".bps,.bpr")).forEach((e,j,a)=>{if(!j)e.classList.add("bptop");if(j===a.length-1)e.classList.add("bpend")})});
  return pages;
}
// ---- Making one: ask for the question bank, then choose the questions
const BP_CLS=10;let bpBank={};
const bpSubjects=()=>subjectsFor(BP_CLS).filter(s=>/math/i.test(s.name)&&s.n);
function bpPanel(){const on=bpOn(),b=settings.bp;$("bpInfo").hidden=!on;$("bpMake").textContent=on?"Make another paper":"Make question paper";$("bpOff").hidden=!on;
  ["wGroup","wMarks","wTp"].forEach(id=>{$(id).closest("label").hidden=on});if(on)$("tpBox").hidden=true;else $("tpBox").hidden=!settings.tp;
  if(!on)return;const rows=bpRows(),tot=rows.reduce((a,x)=>a+SEC_MARKS[x.sec],0);
  $("bpInfo").innerHTML=`<b>${rows.length} questions · ${tot} marks</b> from ${esc(b.subj)}${(b.notes||[]).length?`<ul>${b.notes.map(n=>`<li>${esc(n)}</li>`).join("")}</ul>`:""}`}
$("bpMake").onclick=()=>{const list=bpSubjects();
  $("bpList").innerHTML=list.length?list.map(s=>`<button class="btn bpsrc" data-subj="${esc(s.name)}"><b>${esc(s.name)}</b><small>${s.n} chapter${s.n===1?"":"s"} with questions${s.hidden?" · hidden from teachers":""}</small></button>`).join(""):`<div class="empty">No Class X Maths questions yet.</div>`;
  $("bpMsg").textContent=picked.size?`This replaces the ${picked.size} question${picked.size===1?"":"s"} now on your worksheet. Save a draft first if you need them.`:"";$("bpModal").hidden=false};
$("bpX").onclick=()=>{$("bpModal").hidden=true};
$("bpList").addEventListener("click",async e=>{const b=e.target.closest("[data-subj]");if(!b||b.disabled)return;const subj=b.dataset.subj,btns=[...$("bpList").querySelectorAll("button")];
  btns.forEach(x=>x.disabled=true);$("bpMsg").textContent="Choosing questions…";
  try{await makeBoardPaper(subj);$("bpModal").hidden=true}
  catch(err){$("bpMsg").textContent=err&&err.bp?err.message:"Could not load the questions. Check your internet and try again."}
  finally{btns.forEach(x=>x.disabled=false)}});
async function makeBoardPaper(subj){
  const c=bpBank[subj];let qs=c&&!profile.admin&&Date.now()-c.t<600000?c.qs:null;   // the admin may have just added questions
  if(!qs){const chs=visibleChapters(BP_CLS,subj).filter(c=>!c.empty);
    qs=(await Promise.all(chs.map(async c=>{const l=await api.questions(BP_CLS,subj,c.n);if(profile.admin)return l;
      const hid=new Set(conList(BP_CLS,subj,c.n,true).filter(x=>x.h).map(x=>nameKey(x.n)));return l.filter(q=>!q.concept||!hid.has(nameKey(q.concept)))}))).flat();
    bpBank[subj]={t:Date.now(),qs}}
  const keys=new Map(),K=q=>{if(!keys.has(q))keys.set(q,dupKey(q));return keys.get(q)};
  const r=choosePaper(qs,{isDup:(a,b)=>a.type===b.type&&dupScore(K(a),K(b))>.9,caseItems:q=>parseCase(q.text).items.length,avoid:new Set(settings.bp?settings.bp.slots.flatMap(s=>[s.a,s.b]):[])});
  if(!r.picked.length)throw Object.assign(new Error(`${subj} has no questions that fit this paper yet.`),{bp:true});
  const notes=[],name={A:"one-mark",B:"two-mark",C:"three-mark",D:"five-mark",E:"case study"};
  for(const [s,n] of Object.entries(r.missing))notes.push(`Section ${s} is short by ${n} ${name[s]} question${n>1?"s":""}. Add more to ${subj}.`);
  for(const [s,n] of Object.entries(r.noOr))notes.push(`Section ${s}: no OR choice found for ${n} question${n>1?"s":""}.`);
  if(r.swapped.length)notes.push(`Taken from another chapter: ${r.swapped.map(x=>`Q${x.n} (${x.got||"no chapter"}, not ${x.want})`).join(", ")}.`);
  const prev=settings.bp&&settings.bp.prev||Object.fromEntries(["cls","topic","font","key","group","tp","tpTime","tpMM"].map(k=>[k,settings[k]]));
  picked=new Map(r.picked.map(q=>{const {img,...rest}=q;return [q.id,rest]}));savePicked();
  currentDraft=null;store.set("ws_draft_"+user.uid,null);$("draftNote").hidden=true;
  Object.assign(settings,{bp:{subj,slots:r.slots,notes,prev},cls:`Class X _ ${subj}`,topic:`${subj} Question Paper`,font:"arimo",key:false,group:false,tp:false,tpTime:"",tpMM:"",imgSizes:{}});
  fillSettingsUI();saveSet();updateCounts(true);await renderPreview();
  toast(notes.length?"Paper ready. Check the notes above it.":"Question paper ready");
}
// back to the normal two-column worksheet: the questions stay, the earlier settings come back
function bpEnd(){if(!settings.bp)return;Object.assign(settings,settings.bp.prev||{},{bp:null});fillSettingsUI();saveSet()}
$("bpOff").onclick=()=>{bpEnd();renderPreview()};

function wsOrder(){if(bpOn())return bpLabels().map(x=>x.q);const qs=[...picked.values()];return settings.group?wsSort(qs):qs}
function renderImgSizes(){
  const list=(bpOn()?bpLabels():wsOrder().map((q,i)=>({q,n:i+1}))).filter(x=>x.q.hasImg&&imgCache[x.q.id]);
  $("imgSizesPanel").hidden=!list.length;
  const sig=list.map(x=>x.q.id+":"+x.n).join(",");if(sig===iszSig)return;iszSig=sig;
  $("imgSizes").innerHTML=list.map(({q,n})=>{const v=effW(q),own=(settings.imgSizes||{})[q.id];
    return `<div class="isz-item" data-id="${esc(q.id)}"><span class="qn">Q${n}</span><img src="${imgCache[q.id]}" alt=""><div class="ctl">
      <div class="isz-row"><b class="v">${v}%</b><button class="link rs" type="button" ${own?"":"hidden"}>Reset to ${q.imgW||70}%</button></div>
      <input type="range" min="10" max="100" step="1" value="${v}" aria-label="Size of the diagram in Q${n}"></div></div>`}).join("");
}
$("imgSizes").addEventListener("input",e=>{const it=e.target.closest(".isz-item");if(!it||e.target.type!=="range")return;
  const v=+e.target.value;settings.imgSizes={...(settings.imgSizes||{}),[it.dataset.id]:v};it.querySelector(".v").textContent=v+"%";it.querySelector(".rs").hidden=false;saveSet();schedule()});
$("imgSizes").addEventListener("click",e=>{const b=e.target.closest(".rs");if(!b)return;const it=b.closest(".isz-item"),id=it.dataset.id;
  const s={...(settings.imgSizes||{})};delete s[id];settings.imgSizes=s;const q=picked.get(id);const v=(q&&q.imgW)||70;
  it.querySelector("input").value=v;it.querySelector(".v").textContent=v+"%";b.hidden=true;saveSet();schedule()});
addEventListener("resize",()=>{if(!$("v-ws").hidden)schedule()});


$("wsHintGo").onclick = () => show("set");

// ================= Admin: teachers & subscriptions =================
let usersCache = [];
async function loadUsers() {
  $("uList").innerHTML = `<div class="loadingrow">Loading teachers…</div>`;
  try { usersCache = await api.users(); renderUsers(); }
  catch (e) { $("uList").innerHTML = `<div class="empty">Could not load teachers. Check that the security rules are published (README step 5).</div>`; }
}
function renderUsers() {
  const w = $("uSearch").value.trim().toLowerCase(), now = Date.now();
  const list = usersCache.filter(u => !w || ((u.name || "") + " " + (u.email || "")).toLowerCase().includes(w))
    .sort((a, b) => (a.blocked ? 1 : 0) - (b.blocked ? 1 : 0));                   // blocked teachers at the bottom
  $("uList").innerHTML = list.length ? list.map(u => {
    const on = u.planUntil && u.planUntil > now;
    const status = u.admin ? `<span class="pill adm">Admin</span>` : u.blocked ? `<span class="pill blk">Blocked</span>` : on ? `<span class="pill on">Active till ${fmtDate(u.planUntil)}</span>`
      : u.planUntil ? `<span class="pill off">Expired ${fmtDate(u.planUntil)}</span>` : `<span class="pill off">Waiting for activation</span>`;
    const refBy = u.referredBy ? usersCache.find(x => x.uid === u.referredBy) : null;
    const refTxt = refBy ? ` · Referred by ${esc(refBy.name || refBy.email)}${u.referralRewarded ? " (rewarded)" : ""}` : "";
    return `<div class="urow${u.blocked ? " blocked" : ""}"><div class="uinfo"><b>${esc(u.name || "No name")}</b> · ${esc(u.email)}<br><span class="note">${status}${u.createdAt ? " · Joined " + fmtDate(u.createdAt) : ""}${refTxt}</span></div>
      ${u.admin ? "" : `<div class="uacts">${u.blocked ? `<button class="btn" data-uid="${esc(u.uid)}" data-act="unblock">Unblock</button>` : `<button class="btn" data-uid="${esc(u.uid)}" data-act="m1">+1 month</button><button class="btn" data-uid="${esc(u.uid)}" data-act="y1">+1 year</button>${on ? `<button class="btn" data-uid="${esc(u.uid)}" data-act="stop">Stop</button>` : ""}<button class="btn warnbtn" data-uid="${esc(u.uid)}" data-act="block">Block</button>`}<button class="btn dangerbtn" data-uid="${esc(u.uid)}" data-act="del">Delete</button></div>`}</div>`;
  }).join("") : `<div class="empty">No teachers found.</div>`;
}
$("uSearch").addEventListener("input", renderUsers);
$("usersReload").onclick = loadUsers;
$("uList").addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const u = usersCache.find(x => x.uid === b.dataset.uid); if (!u || u.admin) return;
  const act = b.dataset.act, who = esc(u.name ? `${u.name} (${u.email})` : u.email);
  if (act === "block" || act === "unblock" || act === "del") {
    const txt = act === "block" ? `<p style="margin:0">Block <b>${who}</b>?</p><p class="note" style="margin:6px 0 0">They will not be able to use the app until you unblock them. Their subscription and saved worksheets stay.</p>`
      : act === "unblock" ? `<p style="margin:0">Unblock <b>${who}</b>?</p><p class="note" style="margin:6px 0 0">They can use the app again${u.planUntil && u.planUntil > Date.now() ? ` (active till ${fmtDate(u.planUntil)})` : ` once their subscription is active`}.</p>`
      : `<p style="margin:0">Delete <b>${who}</b>?</p><p class="note" style="margin:6px 0 0">Their record and subscription are removed. Their saved worksheets stay. If they sign in again they come back as a new teacher without a subscription. (To remove their login completely: Firebase console → Authentication.)</p>`;
    const v = await ask({ title: act === "block" ? "Block teacher?" : act === "unblock" ? "Unblock teacher?" : "Delete teacher?", html: txt,
      buttons: [{ label: "Cancel", value: null }, { label: act === "block" ? "Block" : act === "unblock" ? "Unblock" : "Delete", value: "ok", cls: act === "unblock" ? "primary" : "dangerbtn" }] });
    if (v !== "ok") return;
    b.disabled = true;
    try {
      if (act === "del") { await api.deleteUser(u.uid); usersCache = usersCache.filter(x => x !== u); toast(`${u.name || u.email} deleted`); }
      else { await api.setBlocked(u.uid, act === "block"); u.blocked = act === "block"; toast(`${u.name || u.email} ${u.blocked ? "blocked" : "unblocked"}`); }
      renderUsers();
    } catch (err) { b.disabled = false; toast("Could not update. Publish the new Firebase rules, then try again.", 5000); }
    return;
  }
  const from = Math.max(Date.now(), u.planUntil || 0);
  const until = b.dataset.act === "m1" ? from + 30 * DAY : b.dataset.act === "y1" ? from + 365 * DAY : null;
  b.disabled = true;
  try {
    await api.setPlan(u.uid, until); u.planUntil = until;
    let extra = "";
    if (until && u.referredBy && !u.referralRewarded && usersCache.some(x => x.uid === u.referredBy)) {
      try { await api.rewardReferral(u.uid, u.referredBy, 30 * DAY); u.referralRewarded = true; const r = usersCache.find(x => x.uid === u.referredBy); if (r) { r.planUntil = Math.max(Date.now(), r.planUntil || 0) + 30 * DAY; extra = ` · ${r.name || r.email} got +1 month for the referral`; } }
      catch (e) { extra = " · referral reward could not be added"; }
    }
    renderUsers(); toast((until ? `${u.name || u.email} active till ${fmtDate(until)}` : "Subscription stopped") + extra, 5000);
  }
  catch (err) { b.disabled = false; toast("Could not update. Try again."); }
});

// ================= Admin: delete questions =================
let delTarget = null;   // null = all, or {cls, subject, chapter}
function openDelete(target) {
  delTarget = target;
  $("delText").textContent = target
    ? `Delete all ${current.length} questions in Class ${roman(target.cls)} · ${target.subject} · ${target.chapter}?`
    : "Delete EVERY question in the bank, in all classes and subjects?";
  $("delType").value = ""; $("delGo").disabled = true; $("delMsg").textContent = "";
  $("delBox").hidden = false; $("delType").focus();
}
$("delChapterBtn").onclick = () => {
  if (!nav.chapter) { $("delMsg").textContent = "First open the chapter from Home (subject, then chapter), then come back here."; return; }
  if (!current.length) { $("delMsg").textContent = "That chapter's questions are not loaded. Open the chapter again, then come back here."; return; }
  openDelete({ cls: nav.cls, subject: nav.subject, chapter: nav.chapter });
};
$("delAllBtn").onclick = () => openDelete(null);
$("delCancel").onclick = () => { $("delBox").hidden = true; delTarget = null; };
$("delType").addEventListener("input", () => { $("delGo").disabled = $("delType").value.trim().toUpperCase() !== "DELETE"; });
$("delGo").onclick = async () => {
  const t = delTarget, b = $("delGo"); b.disabled = true; $("delCancel").disabled = true;
  $("delMsg").textContent = "Deleting…";
  try {
    const n = await api.deleteQuestions(t, done => { $("delMsg").textContent = `Deleting… ${done} done`; });
    for (const [id, q] of [...picked]) if (!t || (q.cls === t.cls && q.subject === t.subject && q.chapter === t.chapter)) picked.delete(id);
    savePicked(); updateCounts(true);
    chapterMap = await api.chapters(); mergeChapterMap(syllabus, chapterMap); if (t) { nav.chapter = ""; current = []; } else { nav.subject = ""; nav.chapter = ""; current = []; } renderHome();
    $("delBox").hidden = true;
    $("delMsg").textContent = `${n} question${n === 1 ? "" : "s"} deleted.`; toast(`${n} questions deleted`);
  } catch (e) { $("delMsg").textContent = "Could not delete. Check your internet and try again."; b.disabled = false; }
  finally { $("delCancel").disabled = false; }
};

// ================= Small dialog (instead of the browser's confirm/prompt) =================
// ask({title, html, buttons:[{label, value, cls, word}]}) -> value of the tapped button, or null.
// A button with `word` stays disabled until that word is typed in the box.
let dlgDone = null;
function ask({ title, html = "", buttons, onOpen }) {
  if (dlgDone) dlgDone(null);
  $("dlgTitle").textContent = title; $("dlgMsg").textContent = "";
  const word = (buttons.find(b => b.word) || {}).word;
  $("dlgBody").innerHTML = html + (word ? `<label class="f">Type ${esc(word)} to confirm<input type="text" id="dlgWord" autocomplete="off" autocapitalize="characters"></label>` : "");
  $("dlgBtns").innerHTML = buttons.map((b, i) => `<button class="btn ${b.cls || ""}" data-i="${i}" ${b.word ? "disabled" : ""}>${esc(b.label)}</button>`).join("");
  $("dlgModal").hidden = false;
  if (word) $("dlgWord").addEventListener("input", () => { const ok = $("dlgWord").value.trim().toUpperCase() === word; $("dlgBtns").querySelectorAll("button").forEach((x, i) => { if (buttons[i].word) x.disabled = !ok; }); });
  if (onOpen) onOpen();
  const first = $("dlgBody").querySelector("input,select"); if (first) setTimeout(() => first.focus(), 50);
  return new Promise(res => {
    dlgDone = v => { dlgDone = null; $("dlgModal").hidden = true; res(v); };
    $("dlgBtns").onclick = e => { const b = e.target.closest("[data-i]"); if (!b) return; const btn = buttons[+b.dataset.i]; if (btn.check) { const m = btn.check(); if (m) { $("dlgMsg").textContent = m; return; } } dlgDone(btn.value); };
  });
}
$("dlgX").onclick = () => dlgDone && dlgDone(null);
$("dlgModal").addEventListener("click", e => { if (e.target.id === "dlgModal" && dlgDone) dlgDone(null); });
new MutationObserver(() => { if ($("dlgModal").hidden && dlgDone) dlgDone(null); }).observe($("dlgModal"), { attributes: true, attributeFilter: ["hidden"] });

// ================= Admin: Syllabus (subjects → chapters → concepts) =================
const sylAt = { cls: 10, subject: "", chapter: "" };     // where the admin is in the tree
const ICON = {
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  ren: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', move: '<path d="M4 12h14M13 6l6 6-6 6"/>',
  hide: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  show: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/>',
  del: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'
};
const ib = (act, i, label, extra = "") => `<button class="sib ${extra}" data-act="${act}" data-i="${i}" aria-label="${esc(label)}" title="${esc(label)}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[act]}</svg></button>`;
const sylLevel = () => (sylAt.chapter ? 2 : sylAt.subject ? 1 : 0);
function sylItems() {
  const { cls, subject, chapter } = sylAt;
  if (!subject) return (syllabus.s[cls] ??= []);
  const list = (syllabus.c[cls + "|" + subject] ??= []);
  if (!chapter) return list;
  const ch = findItem(list, chapter); return ch ? (ch.k ??= []) : [];
}
const LEVEL_WORD = ["subject", "chapter", "concept"];
function renderSyl() {
  const L = sylLevel(), { cls, subject, chapter } = sylAt, items = sylItems();
  $("sylTitle").textContent = L === 0 ? "Syllabus" : L === 1 ? subject : chapter;
  $("sylSub").textContent = L === 0 ? "Subjects, chapters and concepts" : L === 1 ? `Class ${roman(cls)} · chapters` : `Class ${roman(cls)} · ${subject} · concepts`;
  $("sylClass").hidden = L !== 0;
  $("sylClass").innerHTML = CLASSES.map(c => `<button role="tab" class="seg${c === cls ? " on" : ""}" aria-selected="${c === cls}" data-cls="${c}">Class ${roman(c)}</button>`).join("");
  const has = new Set(chapterMap[cls + "|" + subject] || []);
  $("sylList").innerHTML = items.length ? items.map((x, i) => {
    let meta = "";
    if (L === 0) { const chs = syllabus.c[cls + "|" + x.n] || [], q = (chapterMap[cls + "|" + x.n] || []).length; meta = `${chs.length} chapter${chs.length === 1 ? "" : "s"}${q ? ` · ${q} with questions` : ""}`; }
    if (L === 1) { const k = (x.k || []).length; meta = `${k ? k + " concept" + (k === 1 ? "" : "s") + " · " : ""}${has.has(x.n) ? "has questions" : "no questions yet"}`; }
    const open = L < 2;
    return `<div class="srow${x.h ? " hid" : ""}">
      <${open ? "button" : "div"} class="snm" ${open ? `data-open="${i}"` : ""}><span class="sn">${i + 1}</span><span class="st"><b>${esc(x.n)}</b>${meta || x.h ? `<small>${x.h ? `<em>Hidden from teachers</em>${meta ? " · " : ""}` : ""}${esc(meta)}</small>` : ""}</span>${open ? `<svg class="ic chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>` : ""}</${open ? "button" : "div"}>
      <div class="sacts">${ib("up", i, "Move up", i ? "" : "dim")}${ib("down", i, "Move down", i < items.length - 1 ? "" : "dim")}${ib("ren", i, "Rename")}${L === 1 ? ib("move", i, "Move or merge") : ""}${ib(x.h ? "show" : "hide", i, x.h ? "Show to teachers" : "Hide from teachers")}${ib("del", i, "Delete", "red")}</div>
    </div>`;
  }).join("") : `<div class="empty">No ${LEVEL_WORD[L]}s yet. Add one below.</div>`;
  $("sylAdd").innerHTML = L === 0
    ? `<h2>Add a subject</h2><label class="f">Subject name<input type="text" id="sylNew" placeholder="e.g. Science, English"></label>
       <div class="f">Add it to<div class="clsticks">${CLASSES.map(c => `<label class="check"><input type="checkbox" class="sylCls" value="${c}" ${c === cls ? "checked" : ""}> Class ${roman(c)}</label>`).join("")}</div></div>
       <div class="bar" style="margin:0"><span class="grow note" id="sylMsg"></span><button class="btn primary" id="sylAddGo">Add subject</button></div>`
    : `<h2>Add ${LEVEL_WORD[L]}s</h2><label class="f">${L === 1 ? "Chapter" : "Concept"} names, one per line<textarea id="sylNew" placeholder="${L === 1 ? "e.g. Electricity" : "e.g. Ohm's Law\nResistors in Series"}" style="min-height:80px"></textarea></label>
       <div class="bar" style="margin:0"><span class="grow note" id="sylMsg"></span><button class="btn primary" id="sylAddGo">Add</button></div>`;
  $("sylAddGo").onclick = sylAdd;
}
$("sylClass").addEventListener("click", e => { const b = e.target.closest("[data-cls]"); if (!b) return; sylAt.cls = +b.dataset.cls; renderSyl(); });
$("sylBack").onclick = () => { if (sylAt.chapter) sylAt.chapter = ""; else if (sylAt.subject) sylAt.subject = ""; else { history.back(); return; } renderSyl(); scrollTo(0, 0); };
$("sylList").addEventListener("click", e => {
  const o = e.target.closest("[data-open]");
  if (o) { const x = sylItems()[+o.dataset.open]; if (sylLevel() === 0) sylAt.subject = x.n; else sylAt.chapter = x.n; renderSyl(); scrollTo(0, 0); return; }
  const b = e.target.closest("[data-act]"); if (!b || b.classList.contains("dim")) return;
  sylAction(b.dataset.act, +b.dataset.i);
});
async function sylSave(msg) {
  try { await saveSyllabus(); if (msg) toast(msg); }
  catch (e) { toast("Could not save the syllabus. Check your internet."); }
  renderSyl(); renderHome();
}
async function sylAdd() {
  const L = sylLevel(), raw = $("sylNew").value, msg = $("sylMsg");
  const names = [...new Set(raw.split("\n").map(x => x.trim().replace(/\s+/g, " ")).filter(Boolean))];
  if (!names.length) { msg.textContent = "Type a name first."; return; }
  if (names.some(n => n.length > 120 || /[|]/.test(n))) { msg.textContent = "Names must be short and cannot contain the | sign."; return; }
  if (L === 0) {
    const classes = [...document.querySelectorAll(".sylCls:checked")].map(x => +x.value);
    if (!classes.length) { msg.textContent = "Tick at least one class."; return; }
    const added = [], skipped = [];
    for (const c of classes) { const list = (syllabus.s[c] ??= []); if (findItem(list, names[0])) skipped.push(roman(c)); else { list.push({ n: names[0] }); syllabus.c[c + "|" + names[0]] ??= []; added.push(roman(c)); } }
    if (!added.length) { msg.textContent = `${names[0]} is already in Class ${skipped.join(", ")}.`; return; }
    await sylSave(`${names[0]} added to Class ${added.join(", ")}${skipped.length ? ` (already in ${skipped.join(", ")})` : ""}`);
    return;
  }
  const list = sylItems(); let n = 0;
  for (const nm of names) if (!findItem(list, nm)) { list.push(L === 1 ? { n: nm, k: [] } : { n: nm }); n++; }
  if (!n) { msg.textContent = "Already in the list."; return; }
  await sylSave(`${n} ${LEVEL_WORD[L]}${n === 1 ? "" : "s"} added`);
}
// Filter for the questions under item x at the current level
function sylFilter(x) {
  const { cls, subject, chapter } = sylAt, L = sylLevel();
  return L === 0 ? { cls, subject: x.n } : L === 1 ? { cls, subject, chapter: x.n } : { cls, subject, chapter, concept: x.n };
}
// Keep ticked questions (on this phone) in step with renames / moves / deletes
function patchPicked(f, patch) {
  let ch = false;
  for (const [id, q] of picked) if (Object.entries(f).every(([k, v]) => q[k] === v)) {
    if (patch === null) picked.delete(id); else { for (const [k, v] of Object.entries(patch)) { if (v == null) delete q[k]; else q[k] = v; } }
    ch = true;
  }
  if (ch) { savePicked(); updateCounts(false); }
}
async function refreshChapters() { chapterMap = await api.chapters(); mergeChapterMap(syllabus, chapterMap); nav.subject = ""; nav.chapter = ""; current = []; }
async function busy(label, fn) {
  toast(label, 60000);
  try { await fn(); return true; }
  catch (e) { toast("Could not finish. Check your internet and try again."); return false; }
}
async function sylAction(act, i) {
  const L = sylLevel(), items = sylItems(), x = items[i], W = LEVEL_WORD[L], { cls, subject } = sylAt;
  if (!x) return;
  if (act === "up" || act === "down") { const j = act === "up" ? i - 1 : i + 1; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; await sylSave(); return; }
  if (act === "hide" || act === "show") { x.h = act === "hide" ? true : undefined; delete x.old; await sylSave(act === "hide" ? `${x.n} is hidden from teachers` : `${x.n} is visible to teachers`); return; }
  if (act === "ren") {
    const v = await ask({ title: `Rename ${W}`, html: `<label class="f">New name<input type="text" id="dlgName" value="${esc(x.n)}"></label>${L < 2 ? `<p class="note">Questions in this ${W} move to the new name automatically.</p>` : ""}`,
      buttons: [{ label: "Cancel", value: null }, { label: "Rename", value: "ok", cls: "primary", check: () => { const n = $("dlgName").value.trim(); if (!n) return "Type a name."; if (/[|]/.test(n)) return "The | sign is not allowed."; if (items.some(y => y !== x && sameName(y.n, n))) return "That name is already in the list."; return ""; } }] });
    if (v !== "ok") return;
    const nn = $("dlgName").value.trim().replace(/\s+/g, " "); if (nn === x.n) return;
    const f = sylFilter(x), field = ["subject", "chapter", "concept"][L];
    const ok = await busy("Renaming…", async () => {
      const n = await api.updateQuestions(f, { [field]: nn }, d => toast(`Renaming… ${d} questions updated`, 60000));
      if (L === 0) { syllabus.c[cls + "|" + nn] = syllabus.c[cls + "|" + x.n] || []; delete syllabus.c[cls + "|" + x.n]; }
      if (L < 2 && n) { const m = await api.chapters(); const k = cls + "|" + (L === 0 ? x.n : subject);
        if (L === 0) { if (m[k]) { m[cls + "|" + nn] = m[k]; delete m[k]; } }
        else m[k] = [...new Set((m[k] || []).map(c => c === x.n ? nn : c))];
        await api.setChapterMap(m); }
      patchPicked(f, { [field]: nn });
      x.n = nn; delete x.old; await saveSyllabus(); await refreshChapters();
      toast(`Renamed to ${nn}${n ? ` · ${n} question${n === 1 ? "" : "s"} updated` : ""}`);
    });
    renderSyl(); renderHome(); return;
  }
  if (act === "move") {
    const subs = subjList(cls, true).map(s => s.n);
    const chOpts = to => (syllabus.c[cls + "|" + to] || []).filter(c => !(to === subject && c === x)).map(c => c.n);
    const v = await ask({ title: "Move or merge chapter", html: `<p style="margin:0">Move <b>${esc(x.n)}</b> with its concepts and questions to:</p>
      <label class="f">Subject (Class ${roman(cls)})<select id="dlgSub">${subs.map(s => `<option ${s === subject ? "" : ""}>${esc(s)}</option>`).join("")}</select></label>
      <label class="f">Chapter<select id="dlgCh"></select></label>
      <label class="f" id="dlgConL">Put these questions under concept (optional)<input type="text" id="dlgCon" placeholder="e.g. Human Heart"></label>`,
      buttons: [{ label: "Cancel", value: null }, { label: "Move", value: "ok", cls: "primary", check: () => $("dlgSub").value === subject && !$("dlgCh").value ? "Choose another subject, or a chapter to merge into." : "" }] , onOpen: () => {
        const fill = () => { const to = $("dlgSub").value; $("dlgCh").innerHTML = `<option value="">Keep as its own chapter</option>` + chOpts(to).map(c => `<option value="${esc(c)}">Merge into: ${esc(c)}</option>`).join(""); $("dlgConL").hidden = true; };
        $("dlgSub").onchange = fill; $("dlgCh").onchange = () => { $("dlgConL").hidden = !$("dlgCh").value; };
        const other = subs.find(s => s !== subject); if (other) $("dlgSub").value = other; fill();
      } });
    if (v !== "ok") return;
    const to = $("dlgSub").value, into = $("dlgCh").value, con = into ? $("dlgCon").value.trim().replace(/\s+/g, " ") : "", f = sylFilter(x);
    const target = into || x.n;
    await busy("Moving…", async () => {
      const patch = { subject: to, chapter: target }; if (con) patch.concept = con;
      const n = await api.updateQuestions(f, patch, d => toast(`Moving… ${d} questions`, 60000));
      items.splice(items.indexOf(x), 1);
      const dest = (syllabus.c[cls + "|" + to] ??= []), there = findItem(dest, target);
      if (there) { there.k ??= []; for (const k of [...(x.k || []), ...(con ? [{ n: con }] : [])]) if (!findItem(there.k, k.n)) there.k.push(k); }
      else dest.push({ ...x, k: [...(x.k || []), ...(con && !findItem(x.k, con) ? [{ n: con }] : [])] });
      if (n) { const m = await api.chapters(), ka = cls + "|" + subject, kb = cls + "|" + to; m[ka] = (m[ka] || []).filter(c => c !== x.n); if (!m[ka].length) delete m[ka]; m[kb] = [...new Set([...(m[kb] || []), target])]; await api.setChapterMap(m); }
      patchPicked(f, patch);
      await saveSyllabus(); await refreshChapters();
      toast(`${x.n} ${into ? `merged into ${into}` : "moved"}${to !== subject ? ` (${to})` : ""}${n ? ` · ${n} question${n === 1 ? "" : "s"}` : ""}`);
    });
    renderSyl(); renderHome(); return;
  }
  if (act === "del") {
    const f = sylFilter(x); let n = 0;
    toast("Checking questions…");
    try { n = await api.countQuestions(f); } catch (e) { toast("Could not check. Check your internet."); return; }
    $("toast").hidden = true;
    const where = L === 0 ? `Class ${roman(cls)}` : L === 1 ? `${subject} (Class ${roman(cls)})` : `${sylAt.chapter}`;
    const kids = L === 0 ? (syllabus.c[cls + "|" + x.n] || []).length : L === 1 ? (x.k || []).length : 0;
    const kidTxt = kids ? ` Its ${kids} ${L === 0 ? "chapter" : "concept"}${kids === 1 ? "" : "s"} will be removed from the syllabus too.` : "";
    let choice;
    if (!n) choice = await ask({ title: `Delete ${W}?`, html: `<p style="margin:0">Delete <b>${esc(x.n)}</b> from ${esc(where)}? It has no questions.${kidTxt}</p>`,
      buttons: [{ label: "Cancel", value: null }, { label: "Delete", value: "del", cls: "dangerbtn" }] });
    else if (L === 2) choice = await ask({ title: "Delete concept?", html: `<p style="margin:0"><b>${n} question${n === 1 ? "" : "s"}</b> use the concept <b>${esc(x.n)}</b>. The questions will stay in the chapter, just without a concept.</p>`,
      buttons: [{ label: "Cancel", value: null }, { label: "Remove concept", value: "unset", cls: "dangerbtn" }] });
    else choice = await ask({ title: `Delete ${W}?`, html: `<p style="margin:0"><b>${esc(x.n)}</b> in ${esc(where)} has <b>${n} question${n === 1 ? "" : "s"}</b>.</p>
        <p class="note" style="margin:8px 0 0"><b>Hide</b> keeps the questions safe; teachers just won't see this ${W}. You can show it again any time.<br><b>Delete everything</b> removes the ${W}${kids ? `, its ${kids} ${L === 0 ? "chapters" : "concepts"}` : ""} and all ${n} questions for ever.</p>`,
      buttons: [{ label: "Cancel", value: null }, ...(x.h ? [] : [{ label: "Hide instead", value: "hide", cls: "primary" }]), { label: `Delete everything (${n})`, value: "all", cls: "dangerbtn", word: "DELETE" }] });
    if (!choice) return;
    if (choice === "hide") { x.h = true; delete x.old; await sylSave(`${x.n} is hidden from teachers`); return; }
    await busy("Deleting…", async () => {
      if (choice === "unset") { await api.updateQuestions(f, { concept: null }, d => toast(`Updating… ${d} questions`, 60000)); patchPicked(f, { concept: null }); }
      if (choice === "all") { await api.deleteQuestions(f, d => toast(`Deleting… ${d} questions`, 60000)); patchPicked(f, null); }
      items.splice(i, 1);
      if (L === 0) delete syllabus.c[cls + "|" + x.n];
      await saveSyllabus(); await refreshChapters();
      toast(`${x.n} deleted${choice === "all" ? ` with ${n} question${n === 1 ? "" : "s"}` : ""}`);
    });
    renderSyl(); renderHome();
  }
}

// ================= Equation editor =================
// Buttons put LaTeX with □ boxes into the code box; the preview shows the real equation.
// "Insert" puts $…$ into the box the teacher last tapped in the question form.
const EQ_TABS = [
  ["Basic", [["\\frac{a}{b}", "\\frac{□}{□}", "fraction"], ["x^{2}", "□^{2}", "square"], ["x^{3}", "□^{3}", "cube"], ["x^{n}", "□^{□}", "any power"], ["x_{n}", "□_{□}", "subscript"],
    ["\\sqrt{x}", "\\sqrt{□}"], ["\\sqrt[3]{x}", "\\sqrt[3]{□}"], ["\\sqrt[n]{x}", "\\sqrt[□]{□}"], ["(\;)", "\\left(□\\right)"], ["[\;]", "\\left[□\\right]"], ["|x|", "\\left|□\\right|", "modulus"],
    ["a{\\times}10^{n}", "□\\times 10^{□}", "× 10ⁿ"], ["\\theta^{\\circ}", "□^{\\circ}", "degree"], ["\\text{ab}", "\\text{□}", "words, units"]]],
  ["Calculus", [["\\int", "\\int □\\,d□", "integral"], ["\\int_{a}^{b}", "\\int_{□}^{□} □\\,d□", "with limits"], ["\\oint", "\\oint □\\,d□", "closed"], ["\\iint", "\\iint □\\,d□"],
    ["\\frac{dy}{dx}", "\\frac{d□}{d□}"], ["\\frac{d^{2}y}{dx^{2}}", "\\frac{d^{2}□}{d□^{2}}"], ["\\frac{\\partial y}{\\partial x}", "\\frac{\\partial □}{\\partial □}"], ["\\dot{x}", "\\dot{□}"], ["\\ddot{x}", "\\ddot{□}"],
    ["\\lim_{x\\to 0}", "\\lim_{□\\to □} □", "limit"], ["\\sum", "\\sum □", "sum"], ["\\sum_{i=1}^{n}", "\\sum_{□=□}^{□} □", "with limits"], ["\\Delta x", "\\Delta □"], ["\\infty", "\\infty "]]],
  ["Vectors", [["\\vec{A}", "\\vec{□}", "vector"], ["\\hat{\\imath}", "\\hat{\\imath}"], ["\\hat{\\jmath}", "\\hat{\\jmath}"], ["\\hat{k}", "\\hat{k}"], ["\\hat{A}", "\\hat{□}", "unit vector"],
    ["\\vec{A}\\cdot\\vec{B}", "\\vec{□}\\cdot\\vec{□}", "dot product"], ["\\vec{A}\\times\\vec{B}", "\\vec{□}\\times\\vec{□}", "cross product"], ["|\\vec{A}|", "\\left|\\vec{□}\\right|", "magnitude"], ["\\bar{x}", "\\bar{□}", "average"], ["\\nabla", "\\nabla "]]],
  ["Log & trig", [["\\log x", "\\log □"], ["\\ln x", "\\ln □"], ["\\log_{a}x", "\\log_{□} □"], ["e^{x}", "e^{□}", "exponential"], ["e^{-x}", "e^{-□}"],
    ["\\sin", "\\sin □"], ["\\cos", "\\cos □"], ["\\tan", "\\tan □"], ["\\cot", "\\cot □"], ["\\sec", "\\sec □"], ["\\csc", "\\csc □", "cosec"],
    ["\\sin^{-1}", "\\sin^{-1} □"], ["\\cos^{-1}", "\\cos^{-1} □"], ["\\tan^{-1}", "\\tan^{-1} □"], ["\\sin^{2}", "\\sin^{2} □"]]],
  ["Matrix", [["\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}", "\\begin{vmatrix} □ & □ \\\\ □ & □ \\end{vmatrix}", "det 2×2"],
    ["\\begin{vmatrix}a&b&c\\\\d&e&f\\\\g&h&i\\end{vmatrix}", "\\begin{vmatrix} □ & □ & □ \\\\ □ & □ & □ \\\\ □ & □ & □ \\end{vmatrix}", "det 3×3"],
    ["\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}", "\\begin{bmatrix} □ & □ \\\\ □ & □ \\end{bmatrix}", "matrix 2×2"],
    ["\\begin{bmatrix}a&b&c\\\\d&e&f\\\\g&h&i\\end{bmatrix}", "\\begin{bmatrix} □ & □ & □ \\\\ □ & □ & □ \\\\ □ & □ & □ \\end{bmatrix}", "matrix 3×3"],
    ["\\begin{cases}a\\\\b\\end{cases}", "\\begin{cases} □ & □ \\\\ □ & □ \\end{cases}", "cases"]]],
  ["Greek", [["\\hat{\\imath}", "\\hat{\\imath} ", "i cap"], ["\\hat{\\jmath}", "\\hat{\\jmath} ", "j cap"], ["\\hat{k}", "\\hat{k} ", "k cap"]].concat("alpha beta gamma delta epsilon eta theta lambda mu nu pi rho sigma tau phi chi psi omega kappa xi zeta Delta Omega Phi Sigma Theta Lambda Gamma Psi".split(" ").map(g => ["\\" + g, "\\" + g + " "]))],
  ["Symbols", "times cdot pm mp approx propto neq leq geq equiv sim rightarrow Rightarrow rightleftharpoons therefore because angle perp parallel hbar infty".split(" ").map(g => ["\\" + g, "\\" + g + " "]).concat([["\\%", "\\%"], ["'", "'"]])]
];
let eqTab = 0, eqField = null, eqRange = null;
const EQ_FIELDS = ["aText", "aReason", "aCase", "aO0", "aO1", "aO2", "aO3", "aAns"];
let eqLast = "aText";
EQ_FIELDS.forEach(id => $(id).addEventListener("focus", () => { eqLast = id; }));
function eqQPreview(code) {
  const f = eqField || $("aText"), v = f ? f.value : "", [a, b] = eqRange || [v.length, v.length];
  const eq = code ? `<span class="eqcur">${texHTML(code.replace(/□/g, "\\square "))}</span>` : `<span class="eqcur">&nbsp;∑&nbsp;</span>`;
  $("eqQPrev").innerHTML = (mt(v.slice(0, a)) + (a > 0 && !/\s$/.test(v.slice(0, a)) ? " " : "") + eq + " " + mt(v.slice(b))).replace(/\n/g, "<br>") || eq;
}
function eqPreview() {
  const code = $("eqCode").value.trim(); eqQPreview(code);
  if (!code) { $("eqPrev").innerHTML = `<span class="ph">Your equation appears here</span>`; return; }
  if (!window.katex) { $("eqPrev").textContent = code; return; }
  try { $("eqPrev").innerHTML = katex.renderToString(code.replace(/□/g, "\\square "), { throwOnError: false, strict: "ignore", displayMode: true }); }
  catch (e) { $("eqPrev").textContent = code; }
}
function eqPalette() {
  $("eqTabs").innerHTML = EQ_TABS.map(([n], i) => `<button type="button" role="tab" class="eqtab${i === eqTab ? " on" : ""}" data-t="${i}">${esc(n)}</button>`).join("");
  $("eqPal").innerHTML = EQ_TABS[eqTab][1].map(([lab, , note], i) => `<button type="button" class="eqk" data-k="${i}" aria-label="${esc(note || lab.replace(/\\/g, ""))}"><span>${texHTML(lab)}${note ? `<small>${esc(note)}</small>` : ""}</span></button>`).join("");
}
function eqSelectBox(from) {
  const c = $("eqCode"), v = c.value; let i = v.indexOf("□", from); if (i < 0) i = v.indexOf("□");
  c.focus(); if (i >= 0) c.setSelectionRange(i, i + 1);
}
$("eqTabs").addEventListener("click", e => { const b = e.target.closest("[data-t]"); if (!b) return; eqTab = +b.dataset.t; eqPalette(); });
// keep the keyboard on the code box while tapping buttons
$("eqPal").addEventListener("pointerdown", e => { if (e.target.closest(".eqk")) e.preventDefault(); });
$("eqPal").addEventListener("click", e => {
  const b = e.target.closest("[data-k]"); if (!b) return;
  const snip = EQ_TABS[eqTab][1][+b.dataset.k][1], c = $("eqCode"), s = c.selectionStart ?? c.value.length, en = c.selectionEnd ?? s;
  c.value = c.value.slice(0, s) + snip + c.value.slice(en); eqPreview();
  if (snip.includes("□")) eqSelectBox(s); else { c.focus(); c.setSelectionRange(s + snip.length, s + snip.length); }
});
$("eqNext").addEventListener("pointerdown", e => e.preventDefault());
$("eqNext").onclick = () => eqSelectBox(($("eqCode").selectionEnd || 0));
$("eqClear").onclick = () => { $("eqCode").value = ""; eqPreview(); $("eqCode").focus(); };
$("eqCode").addEventListener("input", eqPreview);
$("eqOpen").onclick = () => {
  eqField = $(eqLast) || $("aText"); eqRange = null;
  const v = eqField.value, pos = eqField.selectionStart ?? v.length; let code = "";
  for (const m of v.matchAll(MATH_RE)) if (pos >= m.index && pos <= m.index + m[0].length) { eqRange = [m.index, m.index + m[0].length]; code = m[1]; break; }
  if (!eqRange) eqRange = [pos, eqField.selectionEnd ?? pos];
  $("eqTitle").textContent = code ? "Edit equation" : "Equation";
  $("eqCode").value = code; $("eqMsg").textContent = ""; eqPalette(); eqPreview(); $("eqModal").hidden = false;
  setTimeout(() => $("eqCode").focus(), 60);
};
$("eqX").onclick = $("eqCancel").onclick = () => { $("eqModal").hidden = true; };
$("eqInsert").onclick = () => {
  const code = $("eqCode").value.trim().replace(/\$/g, "");
  if (code.includes("□")) { $("eqMsg").textContent = "Fill every □ box, or delete the ones you don't need."; eqSelectBox(0); return; }
  const f = eqField || $("aText"), v = f.value, [a, b] = eqRange || [v.length, v.length];
  const pre = v.slice(0, a), post = v.slice(b);
  const ins = code ? (pre && !/\s$/.test(pre) ? " " : "") + "$" + code + "$" + (post && !/^[\s.,;:)]/.test(post) ? " " : "") : "";
  f.value = pre + ins + post; $("eqModal").hidden = true;
  f.focus(); const p = pre.length + ins.length; try { f.setSelectionRange(p, p); } catch (e) {}
  f.dispatchEvent(new Event("input", { bubbles: true }));
};
// Paste from Word on a computer: Word sends its equations along (OMML), so keep them as equations
function wordHtmlToText(html) {
  const eqs = [];
  html = html.replace(/<!--\[if gte msEquation 12\]>([\s\S]*?)<!\[endif\]-->/gi, (m, x) => { eqs.push(x); return `@@EQ${eqs.length - 1}@@`; })
    .replace(/<!\[if !msEquation\]>[\s\S]*?<!\[endif\]>/gi, "");
  if (!eqs.length) return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("p,div,br,li,tr").forEach(el => el.insertAdjacentText(el.tagName === "BR" ? "afterend" : "beforeend", "\n"));
  let text = (doc.body.textContent || "").replace(/ /g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return text.replace(/@@EQ(\d+)@@/g, (m, i) => {
    try {
      const xml = new DOMParser().parseFromString(`<r xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${eqs[+i]}</r>`, "application/xml");
      const root = xml.documentElement; if (root.getElementsByTagName("parsererror").length) return "";
      const tx = [...root.children].map(ommlTex).join(" ").replace(/^(\s|\\ )+|(\s|\\ )+$/g, ""); return tx ? "$" + tx + "$" : "";
    } catch (e) { return ""; }
  });
}
EQ_FIELDS.forEach(id => $(id).addEventListener("paste", e => {
  const html = e.clipboardData && e.clipboardData.getData("text/html"); if (!html || !/msEquation/i.test(html)) return;
  const text = wordHtmlToText(html); if (text == null) return;
  e.preventDefault(); const f = e.target, a = f.selectionStart, b = f.selectionEnd;
  f.value = f.value.slice(0, a) + text + f.value.slice(b); const p = a + text.length; f.setSelectionRange(p, p);
  toast("Pasted with equations");
}));

// ---- Smart paste: a question pasted with its options -> question box + Option a–d
// Finds (a)…(b)…(c)…(d) labels (also a) A. (A) 1) (1)) in order, outside $…$ maths.
function splitQOpts(raw) {
  let t = String(raw || "").replace(/\r/g, "").trim().replace(/^(?:Q(?:ues(?:tion)?)?\s*\.?\s*)?\d{1,3}\s*[.):\-–]\s*/i, "");
  const mask = t.replace(/\$[^$]*\$/g, m => "#".repeat(m.length));      // labels inside maths do not count
  const STY = [
    L => new RegExp("\\(\\s*" + L + "\\s*\\)", "gi"),                      // (a)  (A)  (1)
    L => new RegExp("(?:^|[\\s.,;:?])" + L + "\\)(?=\\s)", "gi"),        // a)   1)
    L => new RegExp("(?:^|\\n)[ \\t]*" + L + "[.:](?=\\s)", "gi")        // a.   A.   1.  at the start of a line
  ];
  let best = null;
  for (const labels of [["a", "b", "c", "d"], ["1", "2", "3", "4"]]) for (const mk of STY) {
    const first = mk(labels[0]); let m0;
    while ((m0 = first.exec(mask))) {                 // try every "a" label; a later full set wins over an earlier one
      const pos = [{ st: m0.index + m0[0].match(/^[\s.,;:?]*/)[0].length, end: m0.index + m0[0].length }]; let from = pos[0].end;
      for (const L of labels.slice(1)) { const re = mk(L); re.lastIndex = from; const m = re.exec(mask); if (!m) break;
        pos.push({ st: m.index + m[0].match(/^[\s.,;:?]*/)[0].length, end: m.index + m[0].length }); from = pos[pos.length - 1].end; }
      if (pos.length >= 2 && pos[0].st > 0 && (!best || pos.length >= best.pos.length)) best = { pos };
      if (first.lastIndex === m0.index) first.lastIndex++;
    }
  }
  if (!best) return null;
  const p = best.pos, q = t.slice(0, p[0].st).trim();
  if (!q) return null;
  const opts = p.map((x, i) => t.slice(x.end, i + 1 < p.length ? p[i + 1].st : undefined).replace(/\s*\n\s*/g, " ").trim());
  if (opts.some(o => !o)) return null;
  return { q, opts };
}
// Pull answer / source / solution lines out of a pasted question, guess the type, then split the options.
const SRC_START = /^[\[(]?\s*(jee|neet|aipmt|aieee|cbse|ncert|exemplar|iit[\s-]*jee|board\s+exam|sample\s+paper)\b/i;
function parsePasted(raw) {
  const lines = String(raw || "").replace(/\r/g, "").split("\n");
  let ans = "", sol = [], src = [], inSol = false;
  const keep = [];
  for (const ln of lines) {
    const t = ln.trim();
    const am = t.match(/^(?:ans(?:wer)?|correct\s+(?:option|answer)|key)\s*(?:[.:\-–=)]+\s*|(?=\())(.*)$/i);
    if (am && !ans) { ans = am[1].trim(); inSol = false; continue; }
    if (/^(?:sol(?:ution)?|explanation|hint)\b\s*[.:\-–)]/i.test(t)) { inSol = true; const r = t.replace(/^(?:sol(?:ution)?|explanation|hint)\b\s*[.:\-–)]*\s*/i, ""); if (r) sol.push(r); continue; }
    if (t && t.length <= 70 && SRC_START.test(t)) { const p = parseSources(t.replace(/[\[\]]/g, "")); if (p.length) { src.push(...p); continue; } }
    if (inSol) { if (t) sol.push(t); continue; }
    keep.push(ln);
  }
  let text = keep.join("\n").trim().replace(/^(?:Q(?:ues(?:tion)?)?\s*\.?\s*)?\d{1,3}\s*[.):\-–]\s*/i, "");
  // "(JEE Main 2023)" or "[NEET 2019]" at the end of the question or of the last option
  const tail = str => { const m = str.match(/\s*[\[(]\s*((?:jee|neet|aipmt|aieee|cbse|ncert|exemplar)[^\[\]]*?)\s*[\])]\s*$/i); if (m) { const p = parseSources(m[1]); if (p.length) { src.push(...p); return str.slice(0, m.index).trimEnd(); } } return str; };
  text = tail(text);
  let type = "", reason = "", opts = null;
  const ar = text.match(/^\s*assertion\s*(?:\(A\))?\s*[:\-–]\s*([\s\S]*?)\n?\s*reason\s*(?:\(R\))?\s*[:\-–]\s*([\s\S]*)$/i);
  if (ar) { type = "AR"; text = ar[1].trim(); reason = ar[2].trim(); const r2 = splitQOpts("x " + reason); if (r2) reason = r2.q.replace(/^x\s*/, ""); reason = tail(reason); }
  else {
    const r = splitQOpts(text);
    if (r) { text = tail(r.q); opts = r.opts.map(o => o); opts[opts.length - 1] = tail(opts[opts.length - 1]); type = "MCQ"; }
    else if (/\btrue\s*(or|\/)\s*false\b/i.test(text)) { type = "TF"; text = text.replace(/\s*\(\s*true\s*\/\s*false\s*\)\s*$/i, "").replace(/^\s*state\s+(whether\s+)?(the following (statement )?is\s+)?true\s*(or|\/)\s*false\s*[:.\-–]?\s*/i, ""); }
    else if (/_{3,}|\.{6,}|…{2,}/.test(text)) type = /^-?\d+(\.\d+)?$/.test(ans) || /nearest integer|numerical value|integer value/i.test(text) ? "NUM" : "FB";
    else if (/nearest integer|numerical value|integer value/i.test(text)) type = "NUM";
    else if (/^\s*give\s+reasons?\b/i.test(text)) type = "GR";
    else if (/\b(prove|show)\s+that\b/i.test(text)) type = "PR";
  }
  if (type === "MCQ" && src.some(x => /^(JEE|NEET)/.test(x.s))) type = "MCQJ";
  return { text, opts, ans, src, sol: sol.join("\n"), type, reason };
}
let pasteUndo = null;
$("aText").addEventListener("paste", e => {
  const clip = (e.clipboardData && e.clipboardData.getData("text/plain")) || "";
  if (parseCaseBlock(clip)) {                          // a whole case study block
    const already = e.defaultPrevented; if (!already) e.preventDefault();
    setTimeout(() => { const cb = (already && parseCaseBlock($("aText").value)) || parseCaseBlock(clip); if (cb) fillCaseBlock(cb); }, 0);
    return;
  }
  if ($("aType").value === "CS") return;
  const before = { text: $("aText").value, opts: [0, 1, 2, 3].map(i => $("aO" + i).value), type: $("aType").value, marks: $("aMarks").value, ans: $("aAns").value,
    reason: $("aReason").value, src: readSrcRows(), exam: getEx("aExam") };
  setTimeout(() => {                                  // after the paste (and the Word-equation paste) has landed
    const raw = $("aText").value, r = parsePasted(raw);
    const changed = r.opts || r.ans || r.src.length || r.sol || r.type || r.text !== raw.trim();
    if (!changed) return;
    pasteUndo = { ...before, text: raw };            // Undo gives back the text exactly as pasted
    const done = [];
    let t = $("aType").value;
    if (r.type && !(r.type === "MCQ" && isMCQ(t))) t = r.type;
    if (r.type === "MCQJ") t = "MCQJ";
    // a written question (it has a solution or a worded answer) pasted while an objective type is chosen -> 2 Marker
    if (!r.type && KEY_TABLE.has(t) && (r.sol || (r.ans && !/^\(?\s*[a-dA-D1-4]\s*\)?$/.test(r.ans) && !/^-?\d/.test(r.ans) && !/^(t|f|true|false)$/i.test(r.ans)))) t = "VSA";
    if (t !== $("aType").value) { $("aType").value = t; addTypeUI(); done.push(TYPES[t] || t); }
    $("aText").value = r.text;
    if (r.opts) { [0, 1, 2, 3].forEach(i => { $("aO" + i).value = r.opts[i] || ""; }); done.push(`${r.opts.length} options`); }
    if (t === "AR" && r.reason) { $("aReason").value = r.reason; done.push("reason"); }
    // answer
    let a = "";
    if (isMCQ(t) || t === "AR") { const m = r.ans.match(/^\(?\s*([a-dA-D1-4])\s*\)?(?:\W|$)/); if (m) a = /\d/.test(m[1]) ? "abcd"[+m[1] - 1] : m[1].toLowerCase(); if (a) done.push(`answer (${a})`); }
    else if (t === "TF") { a = tfAns(r.ans); if (a) done.push("answer " + a); }
    else { a = r.ans; if (!KEY_TABLE.has(t) && r.sol) a = ((a ? a + " " : "") + r.sol).replace(/\s*\n\s*/g, " "); if (a) done.push(r.sol && !KEY_TABLE.has(t) ? "answer + solution" : "answer"); }
    $("aAns").value = a; ansPickUI();
    // sources: added to the ones already there; JEE / NEET also ticked in Exams
    if (r.src.length) { const have = readSrcRows(); for (const x of r.src) if (!have.some(h => h.s === x.s && h.y === x.y)) { srcRow(x.s, x.y); have.push(x); }
      const cur = getEx("aExam"), onlyDefault = cur.length === 1 && cur[0] === "CBSE" && r.src.some(x => /^(JEE|NEET)/.test(x.s)) && !r.src.some(x => /CBSE|NCERT/.test(x.s));
      setEx("aExam", normExam([...(onlyDefault ? [] : cur), ...r.src.map(x => x.s)], r.src)); done.push("source " + r.src.map(x => (x.s + " " + x.y).trim()).join(", ")); }
    $("aPasteNote").querySelector("span").textContent = (done.length ? done.join(" · ") : "Cleaned up") + " – filled from paste" + (r.opts && r.opts.length < 4 ? " (fill the rest of the options)" : "");
    $("aPasteNote").hidden = false; clearTimeout(pasteUndo.t); pasteUndo.t = setTimeout(() => { $("aPasteNote").hidden = true; }, 20000);
  }, 0);
});
$("aPasteUndo").onclick = () => { const u = pasteUndo; if (!u) return;
  $("aType").value = u.type; addTypeUI(); $("aMarks").value = u.marks; $("aText").value = u.text; u.opts.forEach((o, i) => { $("aO" + i).value = o; });
  $("aAns").value = u.ans; $("aReason").value = u.reason; $("aSrcRows").innerHTML = ""; u.src.forEach(x => srcRow(x.s, x.y)); setEx("aExam", u.exam); ansPickUI();
  $("aPasteNote").hidden = true; pasteUndo = null; };

// ================= Import from photo (admin): Gemini reads the photo =================
// The key lives in Firestore private/gemini (rules: admins only). The admin's browser calls Gemini directly.
let phCfg = null;
const PH_TYPES = ["MCQ", "MCQJ", "FB", "TF", "AR", "GR", "NUM", "M1", "VSA", "SA", "PR", "CS", "LA"];
const PH_PROMPT = `You read photos or screenshots of exam questions (Physics, Chemistry, Maths, Biology; CBSE, JEE, NEET) and return every question you see, exactly as printed.
Rules:
- Copy the wording exactly. Write ALL mathematics (symbols, variables, units with powers, fractions, roots, vectors, integrals, sums, limits, matrices, chemical formulas with subscripts) as LaTeX inside single dollar signs, e.g. $\\frac{x}{10}$, $X_{L}=70\\,\\Omega$, $\\vec{F}$, $\\hat{\\imath}$, $\\int_{0}^{1} x^{2}\\,dx$, $\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}$. Plain words stay outside the dollar signs.
- A printed table goes in the question text as one line: $\\begin{array}{|c|c|} \\hline \\text{Class} & 0-10 \\\\ \\hline \\text{Frequency} & 5 \\\\ \\hline \\end{array}$, with every row and column of the photo and words in \\text{}.
- Ignore website or app parts that are not the question: buttons, "Show answer", "Your answer", "Tap an option", menus, adverts, question-number badges.
- type: MCQ (4 options), MCQJ (4 options and the source is JEE or NEET), FB (fill in the blank, no options), TF (true/false), AR (assertion and reason), GR (give reason), NUM (numerical answer, no options, JEE style), M1/VSA/SA/LA (written answer of 1/2/3/5 marks), PR (prove/show that), CS (case study with a passage).
- options: the option texts only, without "(a)", "A." labels, in order.
- For AR: "text" is the Assertion only and "reason" is the Reason; options can be empty.
- For CS: "passage" is the passage (and "title" its heading if printed); "text" holds all the sub-questions, each starting on a new line with "Q1.", "Q2." …; a sub-question's options go on their own lines as "(a) …" to "(d) …", its printed answer on a line "Answer: …", and a line "[Diagram]" right under a sub-question that has its own figure. When a sub-question has an internal choice, put a line "OR" and then the other choice with the same number. Options of sub-questions stay inside "text", not in "options".
- source: exam and year if printed, e.g. "JEE Main 2023" or "NEET 2021". topic: the topic or concept tag if printed.
- answer: only if the answer is printed in the photo (MCQ/AR: the letter a, b, c or d; TF: True or False; otherwise the answer text). SOLVE_RULE
- figure_box: if the question has a diagram or figure, its box in the photo as [ymin, xmin, ymax, xmax] on a 0-1000 scale; otherwise an empty list. Do not include the options' pictures in it.
- option_boxes: only when the options are (or contain) pictures/graphs/diagrams: one box per option in order a, b, c, d, each [ymin, xmin, ymax, xmax] on a 0-1000 scale around that option's picture only (not its label); use [] for an option without a picture. If no option has a picture, return an empty list. For a picture-only option, its text in "options" is "".
- If no question is visible, return an empty list.`;
const PH_SCHEMA = { type: "OBJECT", properties: { questions: { type: "ARRAY", items: { type: "OBJECT", properties: {
  type: { type: "STRING", enum: PH_TYPES }, text: { type: "STRING" }, reason: { type: "STRING" }, passage: { type: "STRING" }, title: { type: "STRING" },
  options: { type: "ARRAY", items: { type: "STRING" } }, answer: { type: "STRING" }, answer_by_ai: { type: "BOOLEAN" },
  source: { type: "STRING" }, topic: { type: "STRING" }, marks: { type: "INTEGER" }, figure_box: { type: "ARRAY", items: { type: "INTEGER" } },
  option_boxes: { type: "ARRAY", items: { type: "ARRAY", items: { type: "INTEGER" } } } },
  required: ["type", "text"] } } }, required: ["questions"] };
async function phLoadCfg() { if (phCfg) return phCfg; try { phCfg = (await api.getPrivate("gemini")) || {}; } catch (e) { phCfg = {}; } return phCfg; }
function phShow() { const has = !!(phCfg && phCfg.key); $("phKeyBox").hidden = has; $("phMain").hidden = !has; if (!has) { $("phKey").value = ""; $("phModel").value = (phCfg && phCfg.model) || ""; } }
$("phOpen").onclick = async () => { $("phModal").hidden = false; $("phStat").textContent = "Loading…"; $("phKeyBox").hidden = true; $("phMain").hidden = true; await phLoadCfg(); $("phStat").textContent = ""; phShow(); };
$("phX").onclick = () => { $("phModal").hidden = true; };
$("phKeyEdit").onclick = () => { $("phKeyBox").hidden = false; $("phMain").hidden = true; $("phKey").value = ""; $("phModel").value = phCfg.model || ""; };
$("phKeySave").onclick = async () => {
  const key = $("phKey").value.trim(), model = phModelName($("phModel").value) || "";
  if (!key && !(phCfg && phCfg.key)) { $("phStat").textContent = "Paste the API key first."; return; }
  $("phStat").textContent = "Saving…";
  try { phCfg = { key: key || phCfg.key, model }; await api.setPrivate("gemini", phCfg); $("phStat").textContent = "Saved. Now choose photos."; phShow(); }
  catch (e) { $("phStat").textContent = "Could not save. Publish the new Firebase rules first (see the update steps)."; }
};
// photo -> JPEG (max 2000 px) for Gemini; keeps the canvas for cutting out diagrams
function phPrepare(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res({ canvas: c, b64: c.toDataURL("image/jpeg", 0.9).split(",")[1] }); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("badimage")); }; img.src = url;
  });
}
function phCrop(canvas, box, max = 900) {
  if (!Array.isArray(box) || box.length !== 4) return null;
  let [y0, x0, y1, x1] = box.map(v => Math.max(0, Math.min(1000, +v || 0)));
  if (y1 - y0 < 20 || x1 - x0 < 20) return null;
  const W = canvas.width, H = canvas.height, pad = 0.015;
  const sx = Math.max(0, (x0 / 1000 - pad) * W), sy = Math.max(0, (y0 / 1000 - pad) * H), ex = Math.min(W, (x1 / 1000 + pad) * W), ey = Math.min(H, (y1 / 1000 + pad) * H);
  const k = Math.min(1, max / Math.max(ex - sx, ey - sy)), c = document.createElement("canvas"); c.width = Math.round((ex - sx) * k); c.height = Math.round((ey - sy) * k);
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(canvas, sx, sy, ex - sx, ey - sy, 0, 0, c.width, c.height);
  return { src: c.toDataURL("image/jpeg", 0.88), ar: c.width / c.height };
}
// clean what was typed in the model box: "models/gemini-x" or spaces -> "gemini-x"
const phModelName = m => { m = String(m || "").trim().replace(/^.*models\//, "").replace(/\s+/g, "-").toLowerCase(); return /^[a-z0-9][a-z0-9.\-]*$/.test(m) ? m : ""; };
// ask Google which models this key can use, and pick the newest normal Flash model
async function phPickModel() {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(phCfg.key)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error((j.error && j.error.message) || r.statusText); e.status = r.status; throw e; }
  const ok = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map(m => m.name.replace(/^models\//, "")).filter(n => /^gemini/.test(n) && !/(tts|image|audio|live|embed|robotics|computer|thinking-exp|learnlm|nano)/.test(n));
  const ver = n => +((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const score = n => (/flash/.test(n) ? 1000 : 0) + (/lite/.test(n) ? -300 : 0) + (/preview|exp/.test(n) ? -50 : 0) + (/latest/.test(n) ? -20 : 0) + ver(n) * 10;
  ok.sort((a, b) => score(b) - score(a));
  if (!ok.length) throw new Error("No Gemini model is available for this key.");
  return ok[0];
}
async function phAsk(b64, solve, retried) {
  if (!phModelName(phCfg.model)) { phCfg = { ...phCfg, model: await phPickModel() }; try { await api.setPrivate("gemini", phCfg); } catch (e) {} }
  const prompt = PH_PROMPT.replace("SOLVE_RULE", solve ? "If the answer is not printed, solve the question carefully and give your answer with answer_by_ai = true." : "If it is not printed, leave answer empty.");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(phModelName(phCfg.model) || "gemini-flash-latest")}:generateContent?key=${encodeURIComponent(phCfg.key)}`;
  const body = { contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: "image/jpeg", data: b64 } }] }],
    generationConfig: { temperature: 0.1, responseMimeType: "application/json", responseSchema: PH_SCHEMA } };
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  // wrong / old model name -> find a working model once, save it, try again
  if (!r.ok && !retried && (r.status === 404 || (r.status === 400 && /model/i.test((j.error && j.error.message) || "")))) {
    const m = await phPickModel(); phCfg = { ...phCfg, model: m }; try { await api.setPrivate("gemini", phCfg); } catch (e) {}
    return phAsk(b64, solve, true);
  }
  if (!r.ok) { const m = (j.error && j.error.message) || r.statusText; const e = new Error(m); e.status = r.status; throw e; }
  const txt = (((j.candidates || [])[0] || {}).content || {}).parts?.map(p => p.text || "").join("") || "";
  const data = JSON.parse(txt || "{}"); return Array.isArray(data.questions) ? data.questions : [];
}
// one Gemini question -> the same shape the Word review screen uses
function phToReview(g, canvas, n) {
  let type = PH_TYPES.includes(g.type) ? g.type : "VSA";
  const boxes = Array.isArray(g.option_boxes) ? g.option_boxes : [];
  const oimgs = [0, 1, 2, 3].map(k => phCrop(canvas, boxes[k], OPT_PX)), withPic = oimgs.some(Boolean);
  let opts = (g.options || []).map(o => String(o || "").replace(/^\s*\(?[a-dA-D1-4][).:]\s*/, "").trim());
  if (!withPic) opts = opts.filter(Boolean);
  if (isMCQ(type) && !withPic && opts.length < 2) type = "NUM";
  let src = parseSources(g.source || ""); if (isMCQ(type)) type = src.some(x => /^(JEE|NEET)/.test(x.s)) ? "MCQJ" : type === "MCQJ" && !src.length ? "MCQJ" : type;
  let ans = String(g.answer || "").trim(); const issues = [];
  if (isMCQ(type) || type === "AR") { const l = ans.match(/^\(?([a-dA-D])\)?(\W|$)/); ans = l ? l[1].toLowerCase() : ""; if (!ans) issues.push("no answer found"); }
  if (type === "TF") ans = tfAns(ans);
  if (isMCQ(type)) { while (opts.length < 4) opts.push(""); if (opts.slice(0, 4).some((o, k) => !o && !oimgs[k])) issues.push("fewer than 4 options"); }
  if (ans && g.answer_by_ai) issues.push("answer worked out by AI – check it");
  return { n, type, type0: type, text: String(g.text || "").trim(), opts: isMCQ(type) ? opts.slice(0, 4) : [], reason: String(g.reason || "").trim(), passage: String(g.passage || "").trim(), ctitle: type === "CS" ? String(g.title || "").trim() : "",
    ans, img: phCrop(canvas, g.figure_box), oimgs: isMCQ(type) && withPic ? oimgs : null, issues, use: !!String(g.text || "").trim(), src, marks: +g.marks || DEF_MARKS[type], topic: String(g.topic || "").trim() };
}
$("phFiles").addEventListener("change", async e => {
  const files = [...(e.target.files || [])]; setTimeout(() => { e.target.value = ""; }, 0); if (!files.length) return;
  const solve = $("phSuggest").checked, all = []; let fail = 0, lastErr = "";
  const btn = e.target.closest(".filebtn"); btn && btn.classList.add("busy"); e.target.disabled = true;
  for (let i = 0; i < files.length; i++) {
    $("phStat").textContent = `Reading photo ${i + 1} of ${files.length}… (this can take up to a minute)`;
    try { const p = await phPrepare(files[i]); const qs = await phAsk(p.b64, solve); qs.forEach(g => all.push(phToReview(g, p.canvas, all.length + 1))); }
    catch (err) { fail++; lastErr = err.status === 400 && /key/i.test(err.message) ? "The API key is not valid. Tap “Change API key”." : err.status === 429 ? "Gemini's free limit is used up for now. Try again later." : err.status === 404 || /model/i.test(err.message || "") ? "Gemini model problem: " + err.message + " Tap “Change API key / model” and leave the model box empty." : err.message === "badimage" ? "A photo could not be opened." : "Could not reach Gemini. Check your internet. (" + (err.message || "error") + ")"; }
  }
  btn && btn.classList.remove("busy"); e.target.disabled = false;
  if (!all.length) { $("phStat").textContent = (fail ? lastErr : "No questions were found in the photo(s).") ; return; }
  $("phStat").textContent = fail ? `${fail} photo(s) could not be read. ${lastErr}` : "";
  // hand over to the Word import review screen
  const topic = (all.find(q => q.topic) || {}).topic || "";
  wdData = { meta: { concept: topic }, qs: all };
  $("phModal").hidden = true; $("wdTitle").textContent = "Import from photo";
  wdFileName = ""; $("wdModal").hidden = false; $("wdStart").hidden = true; $("wdReview").hidden = false; $("wdTextView").hidden = true; $("wdMsg").textContent = fail ? `${fail} photo(s) could not be read.` : "";
  $("wdCls").value = String(nav.cls || 10); $("wdChapterNew").value = ""; $("wdConceptNew").value = "";
  $("wdDiff").value = ""; wdFill(0, { subject: nav.subject, chapter: nav.chapter || "", concept: topic }); wdRender();
});

// ================= Admin: bring old questions to the new types =================
// 4-mark MCQ -> MCQ JEE/NEET, "Proof" tag -> Proof type, 2-mark Short Answer -> 2 Marker
const UPGRADES = [
  { f: { type: "MCQ", marks: 4 }, patch: { type: "MCQJ" }, label: "4-mark MCQ → MCQ – JEE/NEET" },
  { f: { proof: true }, patch: { type: "PR", proof: null }, label: "Tagged “Proof” → Proof" },
  { f: { type: "SA", marks: 2 }, patch: { type: "VSA" }, label: "2-mark Short Answer → 2 Marker" }
];
$("vsaBtn").onclick = async () => {
  toast("Checking questions…"); let counts;
  try { counts = await Promise.all(UPGRADES.map(u => api.countQuestions(u.f))); } catch (e) { toast("Could not check. Check your internet."); return; }
  $("toast").hidden = true;
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) { await ask({ title: "Nothing to update", html: `<p style="margin:0">All questions already use the new types.</p>`, buttons: [{ label: "OK", value: null, cls: "primary" }] }); return; }
  const v = await ask({ title: "Update old questions?", html: `<p style="margin:0">These questions will move to the new types. Nothing else changes.</p><ul style="margin:8px 0 0;padding-left:20px">${UPGRADES.map((u, i) => counts[i] ? `<li><b>${counts[i]}</b> × ${esc(u.label)}</li>` : "").join("")}</ul>`,
    buttons: [{ label: "Cancel", value: null }, { label: `Update ${total}`, value: "ok", cls: "primary" }] });
  if (v !== "ok") return;
  await busy("Updating…", async () => {
    let done = 0;
    for (let i = 0; i < UPGRADES.length; i++) if (counts[i]) {
      const u = UPGRADES[i]; done += await api.updateQuestions(u.f, u.patch, d => toast(`Updating… ${done + d} questions`, 60000));
      patchPicked(u.f, u.patch);
      current = current.map(q => Object.entries(u.f).every(([k, val]) => (k === "marks" ? +q[k] : q[k]) === val) ? Object.fromEntries(Object.entries({ ...q, ...u.patch }).filter(([, x]) => x != null)) : q);
    }
    toast(`${done} question${done === 1 ? "" : "s"} updated to the new types`);
  });
  if (nav.chapter) renderList();
};

// ================= Admin: sample questions =================
$("seedBtn").onclick = async () => {
  const b = $("seedBtn");
  if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = `Tap again to add ${SAMPLE.length} sample questions`; setTimeout(() => { b.dataset.armed = ""; b.textContent = "Load sample questions"; }, 5000); return; }
  b.dataset.armed = ""; b.disabled = true; b.textContent = "Adding…";
  try { const n = await saveToBank(SAMPLE.map(q => ({ ...q }))); toast(`${n} sample questions added`); $("adminMsg").textContent = `${n} sample questions added. Open the Questions tab to see them.`; }
  catch (e) { toast("Could not add sample questions: " + (e.message || "try again")); }
  finally { b.disabled = false; b.textContent = "Load sample questions"; }
};

// ================= PDF =================
async function makePdf() {
  await ensureFonts(); await loadPickedImages();
  const pages = build(); if (!pages.length) { toast("Tick at least one question first"); return null; }
  if (!window.jspdf || !window.html2canvas) { toast("PDF tools are not loaded yet. Open the app once with internet."); return null; }
  const { jsPDF } = window.jspdf; const pdf = new jsPDF({ unit: "mm", format: "a4" });
  for (let i = 0; i < pages.length; i++) {
    const c = await html2canvas(pages[i], { scale: 3, backgroundColor: "#ffffff", useCORS: true, logging: false });
    if (i) pdf.addPage();
    pdf.addImage(c.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, 210, 297);
  }
  const name = `${(settings.topic || "worksheet").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "worksheet"}_worksheet.pdf`;
  return { pdf, name, blob: pdf.output("blob") };
}
async function withBusy(btn, label, fn) {
  btn.disabled = true; const old = btn.textContent; btn.textContent = label;
  try { await fn(); } catch (e) { if (e && e.name !== "AbortError") toast("Could not make the PDF. Try again."); }
  finally { btn.textContent = old; btn.disabled = false; updateCounts(false); }
}
const canShareFiles = !!BRIDGE || (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File(["x"], "t.pdf", { type: "application/pdf" })] })); } catch (e) { return false; } })();
$("sharePdf").hidden = !canShareFiles;

// ================= PowerPoint slides =================
// Slide: 13.333 x 7.5 in. Black header + gold line, dark green body, black footer.
// The question sits in the right 30% (left 70% stays empty for the teacher).
// Too long? Try 50% width; still too long? Continue on the next slide.
const PPT = { W: 13.333, H: 7.5, HDR: 0.7, FTR: 0.55, GREEN: "14532D", BLACK: "0B0B0B", GOLD: "F4AE22", WHITE: "FFFFFF", PASSAGE: "DCEFE2" };
const BODY_TOP = PPT.HDR + 0.04 + 0.25, BODY_BOTTOM = PPT.H - PPT.FTR - 0.2, BODY_H = BODY_BOTTOM - BODY_TOP, RIGHT_PAD = 0.32;
let mctxP;
function measureIn(text, pt, bold) {
  if (!mctxP) mctxP = document.createElement("canvas").getContext("2d");
  mctxP.font = `${bold ? "700 " : ""}${pt}pt Carlito, Calibri, Arial, sans-serif`;
  return mctxP.measureText(text).width / 96;           // canvas px at 96 per inch
}
function wrapLines(text, pt, widthIn) {
  const out = [];
  for (const para of String(text || "").split("\n")) {
    const words = para.split(/\s+/).filter(Boolean); let line = "";
    if (!words.length) { out.push(""); continue; }
    for (const w of words) {
      const t = line ? line + " " + w : w;
      if (measureIn(t, pt) <= widthIn * 0.97 || !line) line = t; else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}
const lineH = pt => pt * 1.32 / 72;
async function toPng(src) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1400 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.round((img.naturalWidth || 600) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 400) * k));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      res({ data: c.toDataURL("image/png").replace(/^data:/, ""), ar: c.width / c.height });
    };
    img.onerror = () => res(null); img.src = src;
  });
}
// A question as a list of blocks. Text blocks carry their own indent; options may sit two per row.
function pptBlocks(q, n, imgPng, subPng = {}) {
  const B = [];
  const T = (text, o = {}) => B.push({ k: "text", text, ...o });
  if (q.type === "AR") { T(q.text, { label: `Q${n}`, pre: "Assertion (A): " }); T(q.reason || "", { pre: "Reason (R): " }); }
  else if (q.type === "CS") { T((q.ctitle ? q.ctitle + "\n" : "") + "Read the passage and answer the questions that follow.", { label: `Q${n}` }); T(q.case || "", { passage: true }); }
  else T(q.text + (q.type === "TF" ? " (True / False)" : ""), { label: `Q${n}` });
  if (imgPng) B.push({ k: "img", pct: effW(q), ...imgPng });
  if (q.type === "CS") parseCase(q.text).items.forEach((it, i) => {
    for (let x = it, first = true; x; x = x.alt, first = false) {
      if (!first) T("OR");
      T(x.text, { pre: it.plain ? "" : `(${ROMAN[i] || i + 1}) ` });
      if (subPng[x.k]) B.push({ k: "img", pct: q.oimgW || 60, ...subPng[x.k] });
      if (x.mcq) x.opts.forEach((o, j) => B.push({ k: "opt", label: "abcd"[j] + ")", text: o || "", optIndex: j, optCount: 4, all: x.opts }));
    }
  });
  if (hasOImg(q)) B.push({ k: "ogrid", html: oGridHTML(q, q.opts || [], "color:#F4AE22;font-weight:700").join(""), opts: q.opts || [] });
  else if (isMCQ(q.type) || q.type === "AR") {
    const opts = q.type === "AR" ? AR_OPTS : (q.opts || []);
    opts.forEach((o, i) => B.push({ k: "opt", label: "abcd"[i] + ")", text: o || "", optIndex: i, optCount: opts.length, all: opts }));
  }
  // source & year: last line, right side, bold gold
  if (settings.srcOn && srcPrint(q)) B.push({ k: "src", text: `[${srcPrint(q)}]` });
  return B;
}
// Lay blocks out in a column of width w at font pt. Returns pages of placed pieces.
function layoutBlocks(blocks, w, pt, allowSplit, imgScale = 1) {
  const IND = ringD(pt) + 0.14, GAP = 0.13, OIND = IND, LAB = 0.4 * pt / 24;
  const pages = [[]]; let y = 0;
  const newPage = () => { pages.push([]); y = 0; };
  const room = () => BODY_H - y;
  const optsTwo = blocks.filter(b => b.k === "opt");
  const optMath = optsTwo.some(b => hasMath(b.text));
  const two = !optMath && optsTwo.length === 4 && optsTwo.every(b => measureIn(b.text, pt) <= (w - OIND) / 2 - LAB - 0.15);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.k === "img") {
      let iw = Math.max(0.3, (w - IND) * (b.pct || 70) / 100 * imgScale), ih = iw / b.ar;   // same % of the column as on the worksheet
      const maxH = Math.min(2.3, BODY_H * 0.45) * imgScale; if (ih > maxH) { ih = maxH; iw = ih * b.ar; }
      if (ih > room()) { if (!allowSplit) return null; newPage(); }
      pages[pages.length - 1].push({ k: "img", x: IND, y, w: iw, h: ih, data: b.data }); y += ih + GAP; continue;
    }
    if (b.k === "ogrid") {                                     // options with pictures: one picture of the whole grid
      const html = `<div class="pgrid">${b.html}</div>`, hh = mathHeight(html, w - OIND, pt);
      if (hh > room()) { if (!allowSplit) return null; newPage(); }
      pages[pages.length - 1].push({ k: "mgrid", x: OIND, y, w: w - OIND, h: hh, html, opts: b.opts }); y += hh + GAP; continue;
    }
    if (b.k === "src") {
      const lines = wrapLines(b.text, pt, w - IND), hh = lines.length * lineH(pt);
      if (hh > room()) { if (!allowSplit) return null; newPage(); }
      pages[pages.length - 1].push({ k: "src", x: IND, y: y + 0.02, w: w - IND, h: hh, lines }); y += hh + GAP; continue;
    }
    if (b.k === "opt" && optMath) {                             // options with equations: one per line, drawn as pictures
      const html = pmHTML(b.text), hh = Math.max(lineH(pt), mathHeight(html, w - OIND - LAB, pt));
      if (hh > room()) { if (!allowSplit) return null; newPage(); }
      pages[pages.length - 1].push({ k: "mopt", x: OIND, y, w: w - OIND, lab: LAB, label: b.label, html, text: b.text, h: hh }); y += hh + GAP * 0.6; continue;
    }
    if (b.k === "text" && hasMath(b.text)) {                    // text with an equation: one picture, kept together
      const tw = w - IND - (b.passage ? 0.16 : 0), html = pmHTML(b.text, b.pre), hh = mathHeight(html, tw, pt);
      if (hh > room() && (!allowSplit || y > 0)) { if (!allowSplit) return null; newPage(); }
      pages[pages.length - 1].push({ k: "mtext", x: IND, y, w: w - IND, h: hh, html, text: b.text, pre: b.pre || "", label: b.label || null, passage: !!b.passage, last: true }); y += hh + GAP; continue;
    }
    if (b.k === "opt") {
      if (two) {
        if (b.optIndex % 2) continue;                          // second of the pair is drawn with the first
        const pair = [b, blocks[i + 1]];
        const cw = (w - OIND) / 2;
        const hh = Math.max(...pair.map(p => wrapLines(p.text, pt, cw - LAB - 0.1).length)) * lineH(pt);
        if (hh > room()) { if (!allowSplit) return null; newPage(); }
        pair.forEach((p, j) => pages[pages.length - 1].push({ k: "opt", x: OIND + j * cw, y, w: cw - 0.1, lab: LAB, label: p.label, lines: wrapLines(p.text, pt, cw - LAB - 0.1) }));
        y += hh + GAP * 0.6; continue;
      }
      const lines = wrapLines(b.text, pt, w - OIND - LAB);
      const hh = lines.length * lineH(pt);
      if (hh > room()) { if (!allowSplit) return null; newPage(); }
      pages[pages.length - 1].push({ k: "opt", x: OIND, y, w: w - OIND, lab: LAB, label: b.label, lines }); y += hh + GAP * 0.6; continue;
    }
    // text
    const tw = w - IND - (b.passage ? 0.16 : 0);
    let lines = wrapLines((b.pre || "") + b.text, pt, tw);
    let first = true;
    while (lines.length) {
      const fit = Math.floor((room() + 0.01) / lineH(pt));
      if (fit < 1 || (fit < lines.length && fit < 2)) { if (!allowSplit) return null; newPage(); continue; }
      if (fit < lines.length && !allowSplit) return null;
      const take = lines.slice(0, fit); lines = lines.slice(fit);
      const hh = take.length * lineH(pt);
      pages[pages.length - 1].push({ k: "text", x: IND, y, w: w - IND, h: hh, lines: take, label: first ? b.label : null, pre: first ? b.pre : null, passage: !!b.passage, last: !lines.length, tag: b.tag || "" });
      y += hh + GAP; first = false;
      if (lines.length) newPage();
    }
  }
  return pages.filter(p => p.length);
}
// Lines with an equation are drawn as a picture on the slide (PowerPoint can't show LaTeX).
// They are measured with the same font and width, so the layout stays right.
let pmBox = null; const pmH = new Map();
function pmEl(html, wIn, pt, color) {
  if (!pmBox) { pmBox = document.createElement("div"); pmBox.style.cssText = "position:absolute;left:-20000px;top:0;font-family:Carlito,Calibri,Arial,sans-serif;line-height:1.32;text-align:justify;pointer-events:none"; document.body.appendChild(pmBox); }
  pmBox.style.width = (wIn * 96) + "px"; pmBox.style.fontSize = (pt * 96 / 72) + "px"; pmBox.style.color = color || "#FFFFFF"; pmBox.innerHTML = html;
  return pmBox;
}
function mathHeight(html, wIn, pt) {
  const k = wIn.toFixed(3) + "|" + pt + "|" + html;
  if (!pmH.has(k)) pmH.set(k, pmEl(html, wIn, pt).offsetHeight / 96);
  return pmH.get(k);
}
async function mathPng(html, wIn, pt, color) {
  try {
    const el = pmEl(html, wIn, pt, color);
    const c = await html2canvas(el, { backgroundColor: null, scale: 3, logging: false });
    return c.toDataURL("image/png");
  } catch (e) { return null; }          // caller falls back to plain text
}
const pmHTML = (text, pre) => (pre ? `<b style="color:#F4AE22">${esc(pre)}</b>` : "") + mt(text).replace(/\n/g, "<br>");
// Gold ring around "Q12": diameter grows a little with the font size
const ringD = pt => Math.max(0.5, lineH(pt) * 1.18);
// Every question on ONE slide, in the right-hand 30 % of the slide.
// Font starts at 18 pt and gets smaller as needed; after that the diagram gets smaller too.
function fitQuestion(blocks) {
  const w = PPT.W * 0.30 - RIGHT_PAD, tries = [];
  for (let pt = 18; pt >= 12; pt--) tries.push([pt, 1]);
  for (const sc of [0.8, 0.65, 0.5]) for (let pt = 14; pt >= 10; pt--) tries.push([pt, sc]);
  for (const sc of [0.4, 0.3, 0.2]) for (let pt = 11; pt >= 6; pt--) tries.push([pt, sc]);
  for (const pt of [5.5, 5, 4.5, 4]) tries.push([pt, 0.15]);
  for (const [pt, sc] of tries) { const p = layoutBlocks(blocks, w, pt, false, sc); if (p && p.length === 1) return { pages: p, pt, w }; }
  // very long question: smallest size, everything kept on the first slide
  const p = layoutBlocks(blocks, w, 4, true, 0.15), one = []; let off = 0;
  for (const pg of p) { for (const it of pg) one.push({ ...it, y: it.y + off }); off += Math.max(0, ...pg.map(it => it.y + (it.h || (it.lines ? it.lines.length * lineH(4) : 0)))) + 0.05; }
  return { pages: [one], pt: 4, w };
}
function pptChrome(pptx, slide, title, right, logo) {
  slide.background = { color: PPT.GREEN };
  slide.addShape("rect", { x: 0, y: 0, w: PPT.W, h: PPT.HDR, fill: { color: PPT.BLACK }, line: { color: PPT.BLACK } });
  slide.addShape("rect", { x: 0, y: PPT.HDR, w: PPT.W, h: 0.04, fill: { color: PPT.GOLD }, line: { color: PPT.GOLD } });
  let tx = 0.35;
  if (logo) {
    const ly = (PPT.HDR - 0.71) / 2 + 0.02;      // same size as before; bar is thinner, so it sits like a badge
    slide.addShape("ellipse", { x: 0.3, y: ly, w: 0.71, h: 0.71, fill: { color: PPT.WHITE }, line: { color: PPT.GOLD, width: 2.25 } });
    const lw = 0.5, lh = lw / Math.max(logo.ar, 1), lw2 = lh * logo.ar;
    slide.addImage({ data: logo.data, x: 0.3 + (0.71 - lw2) / 2, y: ly + (0.71 - lh) / 2, w: lw2, h: lh });
    tx = 1.2;
  }
  slide.addText(title || "", { x: tx, y: 0, w: PPT.W - tx - 2.6, h: PPT.HDR, fontFace: "Calibri", fontSize: 26, bold: true, color: PPT.WHITE, valign: "middle", margin: 0, fit: "shrink" });
  slide.addText(right || "", { x: PPT.W - 2.5, y: 0, w: 2.2, h: PPT.HDR, fontFace: "Calibri", fontSize: 16, bold: true, color: PPT.GOLD, align: "right", valign: "middle", margin: 0 });
  const fy = PPT.H - PPT.FTR;
  slide.addShape("rect", { x: 0, y: fy, w: PPT.W, h: PPT.FTR, fill: { color: PPT.BLACK }, line: { color: PPT.BLACK } });
  const f = { y: fy, h: PPT.FTR, fontFace: "Calibri", fontSize: 14, color: "E8E8E8", valign: "middle", margin: 0 };
  slide.addText(settings.teacher || profile.name || "", { ...f, x: 0.35, w: 4.2 });
  slide.addText(settings.academy || "", { ...f, x: 4.6, w: 4.1, align: "center", bold: true, color: PPT.GOLD });
  if (settings.phone) {                                   // gold phone symbol (a small picture, looks the same everywhere) + number
    slide.addText(settings.phone, { ...f, x: PPT.W - 4.55, w: 4.2, align: "right" });
    const ic = 0.2, tw = measureIn(settings.phone, 14);
    if (phoneIcon) slide.addImage({ data: phoneIcon, x: PPT.W - 0.35 - tw - 0.09 - ic, y: fy + (PPT.FTR - ic) / 2, w: ic, h: ic });
  }
}
const clsText = () => String(settings.cls || "").replace(/\s*_\s*/g, " · ");
// ================= Word test file (.docx), in the format of the test-app template =================
// Bold title line, then "1. question", "(a) option" … "(d) option", "Answer: (b)". Maths stays as $…$ text.
async function makeTestDocx() {
  await loadPickedImages();
  const qs = wsOrder(); if (!qs.length) { toast("Tick at least one question first"); return null; }
  if (!window.JSZip) { toast("The Word tools did not load. Check your internet and reload."); return null; }
  const X = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const media = []; let pid = 0;
  const run = (t, bold) => String(t ?? "").split("\n").map((line, i) => (i ? "<w:r><w:br/></w:r>" : "") + `<w:r>${bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${X(line)}</w:t></w:r>`).join("");
  const para = inner => `<w:p>${inner}</w:p>`;
  const EMU = 914400;
  function pic(dataUrl, ar, wIn) {
    const m = /^data:image\/(png|jpe?g|gif);base64,(.*)$/i.exec(dataUrl || ""); if (!m) return "";
    const ext = m[1].toLowerCase() === "png" ? "png" : m[1].toLowerCase() === "gif" ? "gif" : "jpeg", id = ++pid, rid = "rIdImg" + id, name = `image${id}.${ext}`;
    media.push({ rid, name, b64: m[2], ext });
    const cx = Math.round(wIn * EMU), cy = Math.round(wIn / (ar || 1.5) * EMU);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }
  // Case study, in the paste format of the test app:
  // "Case Study: title", passage picture, passage, Q1 … (each with its own picture / options / answer), "OR", "End Case Study"
  function csDocx(q, n) {
    body.push(para(run(`Case Study${q.ctitle ? ": " + q.ctitle : ""}`, true)));
    const mainImg = q.hasImg && imgCache[q.id];
    if (mainImg) { body.push(para(run("[Diagram: passage picture]"))); body.push(para(pic(mainImg, q.imgAR, Math.max(1.2, Math.min(5.5, 5.5 * effW(q) / 100))))); }
    String(q.case || "").split("\n").forEach(l => body.push(para(run(l))));
    const { items } = parseCase(q.text);
    const one = (x, num) => { const src = sSrc(q, x.k), lines = caseItemText(x.plain ? { ...x, text: x.text.replace(/^\(?(?:[ivx]+|\d+)[.)]\s*/i, "") } : x, num, !!src || x.pic).split("\n");
      lines.forEach(l => { body.push(para(run(l)));
        if (/^\[Diagram/.test(l) && src) body.push(para(pic(src, q.oimg[x.k], Math.min(4.5, 5.5 * (q.oimgW || 60) / 100)))); }); };
    items.forEach((it, i) => { for (let x = it, first = true; x; x = x.alt, first = false) { if (!first) body.push(para(run("OR"))); one(x, i + 1); } });
    body.push(para(run("End Case Study")));
  }
  const chapters = [...new Set(qs.map(q => q.chapter))];
  const title = `${(settings.cls || "").replace(/\s*_\s*/g, " ").trim()}${settings.cls ? ": " : ""}${settings.topic || chapters.join(", ")}`;
  const body = [para(run(title, true))];
  qs.forEach((q, i) => {
    const n = i + 1; let text = q.text || "";
    if (q.type === "CS") { csDocx(q, n); return; }
    if (q.type === "AR") text = `Assertion (A): ${q.text}\nReason (R): ${q.reason || ""}`;
    body.push(para(run(`${n}. ${text}`)));
    if (q.hasImg && imgCache[q.id]) body.push(para(pic(imgCache[q.id], q.imgAR, Math.max(1.2, Math.min(5.5, 5.5 * effW(q) / 100)))));
    let opts = null, ans = String(q.ans || "").trim();
    if (isMCQ(q.type)) opts = q.opts || []; else if (q.type === "AR") opts = AR_OPTS; else if (q.type === "TF") { opts = ["True", "False"]; const t = tfAns(ans); ans = t === "True" ? "a" : t === "False" ? "b" : ans; }
    if (opts) opts.forEach((o, k) => { const src = hasOImg(q) && oSrc(q, k);
      body.push(para(run(`(${"abcd"[k]}) ${o || ""}`) + (src ? run(" ") + pic(src, q.oimg[k], Math.min(2.2, 1.6 * (q.oimgW || 60) / 60)) : ""))); });
    const letter = /^\(?([a-dA-D])\)?$/.exec(ans);
    body.push(para(run("Answer: " + (opts && letter ? `(${letter[1].toLowerCase()})` : ans || "–"))));
  });
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/></w:sectPr></w:body></w:document>`;
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="200" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`);
  zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join("")}</Relationships>`);
  zip.file("word/document.xml", doc);
  media.forEach(m => zip.file("word/media/" + m.name, m.b64, { base64: true }));
  const blob = await zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  const name = `${(settings.topic || chapters[0] || "test").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "test"}_test.docx`;
  return { name, blob };
}
// gold phone symbol for the footer, drawn once as a PNG
let phoneIcon = null;
function makePhoneIcon() {
  if (phoneIcon) return phoneIcon;
  const c = document.createElement("canvas"); c.width = c.height = 96; const x = c.getContext("2d");
  x.scale(4, 4); x.fillStyle = "#" + PPT.GOLD;
  x.fill(new Path2D("M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"));
  return phoneIcon = c.toDataURL("image/png");
}
async function makePpt(opts) {
  try { makePhoneIcon(); } catch (e) {}
  await loadPickedImages(); await ensureFonts();
  const qs0 = bpOn() ? wsOrder() : [...picked.values()];
  if (!qs0.length) { toast("Tick at least one question first"); return null; }
  if (!window.PptxGenJS) { toast("PowerPoint tools did not load. Check your internet and reload."); return null; }
  const qs = settings.group ? wsSort(qs0) : qs0;
  const pptx = new PptxGenJS(); pptx.layout = "LAYOUT_WIDE";
  pptx.author = settings.teacher || ""; pptx.company = settings.academy || ""; pptx.title = settings.topic || "Worksheet";
  const logo = settings.logo ? await toPng(settings.logo) : null;
  const N = qs.length;
  const chapters = [...new Set(qs.map(q => q.chapter))];
  if (opts.title) {
    const s = pptx.addSlide(); pptChrome(pptx, s, settings.academy || APP.name, clsText(), logo);
    let y = 1.5;
    if (logo) { s.addShape("ellipse", { x: PPT.W / 2 - 1, y: 1.35, w: 2, h: 2, fill: { color: PPT.WHITE }, line: { color: PPT.GOLD, width: 4 } }); const bw = 1.34, bh = bw / Math.max(logo.ar, 1), bw2 = bh * logo.ar; s.addImage({ data: logo.data, x: PPT.W / 2 - bw2 / 2, y: 2.35 - bh / 2, w: bw2, h: bh }); y = 3.55; }
    s.addText(settings.academy || APP.name, { x: 0.5, y, w: PPT.W - 1, h: 0.8, fontFace: "Calibri", fontSize: 40, bold: true, color: PPT.WHITE, align: "center", margin: 0, fit: "shrink" });
    s.addText(settings.topic || chapters.join(" · "), { x: 0.8, y: y + 0.85, w: PPT.W - 1.6, h: 0.6, fontFace: "Calibri", fontSize: 26, bold: true, color: PPT.GOLD, align: "center", margin: 0, fit: "shrink" });
    s.addText(`${settings.cls ? clsText() + " · " : ""}${N} question${N === 1 ? "" : "s"}`, { x: 0.8, y: y + 1.5, w: PPT.W - 1.6, h: 0.5, fontFace: "Calibri", fontSize: 20, color: "E8E8E8", align: "center", margin: 0 });
    if (settings.tp) { const v = tpVals(); s.addText(`Time: ${v.time}     ·     M.M.: ${v.mm}`, { x: 0.8, y: y + 2.05, w: PPT.W - 1.6, h: 0.5, fontFace: "Calibri", fontSize: 22, bold: true, color: PPT.GOLD, align: "center", margin: 0 }); }
    // 4 empty slides after the title slide, for writing while teaching
    for (let k = 0; k < 4; k++) { const e = pptx.addSlide(); pptChrome(pptx, e, settings.topic || chapters.join(" · "), clsText(), logo); }
  }
  for (let i = 0; i < N; i++) {
    const q = qs[i], n = i + 1;
    const img = q.img || (q.hasImg ? imgCache[q.id] : null);
    const png = img ? await toPng(img) : null;
    const subPng = {}; if (hasSImg(q)) for (let k = 0; k < q.oimg.length; k++) { const src = sSrc(q, k); if (src) subPng[k] = await toPng(src); }
    const { pages, pt, w } = fitQuestion(pptBlocks(q, n, png, subPng));
    const x0 = PPT.W - RIGHT_PAD - w;
    for (let pi = 0; pi < pages.length; pi++) {
      const items = pages[pi];
      const s = pptx.addSlide();
      pptChrome(pptx, s, q.concept || q.chapter, `${settings.group ? "Sec " + secLetter(secOf(q), qs) + " · " : ""}Q ${n}${pi ? " (cont.)" : ""} / ${N}`, logo);
      for (const it of items) {
        const x = x0 + it.x, y = BODY_TOP + it.y;
        if (it.k === "img") { s.addImage({ data: it.data, x, y, w: it.w, h: it.h }); continue; }
        if (it.k === "src") { s.addText(it.lines.join(" "), { x, y, w: it.w, h: it.h, fontFace: "Calibri", fontSize: pt, bold: true, color: PPT.GOLD, align: "right", valign: "top", margin: 0 }); continue; }
        if (it.k === "mgrid") {
          const pic = await mathPng(it.html, it.w, pt, "#FFFFFF");
          if (pic) s.addImage({ data: pic, x, y, w: it.w, h: it.h });
          else s.addText(it.opts.map((o, k) => "abcd"[k] + ") " + plain(o || "[picture]")).join("    "), { x, y, w: it.w, h: it.h, fontFace: "Calibri", fontSize: pt, color: PPT.WHITE, valign: "top", margin: 0 });
          continue;
        }
        if (it.k === "mopt") {
          s.addText(it.label, { x, y, w: it.lab, h: lineH(pt), fontFace: "Calibri", fontSize: pt, bold: true, color: PPT.GOLD, valign: "top", margin: 0 });
          const pic = await mathPng(it.html, it.w - it.lab, pt, "#FFFFFF");
          if (pic) s.addImage({ data: pic, x: x + it.lab, y, w: it.w - it.lab, h: it.h });
          else s.addText(plain(it.text), { x: x + it.lab, y, w: it.w - it.lab, h: it.h, fontFace: "Calibri", fontSize: pt, color: PPT.WHITE, valign: "top", margin: 0 });
          continue;
        }
        if (it.k === "opt") {
          s.addText(it.label, { x, y, w: it.lab, h: it.lines.length * lineH(pt), fontFace: "Calibri", fontSize: pt, bold: true, color: PPT.GOLD, valign: "top", margin: 0 });
          s.addText(it.lines.join(" "), { x: x + it.lab, y, w: it.w - it.lab, h: it.lines.length * lineH(pt), fontFace: "Calibri", fontSize: pt, color: PPT.WHITE, align: "justify", valign: "top", margin: 0, lineSpacingMultiple: 1.1 });
          continue;
        }
        if (it.label) {
          const d = ringD(pt), ry = y + lineH(pt) / 2 - d / 2 + 0.02;
          s.addShape("ellipse", { x: x0, y: ry, w: d, h: d, fill: { type: "none" }, line: { color: PPT.GOLD, width: 2.25 } });
          s.addText(it.label, { x: x0 - 0.05, y: ry, w: d + 0.1, h: d, fontFace: "Calibri", fontSize: Math.round(pt * (it.label.length > 3 ? 0.56 : 0.66)), bold: true, color: PPT.GOLD, align: "center", valign: "middle", margin: 0 });
        }
        if (it.k === "mtext") {
          const tw = it.passage ? it.w - 0.16 : it.w;
          if (it.passage) s.addShape("rect", { x, y, w: 0.05, h: it.h, fill: { color: PPT.GOLD }, line: { color: PPT.GOLD } });
          const pic = await mathPng(it.html, tw, pt, it.passage ? "#DCEFE2" : "#FFFFFF");
          if (pic) s.addImage({ data: pic, x: it.passage ? x + 0.16 : x, y, w: tw, h: it.h });
          else s.addText(plain((it.pre || "") + it.text), { x: it.passage ? x + 0.16 : x, y, w: tw, h: it.h, fontFace: "Calibri", fontSize: pt, color: it.passage ? PPT.PASSAGE : PPT.WHITE, align: "justify", valign: "top", margin: 0 });
          continue;
        }
        let body = it.lines.join(" "); const runs = [];
        if (it.pre && body.startsWith(it.pre)) { runs.push({ text: it.pre, options: { bold: true, color: PPT.GOLD } }); body = body.slice(it.pre.length); }
        runs.push({ text: body, options: {} });
        if (it.passage) s.addShape("rect", { x, y, w: 0.05, h: it.h, fill: { color: PPT.GOLD }, line: { color: PPT.GOLD } });
        s.addText(runs, { x: it.passage ? x + 0.16 : x, y, w: it.passage ? it.w - 0.16 : it.w, h: it.h, fontFace: "Calibri", fontSize: pt, color: it.passage ? PPT.PASSAGE : PPT.WHITE, align: "justify", valign: "top", margin: 0, lineSpacingMultiple: 1.1 });
        if (!it.last && pages.length > 1 && it === items[items.length - 1]) s.addText("Continued on next slide →", { x, y: BODY_BOTTOM - 0.3, w: it.w, h: 0.3, fontFace: "Calibri", fontSize: 13, bold: true, color: PPT.GOLD, margin: 0 });
      }
      if (pi < pages.length - 1 && !items.some(it => it.k === "text" && !it.last)) s.addText("Continued on next slide →", { x: x0, y: BODY_BOTTOM - 0.3, w, h: 0.3, fontFace: "Calibri", fontSize: 13, bold: true, color: PPT.GOLD, margin: 0 });
    }
  }
  if (opts.key) {
    const all = qs.map((q, i) => ({ n: i + 1, q })).filter(x => !isProof(x.q));   // proving questions have no key entry
    const keyed = all.filter(x => KEY_TABLE.has(x.q.type)), written = all.filter(x => !KEY_TABLE.has(x.q.type));
    if (keyed.length) {
      const mx = Math.max(0, ...keyed.map(x => plain(keyAns(x.q)).length)), per = mx <= 2 ? 10 : mx <= 6 ? 8 : mx <= 10 ? 6 : 4, rowsPerSlide = 8;            // 4 Q/Ans pairs per slide
      const groups = []; for (let i = 0; i < keyed.length; i += per) groups.push(keyed.slice(i, i + per));
      for (let g = 0; g < groups.length; g += rowsPerSlide / 2) {
        const s = pptx.addSlide(); pptChrome(pptx, s, "Answer Key", `${keyed.length} answers`, logo);
        const rows = [];
        const H = { bold: true, color: PPT.GOLD, fill: { color: "0F3F22" } };
        for (const grp of groups.slice(g, g + rowsPerSlide / 2)) {
          const pad = Array.from({ length: per }, (_, k) => grp[k] || null);
          rows.push([{ text: "Q.", options: H }, ...pad.map(x => ({ text: x ? String(x.n) : "" }))]);
          rows.push([{ text: "Ans.", options: H }, ...pad.map(x => ({ text: x ? plain(keyAns(x.q)) : "", options: { bold: true } }))]);
        }
        s.addTable(rows, { x: 0.6, y: BODY_TOP + 0.1, w: PPT.W - 1.2, colW: [1.13, ...Array(per).fill((PPT.W - 1.2 - 1.13) / per)], fontFace: "Calibri", fontSize: per > 6 ? 20 : 18, color: PPT.WHITE, align: "center", valign: "middle", rowH: 0.5, border: { type: "solid", pt: 1, color: "8FB59B" } });
      }
    }
    if (written.length) {
      // written answers: "Q5." in gold, the answer beside it, as many as fit on each slide
      const pt = 20, LW = 0.9, TW = PPT.W - 1.2 - LW, lh = lineH(pt);
      const blocks = written.map(x => ({ n: x.n, lines: wrapLines(plain(wAns(x.q) || "–"), pt, TW) }));
      let s = null, y = 0;
      const page = () => { s = pptx.addSlide(); pptChrome(pptx, s, "Answers", `${written.length} written`, logo); y = BODY_TOP; };
      for (const b of blocks) {
        let lines = b.lines, first = true;
        while (lines.length) {
          if (!s || BODY_BOTTOM - y < lh * Math.min(2, lines.length)) page();
          const fit = Math.max(1, Math.floor((BODY_BOTTOM - y) / lh)), take = lines.slice(0, fit); lines = lines.slice(fit);
          const h = take.length * lh;
          if (first) s.addText(`Q${b.n}.`, { x: 0.6, y, w: LW, h: lh, fontFace: "Calibri", fontSize: pt, bold: true, color: PPT.GOLD, valign: "top", margin: 0 });
          s.addText(take.join("\n"), { x: 0.6 + LW, y, w: TW, h, fontFace: "Calibri", fontSize: pt, color: PPT.WHITE, valign: "top", margin: 0, lineSpacingMultiple: 1.1 });
          y += h + 0.18; first = false;
          if (lines.length) s = null;
        }
      }
    }
  }
  const name = `${(settings.topic || "worksheet").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "worksheet"}_slides.pptx`;
  // Give the file the PowerPoint type so phones open it in PowerPoint / Google Slides, not as a zip
  const raw = await pptx.write({ outputType: "arraybuffer" });
  const blob = new Blob([raw], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  return { name, blob };
}
// ================= Text Extraction (.txt): the worksheet's questions in the test app's upload format =================
function makeTestText() {
  const qs = wsOrder(); if (!qs.length) { toast("Tick at least one question first"); return null; }
  const chapters = [...new Set(qs.map(q => q.chapter))];
  const title = `${(settings.cls || "").replace(/\s*_\s*/g, " ").trim()}${settings.cls ? ": " : ""}${settings.topic || chapters.join(", ")}`;
  const pics = q => (hasOImg(q) || hasSImg(q)) ? q.oimg.map(a => a ? {} : null) : null;   // only whether a picture is there matters
  const text = questionsText(qs.map(q => ({ type: q.type, text: q.text, opts: q.opts, reason: q.reason, passage: q.case, ctitle: q.ctitle, ans: q.ans, img: q.hasImg ? {} : null, oimgs: pics(q) })), title);
  const name = `${(settings.topic || chapters[0] || "test").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "test"}_test.txt`;
  return { name, blob: new Blob([text], { type: "text/plain;charset=utf-8" }) };
}
function saveBlob(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ================= Download / Share chooser =================
let fmtMode = "download";
function openFormat(mode) {
  if (!picked.size) { toast("Tick at least one question first"); return; }
  fmtMode = mode;
  $("fmtTitle").textContent = mode === "share" ? "Share as" : "Download as";
  $("pTitle").checked = settings.pptTitle !== false; $("pKey").checked = settings.pptKey !== false;
  $("fmtMsg").textContent = ""; $("fmtModal").hidden = false;
}
$("dlPdf").onclick = () => openFormat("download");
$("sharePdf").onclick = () => openFormat("share");
$("fmtX").onclick = () => { $("fmtModal").hidden = true; };
$("pTitle").onchange = () => { settings.pptTitle = $("pTitle").checked; saveSet(); };
$("pKey").onchange = () => { settings.pptKey = $("pKey").checked; saveSet(); };
document.querySelectorAll("#fmtModal [data-fmt]").forEach(b => b.onclick = async () => {
  const fmt = b.dataset.fmt, btns = [...document.querySelectorAll("#fmtModal [data-fmt]")];
  btns.forEach(x => x.disabled = true); $("fmtMsg").textContent = fmt === "ppt" ? "Making slides…" : fmt === "docx" ? "Making Word file…" : fmt === "txt" ? "Making text file…" : "Making PDF…";
  try {
    let file;
    if (fmt === "pdf") { const r = await makePdf(); if (r) file = { name: r.name, blob: r.blob, mime: "application/pdf", pdf: r.pdf }; }
    else if (fmt === "docx") { const r = await makeTestDocx(); if (r) file = { name: r.name, blob: r.blob, mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }; }
    else if (fmt === "txt") { const r = makeTestText(); if (r) file = { name: r.name, blob: r.blob, mime: "text/plain" }; }
    else { const r = await makePpt({ title: $("pTitle").checked, key: $("pKey").checked }); if (r) file = { name: r.name, blob: r.blob, mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }; }
    if (!file) { $("fmtMsg").textContent = ""; return; }
    autoSaveWorksheet();
    if (fmtMode === "share") {
      if (BRIDGE) { BRIDGE.shareFile(await blobToB64(file.blob), file.name, file.mime); $("fmtModal").hidden = true; return; }
      const f = new File([file.blob], file.name, { type: file.mime });
      let ok = false; try { ok = !!(navigator.canShare && navigator.canShare({ files: [f] })); } catch (e) { ok = false; }
      if (ok) {
        // Sharing needs a fresh tap, so offer a button once the file is ready
        $("fmtMsg").innerHTML = `Ready: <b>${esc(file.name)}</b>`;
        const go = document.createElement("button"); go.className = "btn primary wide"; go.textContent = "Share now";
        go.onclick = async () => {
          try { await navigator.share({ files: [f], title: file.name }); $("fmtModal").hidden = true; toast("Shared"); }
          catch (e) { if (e.name !== "AbortError") { saveBlob(file.blob, file.name); $("fmtMsg").textContent = `Sharing did not work here, so the file was saved to Downloads instead. Open ${file.name} from Downloads and share it on WhatsApp.`; } }
        };
        $("fmtMsg").appendChild(go);
      } else {
        saveBlob(file.blob, file.name);
        $("fmtMsg").textContent = `This browser cannot share ${fmt === "ppt" ? "PowerPoint" : "these"} files directly, so ${file.name} was saved to Downloads. Open it from Downloads (Files app) and share it on WhatsApp from there.`;
      }
      return;
    }
    if (BRIDGE) BRIDGE.saveFile(await blobToB64(file.blob), file.name, file.mime);
    else if (file.pdf) file.pdf.save(file.name);
    else saveBlob(file.blob, file.name);
    $("fmtModal").hidden = true;
    toast(fmt === "ppt" ? "Slides saved to Downloads" : fmt === "docx" ? "Word file saved to Downloads" : fmt === "txt" ? "Text file saved to Downloads" : "PDF saved to Downloads");
  } catch (e) {
    if (e && e.name === "AbortError") { $("fmtMsg").textContent = ""; return; }
    $("fmtMsg").textContent = `Could not make the file. Try again. (${(e && (e.message || e.name)) || "unknown error"})`;
  } finally { btns.forEach(x => x.disabled = false); }
});

// ================= Offline extras: backup, install, storage =================
async function renderBackup() {
  if (!api.stats) return;
  const st = await api.stats();
  $("bkStats").textContent = `${st.questions} question${st.questions === 1 ? "" : "s"} (${st.diagrams} with diagrams) on this phone · Last backup: ${st.lastBackup ? fmtDate(st.lastBackup) : "never"}`;
}
async function backupReminder() {
  if (!api.stats) return;
  const st = await api.stats(), pb = $("planBar");
  const stale = st.questions > 0 && (!st.lastBackup || (st.lastChange > st.lastBackup && Date.now() - st.lastBackup > 7 * DAY));
  if (!stale) { pb.hidden = true; return; }
  pb.hidden = false; pb.className = "planbar warn";
  pb.innerHTML = `${st.lastBackup ? "Your last backup is more than a week old." : "You have not taken a backup yet."} <button class="link" id="pbBackup">Take backup</button>`;
  $("pbBackup").onclick = () => show("admin");
}
$("bkDown").onclick = async () => {
  const b = $("bkDown"); b.disabled = true; $("bkMsg").textContent = "Preparing backup…";
  try {
    const data = await api.exportAll();
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const name = `wave-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([blob], name, { type: "application/json" });
    let shared = false;
    if (BRIDGE) {
      const b64 = await blobToB64(blob);
      BRIDGE.saveFile(b64, name, "application/json");
      await api.markBackedUp();
      $("bkMsg").innerHTML = `Backup saved to Downloads as ${esc(name)}. <button class="link" id="bkShare">Send it to Google Drive / WhatsApp</button>`;
      $("bkShare").onclick = () => BRIDGE.shareFile(b64, name, "application/json");
      renderBackup(); backupReminder(); return;
    }
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); shared = true; } catch (e) { if (e.name === "AbortError") { $("bkMsg").textContent = ""; return; } }
    }
    if (!shared) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    await api.markBackedUp();
    $("bkMsg").textContent = shared ? `Backup shared (${data.questions.length} questions). Save it to Google Drive or send it to yourself on WhatsApp.` : `Backup saved to Downloads as ${name}.`;
    renderBackup(); backupReminder();
  } catch (e) { $("bkMsg").textContent = "Could not make the backup. " + (e.message || ""); }
  finally { b.disabled = false; }
};
$("bkIn").addEventListener("change", async e => {
  const f = e.target.files && e.target.files[0]; setTimeout(() => { e.target.value = ""; }, 0); if (!f) return;
  $("bkMsg").textContent = "Restoring…";
  try {
    const n = await api.importAll(JSON.parse(await f.text()));
    profile = await api.loadProfile(user);
    settings = { ...DEFAULTS, ...profile.branding }; fillSettingsUI(); logoUI();
    chapterMap = await api.chapters(); await loadSyllabus(); renderHome();
    $("bkMsg").textContent = `Restored ${n} questions.`; renderBackup(); toast("Backup restored");
  } catch (err) { $("bkMsg").textContent = err instanceof SyntaxError ? "That file is not a backup file." : (err.message || "Could not restore."); }
});
const isInstalled = () => !!BRIDGE || matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let installEvt = null;
addEventListener("beforeinstallprompt", e => {
  e.preventDefault(); installEvt = e;
  if (OFFLINE && !isInstalled()) { $("installPanel").hidden = false; $("installBtn").hidden = false; $("installText").textContent = "Install the app to open it from your home screen, even without internet."; }
});
$("installBtn").onclick = async () => {
  if (!installEvt) return;
  installEvt.prompt(); const r = await installEvt.userChoice; installEvt = null;
  if (r.outcome === "accepted") { $("installPanel").hidden = true; toast("App installed"); }
};
addEventListener("appinstalled", () => { $("installPanel").hidden = true; });
if (OFFLINE && !isInstalled()) $("installText").textContent = "In Chrome, tap the ⋮ menu, then “Install app” or “Add to Home screen”. After that the app opens from your home screen and works without internet.";
if (OFFLINE && !BRIDGE && "serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
if (OFFLINE && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// Android app: Excel template download, and the phone's back button
if (BRIDGE) {
  document.addEventListener("click", async e => {
    const a = e.target.closest("a[download]"); if (!a) return;
    e.preventDefault();
    try { const blob = await (await fetch(a.getAttribute("href"))).blob(); BRIDGE.saveFile(await blobToB64(blob), a.getAttribute("href").split("/").pop(), blob.type || "application/octet-stream"); }
    catch (err) { toast("Could not save the file."); }
  });
}
window.__onBack = () => {
  const open = [...document.querySelectorAll(".modal")].find(m => !m.hidden);
  if (open) { open.hidden = true; return true; }
  if (!$("scrApp").hidden && curView !== "home") { history.back(); return true; }
  return false;
};

// ================= Start =================
(async () => {
  $("loginName").textContent = APP.name;
  $("loginVer").textContent = `Version ${APP_VERSION}`;
  document.title = APP.name;
  $("demoNote").hidden = !DEMO || OFFLINE;
  setAuthMode("signin");
  const refParam = new URLSearchParams(location.search).get("ref");
  if (refParam) { store.set("wave_ref", refParam); history.replaceState(null, "", location.pathname); }
  try { api = await createApi(); }
  catch (e) { screen("scrLogin"); $("authMsg").textContent = "Could not connect to the server. Check your internet and reload."; return; }
  api.onAuth(async u => {
    user = u;
    if (!u) { profile = null; setAuthMode("signin"); $("authPass").value = ""; screen("scrLogin"); return; }
    screen("scrLoading");
    try { profile = await api.loadProfile(u, store.get("wave_ref", null)); store.set("wave_ref", null); }
    catch (e) { screen("scrLogin"); $("authMsg").textContent = "Signed in, but your account could not be loaded. Check that Firestore and its rules are set up (README steps 3–5)."; return; }
    enter();
  });
})();
