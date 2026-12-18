// SpeakReady AI — app logic (React 18 + htm, no build step).
{
const { useState, useEffect, useRef, useContext, createContext, useMemo, useCallback } = React;
const html = htm.bind(React.createElement);
const D = window.SR_DATA;

/* ---------------- storage ---------------- */
const STORAGE_OK = (() => { try { localStorage.setItem("sr_t", "1"); localStorage.removeItem("sr_t"); return true; } catch (e) { return false; } })();
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
function usePersist(key, init) {
  const [v, setV] = useState(() => LS.get(key, init));
  useEffect(() => { LS.set(key, v); }, [key, v]);
  return [v, setV];
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const clamp = (n, a, b) => Math.max(a, Math.min(b, Math.round(Number(n) || 0)));
const arr = (x) => Array.isArray(x) ? x : [];
const str = (x) => (typeof x === "string" ? x : x == null ? "" : String(x));
const fmtDate = (t) => new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/* ---------------- AI provider ----------------
   AIProvider is the single integration point. Today it uses Claude through the
   artifact's `sample` capability (no API key in the page). An external API
   (OpenAI, Gemini, Azure…) cannot be called from this page: the sandbox blocks
   requests to other hosts and keys must never live in browser code. To use one,
   deploy your own backend proxy and replace `json()` below with a call to it from
   a non-sandboxed build of this app. */
const AI = {
  sample: null, status: "checking", // checking | ready | none | denied
  async json(prompt, { tier = "default" } = {}) {
    if (!this.sample) throw { code: "unavailable", message: "AI is not available in this view." };
    let v;
    try {
      v = await this.sample.json(prompt, { modelTier: tier, cache: false });
    } catch (e) {
      if (e && e.code === "not_granted") { this.status = "denied"; window.dispatchEvent(new Event("sr-ai")); }
      throw e;
    }
    if (!v || typeof v !== "object") throw { code: "bad_output", message: "The AI returned an unexpected format. Please try again." };
    return v;
  }
};
const aiErrorText = (e) => {
  const c = e && e.code;
  if (c === "not_granted") return "AI access was declined for this page. You can keep practicing in local mode.";
  if (c === "rate_limited") return "AI usage limit reached for now. Wait a minute, then press the button again.";
  if (c === "unavailable") return "AI is not available here. Local practice mode is used instead.";
  return (e && e.message) ? e.message : "The AI request failed. Please try again.";
};

/* ---------------- speech ---------------- */
const SPEECH = { dict: null, tts: null, target: null, owner: null };
function speak(text, lang, rate = 1) {
  text = str(text).replace(/\{([^|{}]+)\|[^{}]+\}/g, "$1").slice(0, 2000);
  if (!text) return Promise.resolve();
  if (SPEECH.tts) return SPEECH.tts.speak(text, { language: lang === "ja" ? "ja" : "en", rate });
  if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
    return new Promise((res, rej) => {
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang === "ja" ? "ja-JP" : "en-US"; u.rate = rate;
        u.onend = res; u.onerror = () => rej({ code: "browser_tts_failed", message: "Browser speech failed." });
        speechSynthesis.cancel(); speechSynthesis.speak(u);
      } catch (e) { rej({ code: "browser_tts_failed", message: "Browser speech failed." }); }
    });
  }
  return Promise.reject({ code: "unavailable", message: "Speech output is not available in this view." });
}

/* ---------------- furigana ---------------- */
const RUBY_RE = /\{([^|{}]+)\|([^{}]+)\}/g;
const plain = (s) => str(s).replace(RUBY_RE, "$1");
function Ruby({ text, show = true }) {
  const s = str(text), out = []; let last = 0, m, i = 0;
  RUBY_RE.lastIndex = 0;
  while ((m = RUBY_RE.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    out.push(show ? html`<ruby key=${i++}>${m[1]}<rt>${m[2]}</rt></ruby>` : m[1]);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return html`<span className="jp">${out}</span>`;
}

/* ---------------- context ---------------- */
const Ctx = createContext(null);
const useApp = () => useContext(Ctx);

/* ---------------- small UI ---------------- */
const Icon = ({ d, size = 18 }) => html`<svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d=${d} /></svg>`;
const IC = {
  home: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z", mic: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16", user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  brief: "M3 7h18v13H3zM8 7V4h8v3M3 12h18", chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  book: "M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zM18 20a2 2 0 0 0 2-2V6", gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  speaker: "M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13", stop: "M7 7h10v10H7z",
  plus: "M12 5v14M5 12h14", retry: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5", arrow: "M5 12h14M13 6l6 6-6 6",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  check: "M5 12l5 5L20 7", list: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01", headphones: "M3 18v-6a9 9 0 0 1 18 0v6M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z", play: "M7 5l12 7-12 7z", chat: "M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12z", x: "M6 6l12 12M18 6 6 18", copy: "M9 9h11v11H9zM5 15H4V4h11v1"
};

function Btn({ kind = "", icon, children, ...p }) {
  return html`<button type="button" className=${"btn " + kind} ...${p}>${icon ? html`<${Icon} d=${IC[icon]} size=${16} />` : null}${children}</button>`;
}
function Pill({ tone = "", children, title }) { return html`<span className=${"pill " + tone} title=${title}>${children}</span>`; }

function SpeakBtn({ text, lang, label }) {
  const { settings, toast, ttsMode } = useApp();
  const [busy, setBusy] = useState(false);
  if (ttsMode === "none") return null;
  const go = () => {
    if (busy) { try { SPEECH.tts ? SPEECH.tts.stop() : speechSynthesis.cancel(); } catch (e) {} setBusy(false); return; }
    setBusy(true);
    speak(text, lang, settings.rate).catch((e) => { if (e && e.code !== "viewer_stopped") toast(e.code === "busy" ? "Stop the microphone first, then play audio." : (e.message || "Audio could not play.")); }).finally(() => setBusy(false));
  };
  return html`<button type="button" className=${"icon-btn" + (busy ? " on" : "")} onClick=${go} aria-label=${label || "Listen"} title=${label || "Listen"}><${Icon} d=${busy ? IC.stop : IC.speaker} size=${16} /></button>`;
}

function SaveBtn({ item }) {
  const { vocab, addVocab } = useApp();
  const saved = vocab.some((v) => v.term === item.term);
  return html`<button type="button" className=${"icon-btn" + (saved ? " on" : "")} disabled=${saved} onClick=${() => addVocab(item)} title=${saved ? "Saved" : "Save to vocabulary"} aria-label=${saved ? "Saved" : "Save to vocabulary"}><${Icon} d=${saved ? IC.check : IC.star} size=${16} /></button>`;
}

function MicBtn({ onText, id }) {
  const { micMode, micState, partialText, setMicMode, toast } = useApp();
  if (micMode !== "ready") return html`<span className="muted small" title="Speech-to-text needs a Chromium browser tab or the Claude desktop app, and your permission.">${micMode === "denied" ? "Mic permission declined — type instead" : micMode === "checking" ? "Checking microphone…" : "Mic unavailable here — type instead"}</span>`;
  const mine = SPEECH.owner === id && micState === "listening";
  const click = () => {
    const d = SPEECH.dict; if (!d) return;
    if (micState === "listening") { d.stop().catch(() => {}); return; }
    SPEECH.target = onText; SPEECH.owner = id;
    d.start().catch((e) => { if (e && e.code === "not_granted") setMicMode("denied"); else if (!(e && e.code === "dismissed")) toast((e && e.message) || "Could not start the microphone."); });
  };
  return html`<span className="mic-wrap">
    <button type="button" className=${"btn " + (mine ? "rec" : "")} onClick=${click} aria-pressed=${mine}><${Icon} d=${mine ? IC.stop : IC.mic} size=${16} />${mine ? "Stop" : "Speak"}</button>
    ${mine && partialText ? html`<span className="partial">${partialText}</span>` : null}
  </span>`;
}

function ModeBadge() {
  const { aiStatus } = useApp();
  if (aiStatus === "ready") return html`<${Pill} tone="blue" title="Feedback is generated by Claude through this artifact">AI feedback on</${Pill}>`;
  if (aiStatus === "checking") return html`<${Pill} title="Waiting for the AI capability">Checking AI…</${Pill}>`;
  return html`<${Pill} tone="warn" title="Rule-based checks only. No AI grading.">Local practice mode</${Pill}>`;
}

function PageHead({ title, sub, right }) {
  return html`<header className="ph"><div><h1>${title}</h1>${sub ? html`<p className="muted">${sub}</p>` : null}</div><div className="ph-r">${right}<${ModeBadge} /></div></header>`;
}

function Bar({ value, max = 100, label }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return html`<div className="bar-row"><span className="bar-l">${label}</span><span className="bar"><span style=${{ width: pct + "%" }}></span></span><span className="bar-v">${value}/${max}</span></div>`;
}
function ScoreRing({ score }) {
  const tone = score >= 80 ? "ok" : score >= 60 ? "blue" : "bad";
  return html`<div className=${"score " + tone}><b>${score}</b><span>/100</span></div>`;
}

/* ---------------- local (rule-based) checks ---------------- */
function localChecks(text, lang) {
  const t = text.trim(), out = [];
  if (lang === "ja") {
    const len = t.replace(/\s/g, "").length;
    out.push({ ok: len >= 15, label: "Length", detail: len >= 15 ? `${len} ký tự` : `Chỉ ${len} ký tự — hãy trả lời đầy đủ hơn.` });
    const sentences = t.split(/[。！？!?\n]/).map((s) => s.trim()).filter(Boolean);
    const politeEnd = /(です|ます|ません|ました|でした|ください|ございます|いたします|存じます|でしょうか|ませんか)[。！？!?]?$/;
    const bad = sentences.filter((s) => !politeEnd.test(s));
    out.push({ ok: bad.length === 0, label: "Polite endings (です/ます)", detail: bad.length ? `Câu chưa kết thúc bằng thể lịch sự: 「${bad[0]}」` : "Mọi câu đều kết thúc ở thể lịch sự." });
    const casual = t.match(/(だよ|だね|じゃん|っす|かな[。]?$|うん|ってか)/);
    out.push({ ok: !casual, label: "No casual forms", detail: casual ? `Có cách nói thân mật: 「${casual[0]}」` : "Không phát hiện cách nói thân mật." });
  } else {
    const words = t.split(/\s+/).filter(Boolean);
    out.push({ ok: words.length >= 12, label: "Length", detail: words.length >= 12 ? `${words.length} words` : `Only ${words.length} words — give a fuller answer (aim for 2–4 sentences).` });
    const fillers = t.match(/\b(um+|uh+|erm|you know|kind of|sort of|gonna|wanna|yeah)\b/gi);
    out.push({ ok: !fillers, label: "Fillers / informal words", detail: fillers ? `Found: ${[...new Set(fillers.map((f) => f.toLowerCase()))].join(", ")}` : "None found." });
    const lowerI = /(^|\s)i(\s|'|$)/.test(t);
    out.push({ ok: !lowerI, label: "Capital “I”", detail: lowerI ? "Write “I”, not “i”." : "OK." });
    const startCap = /^[A-Z0-9"“']/.test(t);
    const endPunct = /[.!?]["”']?$/.test(t);
    out.push({ ok: startCap && endPunct, label: "Sentence form", detail: startCap && endPunct ? "Starts with a capital and ends with punctuation." : "Start with a capital letter and end with . ? or ! (ignore if you dictated)." });
  }
  return out;
}
const normVi = (s) => str(s).toLowerCase().replace(/[.,;:!?()「」"“”]/g, " ").replace(/\s+/g, " ");
function keyCoverage(text, keys) {
  const t = normVi(text);
  return arr(keys).map((k) => ({ key: k.split("|")[0], hit: k.split("|").some((alt) => t.includes(normVi(alt).trim())) }));
}

/* ---------------- prompts ---------------- */
function langName(l) { return l === "ja" ? "Japanese" : "English"; }
function turnPrompt(sess, answer, attempts, settings) {
  const L = langName(sess.lang), F = settings.feedbackLang === "en" ? "English" : "Vietnamese";
  const level = sess.lang === "ja" ? `JLPT ${settings.jpLevel} business Japanese` : `CEFR ${settings.enLevel} business English`;
  const beats = sess.beats.map((b, i) => `${i + 1}. ${b}`).join("\n");
  const hist = sess.messages.map((m) => `${m.role === "partner" ? "Partner" : "Learner"}: ${m.text}`).join("\n");
  const prev = attempts.length ? `\nPREVIOUS ATTEMPTS AT THIS SAME TURN:\n${attempts.map((a, i) => `#${i + 1}: ${a.text}`).join("\n")}\nIn "verdict", say briefly whether this attempt improved on the last one and what still needs work.` : "";
  const smalltalk = sess.kind === "smalltalk" ? `\nThis is casual small talk between coworkers. For "tone", reward friendly, natural, appropriately polite chat${sess.lang === "ja" ? " (friendly です/ます is ideal with a coworker; overly stiff keigo or rude plain forms lose points)" : " (relaxed but polite; overly formal language loses a few points)"}. Also reward answers that add a detail and ask something back.` : "";
  const interview = sess.kind === "interview" ? "\nThis is a job interview. Under relevance, also judge answer structure (STAR: situation, task, action, result) and fit for the role. A follow-up question is allowed when the answer lacks concrete detail." : "";
  const ja = sess.lang === "ja";
  return `You are SpeakReady AI: a precise, encouraging workplace ${L} coach who also plays the conversation partner.
SCENARIO: ${sess.title}. ${sess.desc}
PARTNER (you): ${sess.partner}
LEARNER: ${sess.user}
LEARNER GOAL: ${sess.goal}
PRACTICE LANGUAGE: ${L}, target level ${level}. Write all explanations in ${F}.${interview}${smalltalk}
PLANNED PARTNER LINES (follow loosely, in order; the latest partner line is beat ${sess.beat + 1} of ${sess.beats.length}):
${beats}
CONVERSATION SO FAR:
${hist}
LEARNER'S ANSWER TO THE LATEST PARTNER LINE (may come from speech recognition; ignore missing punctuation and obvious recognition slips):
"""${answer}"""${prev}

INSTRUCTIONS
1. Evaluate only the learner's answer, in context of the conversation. Never invent errors. If the answer is already correct and natural, return an empty "corrections" list and say so.
2. Rubric: grammar 0-40 (accuracy${ja ? ", particles, conjugation, correct keigo (sonkeigo/kenjougo/teineigo)" : ", tense, articles, word choice"}); relevance 0-30 (answers the latest partner line and moves the goal forward); tone 0-30 (professional, polite, natural for this workplace situation).
${sess.openEnded ? `3. Write the partner's next line in ${L}: react naturally to what the learner said, share a small detail about yourself, and ask a follow-up question so the chat keeps going. Use the planned lines only as topic ideas. Do not end the chat unless the learner says goodbye; then say a friendly goodbye and set "end": true. Set "advance": true.` : `3. Write the partner's next line in ${L}, reacting to what the learner actually meant. If the answer was off-topic, unclear or incomplete, ask a natural clarifying/follow-up question and set "advance": false. Otherwise move to the next planned line (adapted to context) and set "advance": true. If the last planned line has been answered, close the conversation politely and set "end": true.`}
Return ONLY one JSON object, no markdown:
{"grammar":0,"relevance":0,"tone":0,
"verdict":"one sentence in ${F}",
"corrections":[{"original":"exact fragment from the learner","corrected":"fixed fragment","explanation":"why, in ${F}"}],
"natural":"the learner's answer as a fluent native speaker would say it in this situation, same meaning",${ja ? '\n"natural_furigana":"identical to natural, but every word containing kanji written as {漢字|よみ}",' : ""}
"professional":["a more formal/professional alternative","a concise alternative"],
"explanation":"2-4 sentences in ${F} about the single most important improvement",
"expressions":[{"term":"useful ${L} expression used in your suggestions","reading":"${ja ? "hiragana reading" : ""}","meaning":"meaning in ${F}"}],
"next_reply":"partner's next line in ${L}",
"advance":true,
"end":false}`;
}
function debriefPrompt(sess, settings) {
  const L = langName(sess.lang), F = settings.feedbackLang === "en" ? "English" : "Vietnamese";
  const conv = sess.messages.map((m) => `${m.role === "partner" ? "Partner" : "Learner"}: ${m.text}`).join("\n");
  const nat = sess.turns.filter((t) => t.natural).map((t, i) => `${i + 1}. learner: ${t.answer} | natural: ${t.natural}`).join("\n");
  return `You are a workplace ${L} coach. Give the learner a short debrief of this whole ${sess.kind === "smalltalk" ? "small-talk chat" : "practice session"}.
Scenario: ${sess.title}. Learner goal: ${sess.goal}
Conversation:
${conv}
Natural versions already shown to the learner:
${nat || "(none)"}
Return ONLY JSON, all explanations in ${F}:
{"summary":"2-3 sentences on how it went overall","strengths":["1-3 specific things done well"],"improve":["2-3 concrete things to work on next time"],"expressions":[{"term":"5 useful ${L} expressions for this kind of conversation","reading":"${sess.lang === "ja" ? "hiragana reading" : ""}","meaning":"meaning in ${F}"}],"grammar":[{"pattern":"1-3 grammar points this learner should review, based on their mistakes","explanation":"short explanation with an example"}]}`;
}
function hintPrompt(sess, settings) {
  const L = langName(sess.lang), F = settings.feedbackLang === "en" ? "English" : "Vietnamese";
  const hist = sess.messages.map((m) => `${m.role === "partner" ? "Partner" : "Learner"}: ${m.text}`).join("\n");
  return `Workplace ${L} role-play. Scenario: ${sess.title}. Learner role: ${sess.user}. Goal: ${sess.goal}.
Conversation:
${hist}
Help the learner answer the latest partner line. Return ONLY JSON:
{"tips":"2-3 short tips in ${F} on what to include","sample":"one model answer in ${L}, 2-4 sentences, professional"}`;
}
function customScenarioPrompt(desc, lang) {
  return `Design a workplace ${langName(lang)} speaking role-play from this learner request: """${desc}"""
Return ONLY JSON: {"title":"short English title","desc":"one-sentence English description","partner":"who the AI plays","user":"who the learner plays","goal":"learner's communication goal","beats":["4 partner lines in ${langName(lang)}, in order, each a natural thing that person would say; the first opens the conversation"]}`;
}
function translationPrompt(ex, answer, attempts, settings) {
  const F = settings.feedbackLang === "en" ? "English" : "Vietnamese";
  const prev = attempts.length ? `\nPrevious attempts:\n${attempts.map((a, i) => `#${i + 1}: ${a.text}`).join("\n")}\nMention in verdict whether this attempt improved.` : "";
  return `You are an expert Japanese→Vietnamese IT translator and JLPT N1 instructor training a bridge SE.
SOURCE (Japanese requirement): ${plain(ex.fu)}
ONE ACCEPTABLE REFERENCE TRANSLATION: ${ex.vi}
LEARNER'S VIETNAMESE TRANSLATION: """${answer}"""${prev}
Judge meaning, not word-for-word similarity to the reference. Accept any correct Vietnamese. Never invent problems.
Rubric: accuracy 0-50 (meaning, conditions, numbers, modality such as obligation/prohibition), completeness 0-25 (nothing omitted or added), terminology 0-15 (correct IT terms), fluency 0-10 (natural Vietnamese for a spec document).
Return ONLY JSON, explanations in ${F}:
{"accuracy":0,"completeness":0,"terminology":0,"fluency":0,
"verdict":"one sentence",
"issues":[{"type":"mistranslation|omission|addition|terminology|style","source_part":"Japanese fragment","learner_part":"learner's fragment or empty","fix":"better Vietnamese","explanation":"why"}],
"improved":"the learner's translation, minimally corrected into a fully accurate natural version",
"grammar":[{"pattern":"N2/N1 grammar in the source","level":"N2 or N1","meaning":"meaning","note":"how it affects the translation"}],
"terms":[{"term":"IT term from the source","reading":"hiragana","meaning":"Vietnamese meaning"}],
"questions":[{"ja":"a clarification question a bridge SE should ask the Japanese client about this requirement, polite business Japanese","vi":"Vietnamese meaning"}]}`;
}
const GEN_LENGTHS = {
  short: { label: "Short", hint: "1 sentence", spec: "exactly ONE sentence (40–90 Japanese characters)", keys: "4-5" },
  medium: { label: "Medium", hint: "2–3 sentences", spec: "a short passage of 2–3 connected sentences (120–220 Japanese characters)", keys: "5-6" },
  long: { label: "Long", hint: "4–6 sentences", spec: "a paragraph of 4–6 connected sentences (250–450 Japanese characters), like one full section of the document", keys: "6-8" }
};
const GEN_DOCS = ["要件定義書 (requirements definition)", "基本設計書 (basic design document)", "詳細設計書 (detailed design document)", "テスト仕様書 (test specification)", "障害報告書 (incident report)", "顧客からの仕様確認メール (client email about the spec)", "議事録 (meeting minutes)", "運用手順書 (operations manual)", "見積・提案書 (estimate / proposal)", "変更依頼書 (change request)"];
const GEN_TOPICS = ["user authentication and password policy", "CSV import with validation errors", "nightly batch processing", "audit log retention", "role-based access control", "payment API integration and timeouts", "data migration from a legacy system", "search performance and paging", "email notification rules", "report (帳票) output to PDF", "session timeout handling", "file upload size limits", "inventory stock synchronization", "backup and disaster recovery", "multi-language (i18n) support", "approval workflow", "API rate limiting", "personal data masking", "release and rollback procedure", "monitoring and alert thresholds", "mobile app push notifications", "master data maintenance screen", "error message design", "load testing criteria"];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function genExercisePrompt(level, topic, length, doc) {
  const L = GEN_LENGTHS[length] || GEN_LENGTHS.short;
  return `Create a realistic Japanese IT text excerpt from a ${doc}, at JLPT ${level} difficulty${topic ? `, about: ${topic}` : ""}.
Length: ${L.spec}. It must read like real work documentation from a Japanese client or SIer, with concrete conditions, numbers or constraints where natural.
Use ${length === "short" ? "at least one" : "two to four different"} grammar pattern(s) typical of ${level} business/technical writing${level === "N1" ? " (e.g. 〜に先立ち, 〜をもって, 〜如何を問わず, 〜を踏まえ, 〜ものとする)" : level === "N2" ? " (e.g. 〜に伴い, 〜にもかかわらず, 〜ことのないよう, 〜次第, 〜にて)" : ""}.
Return ONLY JSON:
{"jp":"the Japanese text","fu":"the same text with every word containing kanji written as {漢字|よみ}","vi":"accurate natural Vietnamese translation","keys":["${L.keys} short Vietnamese key phrases a correct translation must contain; use | between acceptable alternatives"],"grammar":[{"pattern":"","level":"","meaning":"Vietnamese meaning"}],"terms":[{"term":"","reading":"hiragana","meaning":"Vietnamese meaning"}],"topic":"2-4 word English topic"}`;
}
function grammarCheckPrompt(g, sentence, settings) {
  const F = settings.feedbackLang === "en" ? "English" : "Vietnamese";
  return `A learner practicing the Japanese grammar pattern 「${g.p}」 (${g.lv}, meaning: ${g.m}) in an IT workplace context wrote:
"""${sentence}"""
Check whether the pattern is used correctly and naturally. Never invent errors. Return ONLY JSON, explanations in ${F}:
{"correct":true,"score":0,"corrected":"corrected natural sentence (same as input if already correct)","corrected_furigana":"corrected sentence with {漢字|よみ} for kanji words","explanation":"2-3 sentences","better_example":"one more natural IT-context example sentence using the pattern"}`;
}

/* ---------------- normalizers ---------------- */
function normTurn(v) {
  const g = clamp(v.grammar, 0, 40), r = clamp(v.relevance, 0, 30), t = clamp(v.tone, 0, 30);
  return {
    grammar: g, relevance: r, tone: t, score: g + r + t,
    verdict: str(v.verdict), explanation: str(v.explanation), natural: str(v.natural),
    natural_furigana: plain(v.natural_furigana) === str(v.natural) ? str(v.natural_furigana) : "",
    corrections: arr(v.corrections).filter((c) => c && (c.original || c.corrected)).map((c) => ({ original: str(c.original), corrected: str(c.corrected), explanation: str(c.explanation) })),
    professional: arr(v.professional).map(str).filter(Boolean).slice(0, 3),
    expressions: arr(v.expressions).filter((e) => e && e.term).map((e) => ({ term: str(e.term), reading: str(e.reading), meaning: str(e.meaning) })).slice(0, 5),
    next_reply: str(v.next_reply), advance: v.advance !== false, end: !!v.end
  };
}
function normTrans(v) {
  const a = clamp(v.accuracy, 0, 50), c = clamp(v.completeness, 0, 25), t = clamp(v.terminology, 0, 15), f = clamp(v.fluency, 0, 10);
  return {
    accuracy: a, completeness: c, terminology: t, fluency: f, score: a + c + t + f,
    verdict: str(v.verdict), improved: str(v.improved),
    issues: arr(v.issues).filter(Boolean).map((i) => ({ type: str(i.type), source_part: str(i.source_part), learner_part: str(i.learner_part), fix: str(i.fix), explanation: str(i.explanation) })),
    grammar: arr(v.grammar).filter((g) => g && g.pattern).map((g) => ({ pattern: str(g.pattern), level: str(g.level), meaning: str(g.meaning), note: str(g.note) })),
    terms: arr(v.terms).filter((x) => x && x.term).map((x) => ({ term: str(x.term), reading: str(x.reading), meaning: str(x.meaning) })),
    questions: arr(v.questions).filter((q) => q && q.ja).map((q) => ({ ja: str(q.ja), vi: str(q.vi) })).slice(0, 4)
  };
}

/* ======================================================================
   Conversation engine (speaking, scenarios, interviews, clarification)
   ====================================================================== */
function newSession(src, lang, module, kind = "roleplay", extra = {}) {
  const beats = (lang === "ja" ? src.ja : src.en) || src.beats || [];
  return {
    id: uid(), module, kind, srcId: src.id, title: src.title, desc: src.desc || "", partner: src.partner, user: src.user, goal: src.goal,
    lang, beats, phrases: (lang === "ja" ? src.phrases_ja : src.phrases_en) || src.phrases || [], beat: 0,
    messages: [{ role: "partner", text: beats[0] }], attempts: [], turns: [], startedAt: Date.now(), finished: false, ...extra
  };
}

function Conversation({ sess, setSess, onExit }) {
  const app = useApp();
  const { settings, aiStatus, toast, saveHistory } = app;
  const [draft, setDraft] = useState(() => (window.__srDrafts && window.__srDrafts["conv-" + sess.id]) || "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [hint, setHint] = useState(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const taRef = useRef(null);
  const endRef = useRef(null);
  useEffect(() => { window.__srDrafts = { ...(window.__srDrafts || {}), ["conv-" + sess.id]: draft }; }, [draft]);
  useEffect(() => { endRef.current && endRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [sess.messages.length, sess.attempts.length]);

  const last = sess.attempts[sess.attempts.length - 1];
  const partnerLine = [...sess.messages].reverse().find((m) => m.role === "partner");
  const appendSpeech = useCallback((t) => setDraft((d) => (d ? d.trimEnd() + " " : "") + t), []);

  async function check() {
    const answer = draft.trim();
    if (!answer || busy) return;
    setErr(""); setBusy(true); setHint(null);
    let attempt;
    if (AI.sample && aiStatus === "ready") {
      try {
        const v = await AI.json(turnPrompt(sess, answer, sess.attempts, settings));
        attempt = { text: answer, mode: "ai", fb: normTurn(v), at: Date.now() };
      } catch (e) {
        setErr(aiErrorText(e));
        if (e && (e.code === "rate_limited" || e.code === "bad_output")) { setBusy(false); return; }
        attempt = { text: answer, mode: "local", checks: localChecks(answer, sess.lang), at: Date.now() };
      }
    } else {
      attempt = { text: answer, mode: "local", checks: localChecks(answer, sess.lang), at: Date.now() };
    }
    setSess({ ...sess, attempts: [...sess.attempts, attempt] });
    setDraft("");
    setRetrying(false);
    setBusy(false);
  }

  function retry(prefill) {
    setDraft(prefill || "");
    setRetrying(true); setErr("");
    setTimeout(() => taRef.current && taRef.current.focus(), 30);
  }

  function nextPartnerLine(fb) {
    if (sess.openEnded && fb && fb.next_reply) return { text: fb.next_reply, beat: Math.min(sess.beat + 1, sess.beats.length - 1), finished: !!fb.end };
    if (fb && fb.next_reply) {
      const beat = fb.advance ? Math.min(sess.beat + 1, sess.beats.length - 1) : sess.beat;
      const finished = fb.end || (fb.advance && sess.beat + 1 >= sess.beats.length);
      return { text: fb.next_reply, beat, finished };
    }
    const nb = sess.beat + 1;
    if (nb >= sess.beats.length) return { text: null, beat: sess.beat, finished: true };
    return { text: sess.beats[nb], beat: nb, finished: false };
  }

  function makeTurn(s) {
    const a = s.attempts; if (!a.length) return null;
    const scored = a.filter((x) => x.fb);
    return {
      partner: partnerLine ? partnerLine.text : "", answer: a[a.length - 1].text,
      attempts: a.map((x) => ({ text: x.text, score: x.fb ? x.fb.score : null, mode: x.mode })),
      firstScore: scored.length ? scored[0].fb.score : null, finalScore: scored.length ? scored[scored.length - 1].fb.score : null,
      natural: a[a.length - 1].fb ? a[a.length - 1].fb.natural : "",
      corrections: a[a.length - 1].fb ? a[a.length - 1].fb.corrections : []
    };
  }

  // After each answered turn: first-try corrections and weak answers go to Review › Mistakes; all corrections and expressions go to the notebook.
  function recordTurn(attempts, partnerText) {
    const scored = attempts.filter((a) => a.fb); if (!scored.length) return { m: 0, n: 0 };
    const first = scored[0], fin = attempts[attempts.length - 1];
    const items = first.fb.corrections.map((c) => ({ type: "conversation", ...c, context: partnerText, lang: sess.lang, natural: fin.fb ? fin.fb.natural : first.fb.natural, source: sess.title }));
    if (fin.fb && fin.fb.score < settings.passScore && fin.fb.natural && normCmp(fin.fb.natural) !== normCmp(fin.text))
      items.push({ type: "conversation", original: fin.text, corrected: fin.fb.natural, explanation: fin.fb.explanation || fin.fb.verdict, context: partnerText, lang: sess.lang, source: sess.title });
    app.recordCorrections(items);
    const notes = [];
    scored.forEach((a) => {
      a.fb.corrections.forEach((c) => notes.push({ type: "lesson", title: c.corrected, wrong: c.original, meaning: c.corrected, detail: c.explanation, example: partnerText, source: sess.title }));
      a.fb.expressions.forEach((e) => notes.push({ type: "expression", title: e.term, reading: e.reading, meaning: e.meaning, example: partnerText, source: sess.title }));
    });
    app.addNotes(notes);
    return { m: items.length, n: notes.length };
  }
  const addLearned = (r) => { const l = sess.learned || { m: 0, n: 0 }; return { m: l.m + r.m, n: l.n + r.n }; };

  function cont() {
    if (!last) return;
    const turn = makeTurn(sess);
    const learned = addLearned(recordTurn(sess.attempts, partnerLine ? partnerLine.text : ""));
    const nx = nextPartnerLine(last.fb);
    const messages = [...sess.messages, { role: "user", text: last.text }];
    if (nx.text) messages.push({ role: "partner", text: nx.text });
    const ns = { ...sess, messages, turns: [...sess.turns, turn], attempts: [], beat: nx.beat, finished: nx.finished, learned };
    setSess(ns); setRetrying(false); setHint(null);
    if (nx.text && settings.autoSpeak) speak(nx.text, sess.lang, settings.rate).catch(() => {});
    setTimeout(() => taRef.current && taRef.current.focus(), 30);
  }

  function finish() {
    const turns = [...sess.turns]; const pending = makeTurn(sess); if (pending) turns.push(pending);
    if (!turns.length) { onExit(); return; }
    const learned = pending ? addLearned(recordTurn(sess.attempts, partnerLine ? partnerLine.text : "")) : sess.learned || { m: 0, n: 0 };
    const finals = turns.map((t) => t.finalScore).filter((x) => x != null);
    const imps = turns.filter((t) => t.attempts.filter((a) => a.score != null).length >= 2).map((t) => t.finalScore - t.firstScore);
    const modes = new Set(turns.flatMap((t) => t.attempts.map((a) => a.mode)));
    saveHistory({
      id: sess.id, kind: "conversation", module: sess.module, title: sess.title, lang: sess.lang, startedAt: sess.startedAt, endedAt: Date.now(),
      turns, avgScore: finals.length ? Math.round(finals.reduce((a, b) => a + b, 0) / finals.length) : null,
      improvement: imps.length ? Math.round(imps.reduce((a, b) => a + b, 0) / imps.length) : null,
      retries: turns.reduce((n, t) => n + Math.max(0, t.attempts.length - 1), 0),
      mode: modes.size > 1 ? "mixed" : [...modes][0] || "local"
    });
    const messages = pending ? [...sess.messages, { role: "user", text: sess.attempts[sess.attempts.length - 1].text }] : sess.messages;
    setSess({ ...sess, messages, turns, attempts: [], ended: true, learned });
    setConfirmEnd(false);
  }

  async function getHint() {
    if (!AI.sample) return;
    setBusy(true); setErr("");
    try { const v = await AI.json(hintPrompt(sess, settings), { tier: "quick" }); setHint({ tips: str(v.tips), sample: str(v.sample) }); }
    catch (e) { setErr(aiErrorText(e)); }
    setBusy(false);
  }

  const keyDown = (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); check(); } };
  const ja = sess.lang === "ja";
  if (sess.ended) return html`<${SessionSummary} sess=${sess} setSess=${setSess} onExit=${onExit} />`;

  return html`<div className="conv">
    <div className="conv-head card">
      <div>
        <div className="row gap8 wrap"><${Pill}>${ja ? "日本語" : "English"}</${Pill}><${Pill}>${sess.kind === "interview" ? "Interview" : sess.kind === "clarify" ? "Requirements clarification" : sess.kind === "smalltalk" ? "Small talk" : "Role-play"}</${Pill}><${ModeBadge} /><span className="muted small">${sess.openEnded ? `Turn ${sess.turns.length + 1}${sess.learned && (sess.learned.m || sess.learned.n) ? ` · ${sess.learned.n} notes, ${sess.learned.m} review items so far` : ""}` : `Line ${Math.min(sess.beat + 1, sess.beats.length)} of ${sess.beats.length} planned`}</span></div>
        <h2>${sess.title}</h2>
        <p className="muted small"><b>You:</b> ${sess.user} · <b>Partner:</b> ${sess.partner}</p>
        <p className="small"><b>Goal:</b> ${sess.goal}</p>
        ${sess.context ? html`<div className="ctx small"><b>Requirement under discussion:</b> <${Ruby} text=${sess.context} show=${settings.furigana} /></div>` : null}
      </div>
      <div className="col gap8 end">
        ${confirmEnd ? html`<div className="confirm small">End and see your summary?
            <div className="row gap8"><${Btn} kind="primary sm" onClick=${finish}>Save & see summary</${Btn}><${Btn} kind="sm" onClick=${() => setConfirmEnd(false)}>Keep going</${Btn}></div>
            <button type="button" className="link small danger" onClick=${onExit}>Discard without saving</button></div>`
          : html`<${Btn} kind="sm" onClick=${() => setConfirmEnd(true)}>End session</${Btn}>`}
      </div>
    </div>

    <div className="conv-body">
      <div className="thread card">
        ${sess.messages.map((m, i) => html`<div key=${i} className=${"msg " + m.role}>
          <div className="who">${m.role === "partner" ? sess.partner.split(" (")[0] : "You"}</div>
          <div className="bubble">${m.text}${m.role === "partner" ? html`<${SpeakBtn} text=${m.text} lang=${sess.lang} />` : null}</div>
        </div>`)}
        ${sess.finished && !sess.attempts.length ? html`<div className="note">The planned conversation is complete. Press <b>End session</b> to save it and see what you learned.</div>` : null}

        ${sess.attempts.length ? html`<div className="attempts">
          ${sess.attempts.length > 1 ? html`<div className="att-trail small">${sess.attempts.map((a, i) => html`<span key=${i} className="chip">Attempt ${i + 1}: ${a.fb ? a.fb.score : "local"}</span>`)}</div>` : null}
          <div className="msg user draft"><div className="who">Your answer · attempt ${sess.attempts.length}</div><div className="bubble">${last.text}</div></div>
          <${Feedback} a=${last} prev=${sess.attempts[sess.attempts.length - 2]} lang=${sess.lang} />
          ${!retrying ? html`<div className="row gap8 wrap actions">
            <${Btn} kind="primary" icon="arrow" onClick=${cont}>${sess.finished && !last.fb ? "Save answer" : "Continue conversation"}</${Btn}>
            <${Btn} icon="retry" onClick=${() => retry("")}>Retry this answer</${Btn}>
            <${Btn} onClick=${() => retry(last.text)}>Edit my answer</${Btn}>
            ${last.fb && last.fb.natural ? html`<${Btn} onClick=${() => retry(last.fb.natural)}>Practice the natural version</${Btn}>` : null}
          </div>` : null}
        </div>` : null}
        <div ref=${endRef}></div>
      </div>

      <aside className="side-help">
        <div className="card">
          <h3>Useful phrases</h3>
          <p className="muted tiny">Static reference phrases for this situation.</p>
          <ul className="phr">${sess.phrases.map((p, i) => html`<li key=${i}><span>${p}</span><span className="row"><${SpeakBtn} text=${p} lang=${sess.lang} /><${SaveBtn} item=${{ term: p, reading: "", meaning: "", lang: sess.lang, tag: "expression", source: sess.title }} /></span></li>`)}</ul>
        </div>
        ${aiStatus === "ready" ? html`<div className="card">
          <h3>Need a hint?</h3>
          <${Btn} kind="sm" onClick=${getHint} disabled=${busy}>Suggest how to answer</${Btn}>
          ${hint ? html`<p className="small">${hint.tips}</p><div className="sample">${hint.sample} <${SpeakBtn} text=${hint.sample} lang=${sess.lang} /></div>` : null}
        </div>` : null}
      </aside>
    </div>

    ${!sess.attempts.length || retrying ? html`<div className="composer card">
      <label htmlFor=${"ans-" + sess.id} className="small b">${retrying ? `Retry · attempt ${sess.attempts.length + 1}` : "Your answer"} ${ja ? "(日本語で)" : "(in English)"}</label>
      <textarea id=${"ans-" + sess.id} ref=${taRef} rows="3" value=${draft} onChange=${(e) => setDraft(e.target.value)} onKeyDown=${keyDown} placeholder=${ja ? "ここに回答を入力、または「Speak」を押して話してください" : "Type your answer, or press Speak and talk"}></textarea>
      ${err ? html`<p className="err small">${err}</p>` : null}
      <div className="row gap8 wrap between">
        <div className="row gap8 wrap"><${MicBtn} onText=${appendSpeech} id=${"conv-" + sess.id} />${draft ? html`<${Btn} kind="ghost sm" onClick=${() => setDraft("")}>Clear</${Btn}>` : null}${retrying ? html`<${Btn} kind="ghost sm" onClick=${() => { setRetrying(false); setDraft(""); }}>Cancel retry</${Btn}>` : null}</div>
        <div className="row gap8"><span className="muted tiny">Ctrl/⌘ + Enter</span><${Btn} kind="primary" onClick=${check} disabled=${!draft.trim() || busy}>${busy ? "Checking…" : "Check my answer"}</${Btn}></div>
      </div>
    </div>` : err ? html`<p className="err small">${err}</p>` : null}
  </div>`;
}

function SessionSummary({ sess, setSess, onExit }) {
  const app = useApp(); const { settings, aiStatus, go } = app;
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const turns = sess.turns, finals = turns.map((t) => t.finalScore).filter((x) => x != null);
  const avg = finals.length ? Math.round(finals.reduce((a, b) => a + b, 0) / finals.length) : null;
  const retries = turns.reduce((n, t) => n + Math.max(0, t.attempts.length - 1), 0);
  const learned = sess.learned || { m: 0, n: 0 };
  async function debrief() {
    setBusy(true); setErr("");
    try {
      const v = await AI.json(debriefPrompt(sess, settings));
      const d = { summary: str(v.summary), strengths: arr(v.strengths).map(str).filter(Boolean), improve: arr(v.improve).map(str).filter(Boolean),
        expressions: arr(v.expressions).filter((e) => e && e.term).map((e) => ({ term: str(e.term), reading: str(e.reading), meaning: str(e.meaning) })).slice(0, 6),
        grammar: arr(v.grammar).filter((g) => g && g.pattern).map((g) => ({ pattern: str(g.pattern), explanation: str(g.explanation) })).slice(0, 3) };
      app.addNotes([...d.expressions.map((e) => ({ type: "expression", title: e.term, reading: e.reading, meaning: e.meaning, source: sess.title + " · debrief" })),
        ...d.grammar.map((g) => ({ type: "grammar", title: g.pattern, meaning: g.explanation, source: sess.title + " · debrief" }))]);
      setSess({ ...sess, debrief: d, learned: { m: learned.m, n: learned.n + d.expressions.length + d.grammar.length } });
    } catch (e) { setErr(aiErrorText(e)); }
    setBusy(false);
  }
  useEffect(() => { if (!sess.debrief && aiStatus === "ready" && finals.length) debrief(); }, []);
  const again = () => setSess({ ...sess, id: uid(), messages: [{ role: "partner", text: sess.beats[0] }], attempts: [], turns: [], beat: 0, finished: false, ended: false, debrief: null, learned: { m: 0, n: 0 }, startedAt: Date.now() });
  const d = sess.debrief, ja = sess.lang === "ja";
  return html`<div className="col gap8">
    <div className="card">
      <div className="row between wrap gap8"><div><div className="muted tiny">Session summary</div><h2>${sess.title}</h2>
        <p className="muted small">${turns.length} answer${turns.length === 1 ? "" : "s"} · ${retries} retr${retries === 1 ? "y" : "ies"} · saved to Progress</p></div>${avg != null ? html`<${ScoreRing} score=${avg} />` : null}</div>
      <div className="learned-box"><b>Added to Review:</b> ${learned.m} item${learned.m === 1 ? "" : "s"} to practice in Mistakes · ${learned.n} item${learned.n === 1 ? "" : "s"} in your knowledge notebook. <button type="button" className="link small" onClick=${() => go("review")}>Open Review</button></div>
      <div className="row gap8 wrap mt8"><${Btn} kind="primary" onClick=${onExit}>Done</${Btn}><${Btn} icon="retry" onClick=${again}>Practice this again</${Btn}></div>
    </div>
    <div className="card">
      <div className="row between wrap"><h3>Coach's debrief</h3>${aiStatus !== "ready" ? html`<${Pill} tone="warn">Needs AI</${Pill}>` : null}</div>
      ${d ? html`<div className="col gap8"><p>${d.summary}</p>
          ${d.strengths.length ? html`<div><h4>Done well</h4><ul className="plain">${d.strengths.map((x, i) => html`<li key=${i}>✓ ${x}</li>`)}</ul></div>` : null}
          ${d.improve.length ? html`<div><h4>Work on next time</h4><ul className="plain">${d.improve.map((x, i) => html`<li key=${i}>→ ${x}</li>`)}</ul></div>` : null}
          ${d.grammar.length ? html`<div><h4>Grammar to review</h4><ul className="alts">${d.grammar.map((g, i) => html`<li key=${i}><span><b className=${ja ? "jp" : ""}>${g.pattern}</b><div className="muted small">${g.explanation}</div></span></li>`)}</ul></div>` : null}
          ${d.expressions.length ? html`<div><h4>Expressions for next time</h4><ul className="alts">${d.expressions.map((e, i) => html`<li key=${i}><span><b className=${ja ? "jp" : ""}>${e.term}</b>${e.reading ? html` <span className="muted">(${e.reading})</span>` : null} — ${e.meaning}</span><span className="row"><${SpeakBtn} text=${e.term} lang=${sess.lang} /><${SaveBtn} item=${{ ...e, lang: sess.lang, tag: "expression", source: sess.title }} /></span></li>`)}</ul></div>` : null}
          <p className="muted tiny">These expressions and grammar points were also added to your notebook.</p></div>`
        : busy ? html`<p className="muted small">Writing your debrief…</p>`
        : aiStatus === "ready" ? html`<div>${err ? html`<p className="err small">${err}</p>` : null}<${Btn} kind="sm" onClick=${debrief} disabled=${!finals.length}>${finals.length ? "Get debrief" : "No AI-checked answers to review"}</${Btn}></div>`
        : html`<p className="muted small">An AI debrief (strengths, what to improve, expressions, grammar) needs AI. Below are your answers with the reference phrases.</p>`}
    </div>
    <div className="card"><h3>Your answers</h3>
      ${turns.map((t, i) => html`<div key=${i} className="sum-turn">
        <div className="muted small">${t.partner}</div>
        <div>${t.answer} ${t.finalScore != null ? html`<span className="pill sm">${t.finalScore}</span>` : null}</div>
        ${t.natural ? html`<div className="sample small">${t.natural}<${SpeakBtn} text=${t.natural} lang=${sess.lang} /></div>` : null}
        ${t.corrections && t.corrections.length ? html`<ul className="corr">${t.corrections.map((c, k) => html`<li key=${k}><s>${c.original}</s> → <b>${c.corrected}</b> <span className="muted small">${c.explanation}</span></li>`)}</ul>` : null}
      </div>`)}
      ${!d && aiStatus !== "ready" && sess.phrases.length ? html`<div><h4>Reference phrases</h4><ul className="alts">${sess.phrases.map((p, i) => html`<li key=${i}><span>${p}</span><span className="row"><${SpeakBtn} text=${p} lang=${sess.lang} /><${SaveBtn} item=${{ term: p, reading: "", meaning: "", lang: sess.lang, tag: "expression", source: sess.title }} /></span></li>`)}</ul></div>` : null}
    </div>
  </div>`;
}

function Feedback({ a, prev, lang }) {
  const { settings } = useApp();
  if (a.mode === "local") {
    return html`<div className="fb card soft">
      <div className="row between wrap"><h3>Local checks</h3><${Pill} tone="warn">Rule-based · not AI</${Pill}></div>
      <p className="muted small">AI feedback is unavailable, so only simple rules ran. They cannot judge grammar, meaning or naturalness, and no score is given.</p>
      <ul className="checks">${a.checks.map((c, i) => html`<li key=${i} className=${c.ok ? "ok" : "bad"}><${Icon} d=${c.ok ? IC.check : IC.x} size=${15} /><span><b>${c.label}</b> — ${c.detail}</span></li>`)}</ul>
    </div>`;
  }
  const f = a.fb, ja = lang === "ja";
  const delta = prev && prev.fb ? f.score - prev.fb.score : null;
  return html`<div className="fb card">
    <div className="fb-top">
      <${ScoreRing} score=${f.score} />
      <div className="grow">
        <p className="verdict">${f.verdict}${delta != null ? html`<span className=${"delta " + (delta >= 0 ? "up" : "down")}>${delta >= 0 ? "+" : ""}${delta} vs last attempt</span>` : null}</p>
        <${Bar} label="Grammar" value=${f.grammar} max=${40} />
        <${Bar} label="Relevance" value=${f.relevance} max=${30} />
        <${Bar} label="Tone" value=${f.tone} max=${30} />
      </div>
    </div>
    <div className="fb-sec">
      <h4>Grammar corrections</h4>
      ${f.corrections.length ? html`<ul className="corr">${f.corrections.map((c, i) => html`<li key=${i}><div><s>${c.original}</s> → <b>${c.corrected}</b></div><div className="muted small">${c.explanation}</div></li>`)}</ul>` : html`<p className="ok-t small">No grammar errors found.</p>`}
    </div>
    ${f.natural ? html`<div className="fb-sec"><h4>Natural expression</h4><div className="sample">${ja && f.natural_furigana ? html`<${Ruby} text=${f.natural_furigana} show=${settings.furigana} />` : f.natural} <${SpeakBtn} text=${f.natural} lang=${lang} /></div></div>` : null}
    ${f.professional.length ? html`<div className="fb-sec"><h4>Professional alternatives</h4><ul className="alts">${f.professional.map((p, i) => html`<li key=${i}><span>${p}</span><span className="row"><${SpeakBtn} text=${p} lang=${lang} /><${SaveBtn} item=${{ term: p, reading: "", meaning: "", lang, tag: "expression", source: "Feedback" }} /></span></li>`)}</ul></div>` : null}
    ${f.explanation ? html`<div className="fb-sec"><h4>${settings.feedbackLang === "en" ? "Explanation" : "Giải thích"}</h4><p className="small">${f.explanation}</p></div>` : null}
    ${f.expressions.length ? html`<div className="fb-sec"><h4>Expressions to save</h4><ul className="alts">${f.expressions.map((e, i) => html`<li key=${i}><span><b>${e.term}</b>${e.reading ? html`<span className="muted">(${e.reading})</span>` : null} — ${e.meaning}</span><span className="row"><${SpeakBtn} text=${e.term} lang=${lang} /><${SaveBtn} item=${{ ...e, lang, tag: "expression", source: "Feedback" }} /></span></li>`)}</ul></div>` : null}
  </div>`;
}

/* ---------------- pickers ---------------- */
function LangToggle({ value, onChange }) {
  return html`<div className="seg" role="group" aria-label="Practice language">
    <button type="button" className=${value === "en" ? "on" : ""} onClick=${() => onChange("en")}>English</button>
    <button type="button" className=${value === "ja" ? "on" : ""} onClick=${() => onChange("ja")}>日本語</button>
  </div>`;
}

function LangChooser({ lang, setLang }) {
  return html`<div className="lang-choose">
    <button type="button" className=${"card lc" + (lang === "en" ? " on" : "")} onClick=${() => setLang("en")} aria-pressed=${lang === "en"}><b>English</b><span className="small muted">Workplace English · feedback in Vietnamese</span></button>
    <button type="button" className=${"card lc" + (lang === "ja" ? " on" : "")} onClick=${() => setLang("ja")} aria-pressed=${lang === "ja"}><b className="jp">日本語</b><span className="small muted">ビジネス日本語・敬語 · feedback in Vietnamese</span></button>
  </div>`;
}

function ScenarioGrid({ items, lang, onStart }) {
  return html`<div className="grid3">${items.map((s) => html`<button type="button" key=${s.id} className="card tile" onClick=${() => onStart(s)}>
    <span className="muted tiny">${s.cat || ""}</span><b>${s.title}</b><span className="small muted">${s.desc}</span>
    <span className="tile-f small"><span className="muted">You: ${s.user}</span><span className="go">Start <${Icon} d=${IC.arrow} size=${14} /></span></span>
  </button>`)}</div>`;
}

function useActive(module) {
  const { sessions, setSessions } = useApp();
  const setMine = (s) => setSessions((all) => { const n = { ...all }; if (s) n[module] = s; else delete n[module]; return n; });
  return [sessions[module] || null, setMine];
}
const MODULE_VIEW = { speaking: "speaking", scenarios: "scenarios", interview: "interview", "it-japanese": "it-japanese" };

function SpeakingPage() {
  const app = useApp();
  const [mine, setActive] = useActive("speaking");
  const [lang, setLang] = useState(app.settings.lastLang || "en");
  const [custom, setCustom] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const setL = (l) => { setLang(l); app.setSettings({ ...app.settings, lastLang: l }); };
  if (mine) return html`<${Conversation} sess=${mine} setSess=${setActive} onExit=${() => setActive(null)} />`;
  const start = (s) => { setActive(newSession(s, lang, "speaking")); };
  async function startCustom() {
    if (!custom.trim()) return; setBusy(true); setErr("");
    try {
      const v = await AI.json(customScenarioPrompt(custom.trim(), lang));
      const beats = arr(v.beats).map(str).filter(Boolean);
      if (beats.length < 2) throw { message: "The AI did not return a usable scenario. Try rephrasing." };
      setActive(newSession({ id: "custom", title: str(v.title) || "Custom situation", desc: str(v.desc), partner: str(v.partner) || "Colleague", user: str(v.user) || "You", goal: str(v.goal) || custom, beats, phrases: [] }, lang, "speaking"));
    } catch (e) { setErr(aiErrorText(e)); }
    setBusy(false);
  }
  return html`<div>
    <${PageHead} title="Speaking practice" sub="Answer by voice or text, get corrections, retry, then continue the conversation." />
    <${LangChooser} lang=${lang} setLang=${setL} />
    <${ScenarioGrid} items=${D.SCENARIOS.filter((s) => s.module === "speaking")} lang=${lang} onStart=${start} />
    <div className="card mt">
      <div className="row between wrap"><h3>Your own situation</h3>${app.aiStatus !== "ready" ? html`<${Pill} tone="warn">Needs AI</${Pill}>` : null}</div>
      <p className="muted small">Describe a real situation from your job. The AI turns it into a role-play.</p>
      <textarea id="custom-situation" rows="2" value=${custom} onChange=${(e) => setCustom(e.target.value)} placeholder="e.g. Explaining to a Japanese PM why the API spec needs to change" disabled=${app.aiStatus !== "ready"}></textarea>
      ${err ? html`<p className="err small">${err}</p>` : null}
      <div className="row end mt8"><${Btn} kind="primary" onClick=${startCustom} disabled=${app.aiStatus !== "ready" || busy || !custom.trim()}>${busy ? "Creating…" : "Create role-play"}</${Btn}></div>
    </div>
  </div>`;
}

function SmallTalkPage() {
  const app = useApp();
  const [mine, setActive] = useActive("smalltalk");
  const [lang, setLangS] = useState(app.settings.stLang || "en");
  const setLang = (l) => { setLangS(l); app.setSettings({ ...app.settings, stLang: l }); };
  const [custom, setCustom] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  if (mine) return html`<${Conversation} sess=${mine} setSess=${setActive} onExit=${() => setActive(null)} />`;
  const now = new Date(), dayNo = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5);
  const todays = D.SMALLTALK[dayNo % D.SMALLTALK.length];
  const days = new Set(app.history.filter((h) => h.module === "smalltalk").map((h) => today(h.endedAt)));
  let streak = 0; const d = new Date(); if (!days.has(today(d.getTime()))) d.setDate(d.getDate() - 1);
  while (days.has(today(d.getTime()))) { streak++; d.setDate(d.getDate() - 1); }
  const doneToday = days.has(today());
  const partner = lang === "ja" ? "田中さん (a friendly Japanese coworker)" : "Alex (a friendly coworker)";
  const start = (t) => setActive(newSession({ id: "st-" + t.id, title: "Small talk: " + t.title, desc: t.desc, partner, user: "Yourself", goal: "Keep a relaxed, friendly chat going: answer, add a detail, and ask something back.", en: t.en, ja: t.ja, phrases_en: D.SMALLTALK_PHRASES.en, phrases_ja: D.SMALLTALK_PHRASES.ja }, lang, "smalltalk", "smalltalk", { openEnded: true }));
  async function startCustom() {
    if (!custom.trim()) return; setBusy(true); setErr("");
    try {
      const v = await AI.json(customScenarioPrompt("Casual small talk with a friendly coworker about: " + custom.trim(), lang));
      const beats = arr(v.beats).map(str).filter(Boolean);
      if (!beats.length) throw { message: "The AI did not return a usable opener. Try again." };
      start({ id: "custom", title: custom.trim().slice(0, 40), desc: "Your own topic", en: beats, ja: beats });
    } catch (e) { setErr(aiErrorText(e)); }
    setBusy(false);
  }
  return html`<div>
    <${PageHead} title="Small talk" sub="A few relaxed minutes every day with a friendly coworker." />
    <${LangChooser} lang=${lang} setLang=${setLang} />
    <div className="card today">
      <div className="row between wrap gap8"><span className="row gap8"><${Pill} tone="blue">Today's topic</${Pill}>${doneToday ? html`<${Pill} tone="ok">Done today</${Pill}>` : html`<${Pill}>Not done yet today</${Pill}>`}</span><span className="muted small">Daily streak: <b>${streak}</b> day${streak === 1 ? "" : "s"}</span></div>
      <h2>${todays.title}</h2><p className="muted">${todays.desc}</p>
      <p className="small">“${lang === "ja" ? todays.ja[0] : todays.en[0]}”</p>
      <div className="row gap8 wrap"><${Btn} kind="primary" icon="arrow" onClick=${() => start(todays)}>Start today's chat</${Btn}>
      <span className="muted small">${app.aiStatus === "ready" ? "The AI partner keeps chatting until you press End session. Aim for 5–6 exchanges." : "Local mode: 4 scripted lines per topic, rule-based checks only."}</span></div>
    </div>
    <h3 className="mt">Other topics</h3>
    <div className="grid3">${D.SMALLTALK.filter((t) => t.id !== todays.id).map((t) => html`<button type="button" key=${t.id} className="card tile" onClick=${() => start(t)}><b>${t.title}</b><span className="small muted">${t.desc}</span><span className="tile-f small"><span className="muted small">“${(lang === "ja" ? t.ja[0] : t.en[0]).slice(0, 40)}…”</span><span className="go">Chat <${Icon} d=${IC.arrow} size=${14} /></span></span></button>`)}</div>
    <div className="card mt">
      <div className="row between wrap"><h3>Chat about anything</h3>${app.aiStatus !== "ready" ? html`<${Pill} tone="warn">Needs AI</${Pill}>` : null}</div>
      <div className="row gap8 wrap"><input id="st-custom" className="grow gen-topic" value=${custom} onChange=${(e) => setCustom(e.target.value)} onKeyDown=${(e) => { if (e.key === "Enter") { e.preventDefault(); startCustom(); } }} placeholder="e.g. a movie I watched, my new phone, football…" disabled=${app.aiStatus !== "ready"} />
      <${Btn} onClick=${startCustom} disabled=${app.aiStatus !== "ready" || busy || !custom.trim()}>${busy ? "Starting…" : "Start chat"}</${Btn}></div>
      ${err ? html`<p className="err small mt8">${err}</p>` : null}
    </div>
  </div>`;
}

function ScenariosPage() {
  const app = useApp();
  const [mine, setActive] = useActive("scenarios");
  const [lang, setLang] = useState(app.settings.lastLang || "en");
  const [cat, setCat] = useState("All");
  if (mine) return html`<${Conversation} sess=${mine} setSess=${setActive} onExit=${() => setActive(null)} />`;
  const all = D.SCENARIOS.filter((s) => s.module === "scenarios");
  const cats = ["All", ...new Set(all.map((s) => s.cat))];
  const start = (s) => { setActive(newSession(s, lang, "scenarios")); };
  return html`<div>
    <${PageHead} title="Workplace scenarios" sub="Meetings, negotiations, client communication and problem-solving." right=${html`<${LangToggle} value=${lang} onChange=${(l) => { setLang(l); app.setSettings({ ...app.settings, lastLang: l }); }} />`} />
    <div className="tabs">${cats.map((c) => html`<button type="button" key=${c} className=${cat === c ? "on" : ""} onClick=${() => setCat(c)}>${c}</button>`)}</div>
    <${ScenarioGrid} items=${all.filter((s) => cat === "All" || s.cat === cat)} lang=${lang} onStart=${start} />
  </div>`;
}

function InterviewPage() {
  const app = useApp();
  const [mine, setActive] = useActive("interview");
  const [lang, setLang] = useState(app.settings.lastLang || "en");
  if (mine) return html`<${Conversation} sess=${mine} setSess=${setActive} onExit=${() => setActive(null)} />`;
  const start = (r) => {
    setActive(newSession({ ...r, title: r.title + " interview", phrases_en: D.INTERVIEW_PHRASES.en, phrases_ja: D.INTERVIEW_PHRASES.ja }, lang, "interview", "interview"));
  };
  return html`<div>
    <${PageHead} title="Interview prep" sub="Mock interviews with STAR-based feedback. Retry any answer before moving on." right=${html`<${LangToggle} value=${lang} onChange=${(l) => { setLang(l); app.setSettings({ ...app.settings, lastLang: l }); }} />`} />
    <div className="grid3">${D.INTERVIEWS.map((r) => html`<div key=${r.id} className="card">
      <b>${r.title}</b><p className="small muted">${r.desc}</p>
      <ol className="qlist small">${(lang === "ja" ? r.ja : r.en).map((q, i) => html`<li key=${i}>${q}</li>`)}</ol>
      <${Btn} kind="primary" onClick=${() => start(r)}>Start mock interview</${Btn}>
    </div>`)}</div>
    ${app.aiStatus !== "ready" ? html`<p className="muted small mt">In local mode the interviewer asks the planned questions in order. With AI, the interviewer can also ask follow-up questions based on your answers.</p>` : null}
  </div>`;
}

/* ======================================================================
   IT Japanese Lab
   ====================================================================== */
function ITLabPage() {
  const app = useApp();
  const [mine, setActive] = useActive("it-japanese");
  const [tab, setTab] = useState(() => (mine && !app.pendingEx ? "clarify" : "translate"));
  const startClarify = (ex) => {
    const s = newSession({ id: "clarify-" + ex.id, title: "Clarify: " + ex.topic, desc: "Ask the Japanese client questions to remove ambiguity from this requirement.", partner: "お客様のPM (client-side project manager)", user: "Bridge SE / BA", goal: "Ask precise, polite questions that remove ambiguity (scope, conditions, edge cases, numbers).", beats: D.CLARIFY.beats, phrases: D.CLARIFY.phrases }, "ja", "it-japanese", "clarify", { context: ex.fu });
    s.desc += " Requirement: " + plain(ex.fu);
    setActive(s); setTab("clarify");
  };
  return html`<div>
    <${PageHead} title="IT Japanese Lab" sub="N2–N1 requirement translation, grammar, terminology and clarification practice." />
    <div className="tabs">${[["translate", "Translate requirements"], ["grammar", "N2–N1 grammar"], ["terms", "IT terminology"], ["clarify", "Clarification practice"]].map(([k, l]) => html`<button type="button" key=${k} className=${tab === k ? "on" : ""} onClick=${() => setTab(k)}>${l}${k === "clarify" && mine ? " •" : ""}</button>`)}</div>
    ${tab === "translate" ? html`<${Translate} onClarify=${startClarify} />` : null}
    ${tab === "grammar" ? html`<${GrammarList} />` : null}
    ${tab === "terms" ? html`<${TermList} />` : null}
    ${tab === "clarify" ? (mine ? html`<${Conversation} sess=${mine} setSess=${setActive} onExit=${() => setActive(null)} />` : html`<${ClarifyPick} onStart=${startClarify} />`) : null}
  </div>`;
}

function useExercises() {
  const { customEx } = useApp();
  return useMemo(() => [...D.EXERCISES, ...customEx], [customEx]);
}

function Translate({ onClarify }) {
  const app = useApp(); const { settings, aiStatus, saveHistory, setCustomEx, customEx } = app;
  const all = useExercises();
  const [level, setLevel] = useState("All");
  const list = all.filter((e) => level === "All" || e.level === level);
  const [idx, setIdx] = useState(0);
  const ex = list[Math.min(idx, list.length - 1)] || all[0];
  const [draft, setDraft] = useState("");
  const [attempts, setAttempts] = useState([]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [showFuri, setShowFuri] = useState(settings.furigana);
  const [entryId, setEntryId] = useState(uid());
  const [gen, setGen] = useState({ topic: "", busy: false });
  const [retrying, setRetrying] = useState(false);
  const taRef = useRef(null);
  useEffect(() => { setDraft(""); setAttempts([]); setErr(""); setRetrying(false); setEntryId(uid()); }, [ex && ex.id]);
  useEffect(() => {
    if (!app.pendingEx) return;
    const i = all.findIndex((e) => e.id === app.pendingEx);
    if (i >= 0) { setLevel("All"); setIdx(i); } else app.toast("That exercise no longer exists.");
    app.setPendingEx(null);
  }, [app.pendingEx]);
  const startRetry = (pre) => { setDraft(pre); setRetrying(true); setErr(""); setTimeout(() => taRef.current && taRef.current.focus(), 40); };

  async function check() {
    const text = draft.trim(); if (!text || busy) return;
    setBusy(true); setErr("");
    let at = { text, at: Date.now(), coverage: keyCoverage(text, ex.keys) };
    if (AI.sample && aiStatus === "ready") {
      try { at.fb = normTrans(await AI.json(translationPrompt(ex, text, attempts, settings))); at.mode = "ai"; }
      catch (e) { setErr(aiErrorText(e)); if (e && (e.code === "rate_limited" || e.code === "bad_output")) { setBusy(false); return; } at.mode = "local"; }
    } else at.mode = "local";
    const next = [...attempts, at];
    app.recordTranslation(ex, at);
    setAttempts(next); setDraft(""); setBusy(false); setRetrying(false);
    const scored = next.filter((a) => a.fb);
    const cov = at.coverage.filter((c) => c.hit).length;
    saveHistory({
      id: entryId, kind: "translation", module: "it-japanese", title: "Translate: " + ex.topic + " (" + ex.level + ")", lang: "ja", exId: ex.id,
      startedAt: next[0].at, endedAt: Date.now(), attemptsCount: next.length,
      firstScore: scored.length ? scored[0].fb.score : null, avgScore: scored.length ? scored[scored.length - 1].fb.score : null,
      improvement: scored.length >= 2 ? scored[scored.length - 1].fb.score - scored[0].fb.score : null,
      coverage: `${cov}/${at.coverage.length}`, mode: at.mode, answer: text,
      corrections: at.fb ? at.fb.issues.map((i) => ({ original: i.learner_part || i.source_part, corrected: i.fix, explanation: i.explanation })) : []
    }, true);
  }

  const [genErr, setGenErr] = useState("");
  const genLevel = settings.genLevel || settings.jpLevel, genLength = settings.genLength || "short";
  const setGenOpt = (k, v) => app.setSettings({ ...settings, [k]: v });
  async function generate(random) {
    setGen({ ...gen, busy: random ? "random" : "topic" }); setGenErr("");
    const lv = genLevel, topic = random ? pick(GEN_TOPICS) : gen.topic.trim(), doc = pick(GEN_DOCS);
    try {
      const v = await AI.json(genExercisePrompt(lv, topic, genLength, doc), { tier: genLength === "long" ? "complex" : "default" });
      const jp = str(v.jp), rawFu = str(v.fu), squash = (x) => x.replace(/\s/g, "");
      // keep furigana if the annotated text is the same passage (allowing tiny whitespace/punctuation drift)
      const fu = rawFu.includes("{") && (squash(plain(rawFu)) === squash(jp) || Math.abs(plain(rawFu).length - jp.length) <= Math.max(3, jp.length * 0.05)) ? rawFu : jp;
      if (!jp || !str(v.vi)) throw { message: "The AI did not return a usable exercise. Try again." };
      const ne = { id: "c-" + uid(), level: lv, length: genLength, doc: doc.split(" (")[0], topic: str(v.topic) || topic || "Generated", fu, vi: str(v.vi), keys: arr(v.keys).map(str).filter(Boolean).slice(0, 8), custom: true,
        grammar: arr(v.grammar).filter((g) => g && g.pattern).map((g) => ({ pattern: str(g.pattern), level: str(g.level), meaning: str(g.meaning) })),
        terms: arr(v.terms).filter((t) => t && t.term).map((t) => ({ term: str(t.term), reading: str(t.reading), meaning: str(t.meaning) })) };
      setCustomEx([...customEx, ne]);
      setLevel("All"); setIdx(D.EXERCISES.length + customEx.length);
      setGen({ topic: "", busy: false });
    } catch (e) { setGenErr(aiErrorText(e)); setGen({ ...gen, busy: false }); }
  }

  if (!ex) return html`<p>No exercises.</p>`;
  const last = attempts[attempts.length - 1];
  const prev = attempts[attempts.length - 2];
  const pos = list.indexOf(ex);
  return html`<div className="tl">
    <div className="row between wrap gap8">
      <div className="tabs sm">${["All", "N2", "N1"].map((l) => html`<button type="button" key=${l} className=${level === l ? "on" : ""} onClick=${() => { setLevel(l); setIdx(0); }}>${l}</button>`)}</div>
      <div className="row gap8 wrap">
        <label className="tog small"><input type="checkbox" id="furi-toggle" checked=${showFuri} onChange=${(e) => setShowFuri(e.target.checked)} /> Furigana</label>
        <${Btn} kind="sm" disabled=${pos <= 0} onClick=${() => setIdx(pos - 1)}>Previous</${Btn}>
        <span className="muted small">${pos + 1} / ${list.length}</span>
        <${Btn} kind="sm" disabled=${pos >= list.length - 1} onClick=${() => setIdx(pos + 1)}>Next</${Btn}>
      </div>
    </div>

    <div className="card src">
      <div className="row between wrap gap8"><span className="row gap8"><${Pill} tone="blue">${ex.level}</${Pill}><span className="muted small">${ex.topic}${ex.doc ? " · " + ex.doc : ""}${ex.custom ? " · AI-generated" : ""}</span>${ex.length && ex.length !== "short" ? html`<${Pill}>${GEN_LENGTHS[ex.length].label}</${Pill}>` : null}</span><${SpeakBtn} text=${plain(ex.fu)} lang="ja" /></div>
      <p className="src-jp"><${Ruby} text=${ex.fu} show=${showFuri} /></p>
    </div>

    ${attempts.length > 1 ? html`<div className="att-trail small">${attempts.map((a, i) => html`<span key=${i} className="chip">Attempt ${i + 1}: ${a.fb ? a.fb.score : a.coverage.filter((c) => c.hit).length + "/" + a.coverage.length + " key points"}</span>`)}</div>` : null}

    ${!last || retrying ? html`<div className="card">
      <label htmlFor="tr-input" className="small b">${last ? `Retry · attempt ${attempts.length + 1}` : "Your Vietnamese translation"}</label>
      <textarea id="tr-input" ref=${taRef} rows="3" value=${draft} onChange=${(e) => setDraft(e.target.value)} onKeyDown=${(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); check(); } }} placeholder="Dịch câu yêu cầu trên sang tiếng Việt…"></textarea>
      ${err ? html`<p className="err small">${err}</p>` : null}
      <div className="row between wrap gap8 mt8"><${MicBtn} onText=${(t) => setDraft((d) => (d ? d + " " : "") + t)} id="tr" />
        <span className="row gap8">${last ? html`<${Btn} kind="ghost sm" onClick=${() => { setRetrying(false); setDraft(""); }}>Cancel</${Btn}>` : null}<${Btn} kind="primary" onClick=${check} disabled=${!draft.trim() || busy}>${busy ? "Checking…" : "Check translation"}</${Btn}></span></div>
    </div>` : null}
    ${last ? html`<div>
      <div className="card"><div className="muted tiny">Your translation · attempt ${attempts.length}</div><p>${last.text}</p></div>
      ${err && !retrying ? html`<p className="err small">${err}</p>` : null}
      <${TransFeedback} at=${last} prev=${prev} ex=${ex} />
      ${!retrying ? html`<div className="row gap8 wrap actions">
        <${Btn} kind="primary" icon="retry" onClick=${() => startRetry("")}>Retry translation</${Btn}>
        <${Btn} onClick=${() => startRetry(last.text)}>Edit my translation</${Btn}>
        <${Btn} onClick=${() => onClarify(ex)}>Practice clarifying this requirement</${Btn}>
        ${pos < list.length - 1 ? html`<${Btn} icon="arrow" onClick=${() => setIdx(pos + 1)}>Next exercise</${Btn}>` : null}
      </div>` : null}
    </div>` : null}

    <div className="card mt">
      <div className="row between wrap"><h3>New exercise from AI</h3>${aiStatus !== "ready" ? html`<${Pill} tone="warn">Needs AI</${Pill}>` : null}</div>
      <p className="muted small">Pick a level and length, then let the app choose a topic for you or type your own. ${customEx.length ? `${customEx.length} generated so far.` : ""}</p>
      <div className="gen-opts">
        <div><div className="small b">Level</div><div className="seg" role="group" aria-label="Level">${["N3", "N2", "N1"].map((l) => html`<button type="button" key=${l} className=${genLevel === l ? "on" : ""} onClick=${() => setGenOpt("genLevel", l)}>${l}</button>`)}</div></div>
        <div><div className="small b">Length</div><div className="seg" role="group" aria-label="Length">${Object.entries(GEN_LENGTHS).map(([k, o]) => html`<button type="button" key=${k} className=${genLength === k ? "on" : ""} onClick=${() => setGenOpt("genLength", k)} title=${o.hint}>${o.label} · ${o.hint}</button>`)}</div></div>
      </div>
      <div className="row gap8 wrap mt8">
        <${Btn} kind="primary" icon="star" onClick=${() => generate(true)} disabled=${aiStatus !== "ready" || !!gen.busy}>${gen.busy === "random" ? "Creating…" : "Surprise me (random topic)"}</${Btn}>
      </div>
      <div className="row gap8 wrap mt8">
        <input id="gen-topic" className="grow gen-topic" value=${gen.topic} onChange=${(e) => setGen({ ...gen, topic: e.target.value })} onKeyDown=${(e) => { if (e.key === "Enter" && gen.topic.trim()) { e.preventDefault(); generate(false); } }} placeholder="Or type a topic, e.g. batch processing, CSV import, audit log" disabled=${aiStatus !== "ready"} />
        <${Btn} onClick=${() => generate(false)} disabled=${aiStatus !== "ready" || !!gen.busy || !gen.topic.trim()}>${gen.busy === "topic" ? "Creating…" : "Generate with this topic"}</${Btn}>
      </div>
      ${genErr ? html`<p className="err small mt8">${genErr}</p>` : null}
      ${gen.busy && genLength === "long" ? html`<p className="muted small mt8">Long passages take a little longer to write…</p>` : null}
    </div>
  </div>`;
}

function TransFeedback({ at, prev, ex }) {
  const { settings, go, addNotes, toast } = useApp();
  const [note, setNote] = useState("");
  const passed = at.fb ? at.fb.score >= settings.passScore : at.coverage.every((c) => c.hit);
  const saveNote = () => { if (!note.trim()) return; addNotes([{ type: "note", title: note.trim(), meaning: "", example: plain(ex.fu), source: ex.topic + " (" + ex.level + ")" }]); setNote(""); toast("Added to your notebook."); };
  const cov = at.coverage; const hits = cov.filter((c) => c.hit).length;
  const f = at.fb;
  const delta = f && prev && prev.fb ? f.score - prev.fb.score : null;
  return html`<div className="fb card">
    ${f ? html`<div className="fb-top">
      <${ScoreRing} score=${f.score} />
      <div className="grow">
        <p className="verdict">${f.verdict}${delta != null ? html`<span className=${"delta " + (delta >= 0 ? "up" : "down")}>${delta >= 0 ? "+" : ""}${delta} vs last attempt</span>` : null}</p>
        <${Bar} label="Accuracy" value=${f.accuracy} max=${50} /><${Bar} label="Completeness" value=${f.completeness} max=${25} />
        <${Bar} label="Terminology" value=${f.terminology} max=${15} /><${Bar} label="Fluency" value=${f.fluency} max=${10} />
      </div></div>` : html`<div className="row between wrap"><h3>Local check</h3><${Pill} tone="warn">Keyword match · not AI</${Pill}></div>
      <p className="muted small">Without AI, the app only checks whether key ideas from the reference appear in your text. A correct translation with different wording can miss a keyword, so this is not a grade.</p>`}
    <div className="fb-sec"><h4>Key points ${hits}/${cov.length}</h4><div className="row gap8 wrap">${cov.map((c, i) => html`<span key=${i} className=${"chip " + (c.hit ? "hit" : "miss")}>${c.hit ? "✓" : "–"} ${c.key}</span>`)}</div></div>
    ${f && f.issues.length ? html`<div className="fb-sec"><h4>Corrections</h4><ul className="corr">${f.issues.map((i, k) => html`<li key=${k}><div><span className="pill sm">${i.type}</span> <span className="jp">${i.source_part}</span></div>${i.learner_part ? html`<div><s>${i.learner_part}</s> → <b>${i.fix}</b></div>` : html`<div>→ <b>${i.fix}</b></div>`}<div className="muted small">${i.explanation}</div></li>`)}</ul></div>` : f ? html`<p className="ok-t small fb-sec">No translation errors found.</p>` : null}
    ${f && f.improved ? html`<div className="fb-sec"><h4>Improved translation</h4><div className="sample">${f.improved}</div></div>` : null}
    <div className="fb-sec"><h4>Reference translation</h4><p className="muted tiny">One acceptable version, not the only correct one.</p><div className="sample">${ex.vi}</div></div>
    <div className="fb-sec"><h4>Grammar in this sentence</h4><ul className="alts">${(f && f.grammar.length ? f.grammar : ex.grammar).map((g, i) => html`<li key=${i}><span><b className="jp">${g.pattern}</b> <span className="pill sm">${g.level}</span> — ${g.meaning}${g.note ? html`<div className="muted small">${g.note}</div>` : null}</span><${SaveBtn} item=${{ term: g.pattern, reading: "", meaning: g.meaning, lang: "ja", tag: "grammar", source: ex.topic }} /></li>`)}</ul></div>
    <div className="fb-sec"><h4>Technical vocabulary</h4><ul className="alts">${(f && f.terms.length ? f.terms : ex.terms).map((t, i) => html`<li key=${i}><span><b className="jp">${t.term}</b> <span className="muted">(${t.reading})</span> — ${t.meaning}</span><span className="row"><${SpeakBtn} text=${t.term} lang="ja" /><${SaveBtn} item=${{ ...t, lang: "ja", tag: "it-term", source: ex.topic }} /></span></li>`)}</ul></div>
    <div className="fb-sec review-box">
      <p className="small">${passed ? "Passed." : html`<b>Added to Review › Mistakes</b> so you can redo it later.`} Grammar points, terms${f && f.issues.length ? " and lessons" : ""} from this sentence were added to your knowledge notebook. <button type="button" className="link small" onClick=${() => go("review")}>Open Review</button></p>
      <div className="row gap8"><input className="grow" value=${note} onChange=${(e) => setNote(e.target.value)} onKeyDown=${(e) => { if (e.key === "Enter") { e.preventDefault(); saveNote(); } }} placeholder="Write your own note about this sentence…" aria-label="Your note about this sentence" /><${Btn} kind="sm" onClick=${saveNote} disabled=${!note.trim()}>Add to notebook</${Btn}></div>
    </div>
    ${f && f.questions.length ? html`<div className="fb-sec"><h4>Questions to ask the client</h4><ul className="alts">${f.questions.map((q, i) => html`<li key=${i}><span><span className="jp">${q.ja}</span><div className="muted small">${q.vi}</div></span><span className="row"><${SpeakBtn} text=${q.ja} lang="ja" /><${SaveBtn} item=${{ term: q.ja, reading: "", meaning: q.vi, lang: "ja", tag: "expression", source: "Clarification" }} /></span></li>`)}</ul></div>` : null}
  </div>`;
}

function GrammarList() {
  const { settings, aiStatus } = useApp();
  const [lv, setLv] = useState("All"); const [open, setOpen] = useState(null);
  return html`<div>
    <div className="tabs sm">${["All", "N2", "N1"].map((l) => html`<button type="button" key=${l} className=${lv === l ? "on" : ""} onClick=${() => setLv(l)}>${l}</button>`)}</div>
    <div className="glist">${D.GRAMMAR.filter((g) => lv === "All" || g.lv === lv).map((g) => html`<div key=${g.p} className="card g">
      <div className="row between wrap gap8"><span className="row gap8"><b className="jp gp">${g.p}</b><${Pill} tone="blue">${g.lv}</${Pill}></span><span className="row"><${SaveBtn} item=${{ term: g.p, reading: "", meaning: g.m, lang: "ja", tag: "grammar", source: "Grammar" }} /></span></div>
      <p className="small"><b>${g.m}</b> — ${g.note}</p>
      <div className="ex"><${Ruby} text=${g.ex} show=${settings.furigana} /> <${SpeakBtn} text=${g.ex} lang="ja" /><div className="muted small">${g.exv}</div></div>
      ${open === g.p ? html`<${GrammarPractice} g=${g} />` : html`<${Btn} kind="sm" onClick=${() => setOpen(g.p)} disabled=${aiStatus !== "ready"} title=${aiStatus !== "ready" ? "Needs AI" : ""}>Write your own sentence${aiStatus !== "ready" ? " (needs AI)" : ""}</${Btn}>`}
    </div>`)}</div>
  </div>`;
}
function GrammarPractice({ g }) {
  const app = useApp(); const { settings, saveHistory } = app;
  const [s, setS] = useState(""); const [r, setR] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  async function check() {
    if (!s.trim()) return; setBusy(true); setErr("");
    try {
      const v = await AI.json(grammarCheckPrompt(g, s.trim(), settings));
      const res = { correct: !!v.correct, score: clamp(v.score, 0, 100), corrected: str(v.corrected), cf: plain(v.corrected_furigana) === str(v.corrected) ? str(v.corrected_furigana) : "", explanation: str(v.explanation), better: str(v.better_example) };
      setR(res);
      if (!res.correct) app.recordCorrections([{ type: "grammar", original: s.trim(), corrected: res.corrected, explanation: res.explanation, lang: "ja", source: "Grammar: " + g.p }]);
      app.addNotes([{ type: "grammar", title: g.p, meaning: g.m, detail: g.note, level: g.lv, example: plain(g.ex), source: "Grammar practice" }]);
      saveHistory({ id: uid(), kind: "grammar", module: "it-japanese", title: "Grammar: " + g.p, lang: "ja", startedAt: Date.now(), endedAt: Date.now(), avgScore: res.score, mode: "ai", answer: s.trim(), corrections: res.correct ? [] : [{ original: s.trim(), corrected: res.corrected, explanation: res.explanation }] });
    } catch (e) { setErr(aiErrorText(e)); }
    setBusy(false);
  }
  return html`<div className="gp-box">
    <input id=${"gp-" + g.p} value=${s} onChange=${(e) => setS(e.target.value)} placeholder=${"「" + g.p + "」を使ってIT業務の文を書いてください"} />
    ${err ? html`<p className="err small">${err}</p>` : null}
    <div className="row gap8 mt8"><${Btn} kind="primary sm" onClick=${check} disabled=${busy || !s.trim()}>${busy ? "Checking…" : "Check"}</${Btn}>${r ? html`<${Btn} kind="sm" icon="retry" onClick=${() => { setR(null); setS(""); }}>Try another</${Btn}>` : null}</div>
    ${r ? html`<div className="fb-sec"><p className=${r.correct ? "ok-t" : "err"}><b>${r.correct ? "Correct usage" : "Needs correction"}</b> · ${r.score}/100</p>
      ${!r.correct ? html`<div className="sample">${r.cf ? html`<${Ruby} text=${r.cf} show=${settings.furigana} />` : r.corrected}</div>` : null}
      <p className="small">${r.explanation}</p>${r.better ? html`<p className="small"><b>Another example:</b> <span className="jp">${r.better}</span></p>` : null}</div>` : null}
  </div>`;
}

function TermList() {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const items = D.TERMS.filter((x) => !t || x.term.includes(q.trim()) || x.reading.includes(q.trim()) || x.meaning.toLowerCase().includes(t));
  return html`<div>
    <input id="term-search" className="search" value=${q} onChange=${(e) => setQ(e.target.value)} placeholder="Search term, reading or Vietnamese meaning" />
    <div className="card tbl-wrap mt8"><table className="tbl"><thead><tr><th>Term</th><th>Reading</th><th>Meaning</th><th></th></tr></thead>
    <tbody>${items.map((x) => html`<tr key=${x.term}><td className="jp b">${x.term}</td><td className="muted">${x.reading}</td><td>${x.meaning}</td><td className="r"><span className="row end"><${SpeakBtn} text=${x.term} lang="ja" /><${SaveBtn} item=${{ ...x, lang: "ja", tag: "it-term", source: "IT terminology" }} /></span></td></tr>`)}</tbody></table>
    ${!items.length ? html`<p className="muted small">No matches.</p>` : null}</div>
  </div>`;
}

function ClarifyPick({ onStart }) {
  const all = useExercises(); const { settings } = useApp();
  return html`<div>
    <p className="muted small">Pick a requirement. The client PM speaks Japanese; you ask questions to remove ambiguity. Feedback checks keigo, precision and politeness.</p>
    <div className="glist">${all.map((ex) => html`<div key=${ex.id} className="card g">
      <div className="row gap8"><${Pill} tone="blue">${ex.level}</${Pill}><span className="muted small">${ex.topic}</span></div>
      <p className="jp"><${Ruby} text=${ex.fu} show=${settings.furigana} /></p>
      <${Btn} kind="primary sm" onClick=${() => onStart(ex)}>Start clarification</${Btn}>
    </div>`)}</div>
  </div>`;
}

/* ======================================================================
   Interpreting: listen, then interpret into Vietnamese (nghe rồi phiên dịch)
   ====================================================================== */
const IP_TOPICS = {
  ja: [["it", "IT project", "an IT project or system: specs, testing, release, incidents"], ["horenso", "報連相 (Hō-Ren-Sō)", "報告・連絡・相談: an engineer reporting, informing or consulting a manager or colleague in polite business Japanese"], ["meeting", "Meetings", "a business meeting: 定例会, client meeting or internal review, as spoken by the facilitator or a participant"]],
  en: [["news", "News", "a general news report"], ["politics", "Politics", "politics and public policy explained neutrally (how institutions work, a debate over a generic policy, with arguments from both sides)"], ["economy", "Economy", "the economy and markets: interest rates, inflation, trade"], ["jobs", "Jobs & careers", "jobs, hiring, careers and the workplace"], ["tech", "Technology", "technology and its effect on business and society"], ["business", "Business", "company strategy, results, deals and management"]]
};
const IP_LEVELS = { ja: ["N3", "N2", "N1"], en: ["B1", "B2", "C1"] };
function interpScriptPrompt(lang, topicKey, level, n) {
  const L = langName(lang), t = IP_TOPICS[lang].find((x) => x[0] === topicKey) || IP_TOPICS[lang][0];
  return `Write a listening script for consecutive interpreting practice (${L} → Vietnamese).
Topic: ${t[2]}. Level: ${lang === "ja" ? "JLPT " + level : "CEFR " + level}.
Write exactly ${n} sentences that form ONE coherent spoken passage (${lang === "ja" ? "natural spoken business Japanese with appropriate keigo; 30–70 characters per sentence" : "natural spoken English as a newsreader or speaker would say it; 12–28 words per sentence"}). Include concrete details an interpreter must catch: numbers, dates, names of things, negation, conditions.
Use fictional or generic framing only: no real people, no real current events, and do not present invented facts as real. Keep politics strictly neutral and balanced.
Return ONLY JSON:
{"title":"short English title","setting":"one Vietnamese sentence: who is speaking to whom","sentences":[{"text":"the ${L} sentence",${lang === "ja" ? '"fu":"identical sentence with every word containing kanji written as {漢字|よみ}",' : ""}"vi":"natural, accurate Vietnamese interpretation","keys":["3-5 short Vietnamese key ideas a correct interpretation must contain; use | between acceptable alternatives"]}],"vocab":[{"term":"useful ${L} term or phrase from the script","reading":"${lang === "ja" ? "hiragana" : ""}","meaning":"Vietnamese meaning"}]}`;
}
function interpCheckPrompt(sess, chunk, answer, attempts, replays, sawTx, settings) {
  const L = langName(sess.lang), F = settings.feedbackLang === "en" ? "English" : "Vietnamese";
  const src = chunk.map((s) => s.text).join(sess.lang === "ja" ? "" : " "), ref = chunk.map((s) => s.vi).join(" ");
  const prev = attempts.length ? `\nPrevious attempts on this segment:\n${attempts.map((a, i) => `#${i + 1}: ${a.text}`).join("\n")}\nSay in verdict whether this attempt improved.` : "";
  return `You are an expert ${L}→Vietnamese interpreter trainer.
Context: ${sess.title}. ${sess.setting}
AUDIO THE LEARNER HEARD (${chunk.length} sentence${chunk.length > 1 ? "s" : ""}): ${src}
ONE ACCEPTABLE REFERENCE INTERPRETATION: ${ref}
LEARNER'S VIETNAMESE INTERPRETATION (typed or from speech recognition; ignore recognition slips and missing punctuation): """${answer}"""
The learner played the audio ${replays} time(s) and ${sawTx ? "DID look" : "did not look"} at the transcript.${prev}
Judge as consecutive interpreting: meaning matters, not word order. Paraphrase and condensing are fine if no information is lost. Numbers, dates, negation, conditions and obligation must be exact. Never invent problems.
Rubric: accuracy 0-50 (meaning, numbers, negation, modality), completeness 0-30 (no omissions or additions), delivery 0-20 (natural Vietnamese, register matching the speaker${sess.lang === "ja" ? ", e.g. keigo rendered politely" : ""}).
Return ONLY JSON, explanations in ${F}:
{"accuracy":0,"completeness":0,"delivery":0,"verdict":"one sentence",
"missed":["each idea the learner left out, in Vietnamese"],
"errors":[{"heard":"source fragment","learner":"learner's fragment","fix":"better Vietnamese","explanation":"why"}],
"model":"a model Vietnamese interpretation of the whole segment",
"tips":"1-2 sentences on what was hard to catch by ear here and how to note it while listening",
"vocab":[{"term":"key ${L} word/phrase from the audio","reading":"${sess.lang === "ja" ? "hiragana" : ""}","meaning":"Vietnamese"}]}`;
}
function normInterp(v) {
  const a = clamp(v.accuracy, 0, 50), c = clamp(v.completeness, 0, 30), d = clamp(v.delivery, 0, 20);
  return { accuracy: a, completeness: c, delivery: d, score: a + c + d, verdict: str(v.verdict), model: str(v.model), tips: str(v.tips),
    missed: arr(v.missed).map(str).filter(Boolean),
    errors: arr(v.errors).filter(Boolean).map((e) => ({ heard: str(e.heard), learner: str(e.learner), fix: str(e.fix), explanation: str(e.explanation) })),
    vocab: arr(v.vocab).filter((x) => x && x.term).map((x) => ({ term: str(x.term), reading: str(x.reading), meaning: str(x.meaning) })).slice(0, 6) };
}
function newInterp(script, chunkSize, rate) {
  const sents = script.sentences.map((s) => { const fu = str(s.fu || s.text); return { fu, text: plain(fu), vi: str(s.vi), keys: arr(s.keys).map(str) }; }).filter((s) => s.text);
  const chunks = []; for (let i = 0; i < sents.length; i += chunkSize) chunks.push(sents.slice(i, i + chunkSize));
  return { id: uid(), module: "interpreting", lang: script.lang, title: str(script.title), setting: str(script.setting), topic: script.topic, level: script.level, chunkSize, rate,
    chunks, vocab: arr(script.vocab), idx: 0, results: chunks.map(() => ({ attempts: [] })), turns: [], startedAt: Date.now(), done: false, builtin: !!script.builtin };
}
const joinSrc = (chunk, lang) => chunk.map((s) => s.text).join(lang === "ja" ? "" : " ");

function PlayBtn({ text, lang, rate, onPlay, label, kind = "" }) {
  const { toast, ttsMode } = useApp();
  const [busy, setBusy] = useState(false);
  if (ttsMode === "none") return null;
  const go = () => {
    if (busy) { try { SPEECH.tts ? SPEECH.tts.stop() : speechSynthesis.cancel(); } catch (e) {} setBusy(false); return; }
    setBusy(true); onPlay && onPlay();
    speak(text, lang, rate).catch((e) => { if (e && e.code !== "viewer_stopped") toast(e.code === "busy" ? "Stop the microphone first, then play audio." : (e.message || "Audio could not play.")); }).finally(() => setBusy(false));
  };
  return html`<${Btn} kind=${kind} icon=${busy ? "stop" : "play"} onClick=${go}>${busy ? "Stop" : label}</${Btn}>`;
}

function InterpPage() {
  const app = useApp(); const { sessions, setSessions, settings, setSettings } = app;
  const [lang, setLangS] = useState(settings.ipLang || "ja");
  const setLang = (l) => { setLangS(l); setSettings({ ...settings, ipLang: l }); };
  const key = "interp-" + lang, sess = sessions[key] || null;
  const setSess = (s) => setSessions((all) => { const n = { ...all }; if (s) n[key] = s; else delete n[key]; return n; });
  const other = sessions["interp-" + (lang === "ja" ? "en" : "ja")];
  return html`<div>
    <${PageHead} title="Interpreting" sub="Listen, then interpret into Vietnamese — one sentence or three sentences at a time." right=${html`<div className="seg" role="group" aria-label="Language">
      <button type="button" className=${lang === "ja" ? "on" : ""} onClick=${() => setLang("ja")}>日本語${lang !== "ja" && other ? " •" : ""}</button>
      <button type="button" className=${lang === "en" ? "on" : ""} onClick=${() => setLang("en")}>English${lang !== "en" && other ? " •" : ""}</button></div>`} />
    ${sess ? html`<${InterpSession} key=${sess.id} sess=${sess} setSess=${setSess} />` : html`<${InterpSetup} key=${lang} lang=${lang} onStart=${setSess} />`}
  </div>`;
}

function InterpSetup({ lang, onStart }) {
  const app = useApp(); const { settings, setSettings, aiStatus, ttsMode } = app;
  const opt = (k, d) => (settings[k + "_" + lang] != null ? settings[k + "_" + lang] : d);
  const setOpt = (k, v) => setSettings({ ...settings, [k + "_" + lang]: v });
  const topic = opt("ipTopic", IP_TOPICS[lang][0][0]), level = opt("ipLevel", lang === "ja" ? settings.jpLevel : settings.enLevel), chunk = opt("ipChunk", 1), rate = opt("ipRate", 1);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  async function generate() {
    setBusy(true); setErr("");
    try {
      const n = chunk === 3 ? 9 : 6;
      const v = await AI.json(interpScriptPrompt(lang, topic, level, n), { tier: "default" });
      const sentences = arr(v.sentences).filter((s) => s && str(s.text).trim() && str(s.vi).trim()).map((s) => {
        const t = str(s.text).trim(), f = str(s.fu);
        return { fu: lang === "ja" && f.includes("{") && plain(f).replace(/\s/g, "") === t.replace(/\s/g, "") ? f : t, vi: str(s.vi), keys: arr(s.keys) };
      });
      if (sentences.length < 3) throw { message: "The AI did not return a usable script. Please try again." };
      onStart(newInterp({ lang, topic, level, title: str(v.title) || "Practice script", setting: str(v.setting), sentences, vocab: arr(v.vocab) }, chunk, rate));
    } catch (e) { setErr(aiErrorText(e)); }
    setBusy(false);
  }
  const builtins = D.INTERP.filter((s) => s.lang === lang);
  const topicName = (k) => (IP_TOPICS[lang].find((x) => x[0] === k) || [0, k])[1];
  return html`<div>
    ${ttsMode === "none" ? html`<div className="note">Audio playback is not available in this view, so you'd have to read the transcript instead of listening. Open the page in the Claude app or a Chromium browser to hear it.</div>` : null}
    <div className="card form">
      <div><div className="small b">Topic</div><div className="seg mt6" role="group" aria-label="Topic">${IP_TOPICS[lang].map(([k, l]) => html`<button type="button" key=${k} className=${topic === k ? "on" : ""} onClick=${() => setOpt("ipTopic", k)}>${l}</button>`)}</div></div>
      <div className="gen-opts">
        <div><div className="small b">Level</div><div className="seg mt6" role="group" aria-label="Level">${IP_LEVELS[lang].map((l) => html`<button type="button" key=${l} className=${level === l ? "on" : ""} onClick=${() => setOpt("ipLevel", l)}>${l}</button>`)}</div></div>
        <div><div className="small b">Listen</div><div className="seg mt6" role="group" aria-label="Segment size"><button type="button" className=${chunk === 1 ? "on" : ""} onClick=${() => setOpt("ipChunk", 1)}>1 sentence, then interpret</button><button type="button" className=${chunk === 3 ? "on" : ""} onClick=${() => setOpt("ipChunk", 3)}>3 sentences, then interpret</button></div></div>
        <div><div className="small b">Speed</div><div className="seg mt6" role="group" aria-label="Speed">${[0.8, 1, 1.2].map((r) => html`<button type="button" key=${r} className=${rate === r ? "on" : ""} onClick=${() => setOpt("ipRate", r)}>${r.toFixed(1)}×</button>`)}</div></div>
      </div>
      <div className="row gap8 wrap">
        <${Btn} kind="primary" icon="star" onClick=${generate} disabled=${aiStatus !== "ready" || busy}>${busy ? "Writing a script…" : `New ${topicName(topic)} script (AI)`}</${Btn}>
        ${aiStatus !== "ready" ? html`<${Pill} tone="warn">AI needed for new scripts — built-in scripts below still work</${Pill}>` : html`<span className="muted small">${chunk === 3 ? "9 sentences · 3 segments" : "6 sentences · 6 segments"}</span>`}
      </div>
      ${err ? html`<p className="err small">${err}</p>` : null}
    </div>
    <h3 className="mt">Built-in scripts</h3>
    <p className="muted small">Practice scripts written for this app${lang === "en" ? " (not real news)" : ""}. They use the segment size and speed chosen above.</p>
    <div className="grid3">${builtins.map((s) => html`<button type="button" key=${s.id} className="card tile" onClick=${() => onStart(newInterp(s, chunk, rate))}>
      <span className="muted tiny">${topicName(s.topic)} · ${s.level} · ${s.sentences.length} sentences</span><b>${s.title}</b><span className="small muted">${s.setting}</span>
      <span className="tile-f small"><span></span><span className="go">Start <${Icon} d=${IC.arrow} size=${14} /></span></span></button>`)}</div>
  </div>`;
}

function InterpSession({ sess, setSess }) {
  const app = useApp(); const { settings, aiStatus, saveHistory, toast } = app;
  const ja = sess.lang === "ja";
  const chunk = sess.chunks[sess.idx], res = sess.results[sess.idx];
  const last = res.attempts[res.attempts.length - 1];
  const [draft, setDraft] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [showTx, setShowTx] = useState(false); const [replays, setReplays] = useState(0); const [retrying, setRetrying] = useState(false); const [confirmEnd, setConfirmEnd] = useState(false);
  const taRef = useRef(null);
  useEffect(() => { setDraft(""); setShowTx(false); setReplays(0); setRetrying(false); setErr(""); }, [sess.idx]);
  const src = joinSrc(chunk, sess.lang);
  const total = sess.chunks.length;

  function histEntry(s) {
    const turns = s.chunks.map((c, i) => {
      const a = s.results[i].attempts; if (!a.length) return null;
      const sc = a.filter((x) => x.fb), lastA = a[a.length - 1];
      return { partner: joinSrc(c, s.lang), answer: lastA.text, attempts: a.map((x) => ({ text: x.text, score: x.fb ? x.fb.score : null, mode: x.mode })),
        firstScore: sc.length ? sc[0].fb.score : null, finalScore: sc.length ? sc[sc.length - 1].fb.score : null,
        natural: lastA.fb ? lastA.fb.model : c.map((x) => x.vi).join(" "),
        corrections: lastA.fb ? lastA.fb.errors.map((e) => ({ original: e.learner || e.heard, corrected: e.fix, explanation: e.explanation })) : [] };
    }).filter(Boolean);
    const finals = turns.map((t) => t.finalScore).filter((x) => x != null);
    const imps = turns.filter((t) => t.attempts.filter((x) => x.score != null).length >= 2).map((t) => t.finalScore - t.firstScore);
    const modes = new Set(turns.flatMap((t) => t.attempts.map((x) => x.mode)));
    return { id: s.id, kind: "interpreting", module: "interpreting", title: (s.lang === "ja" ? "JA" : "EN") + " interpreting: " + s.title, lang: s.lang, startedAt: s.startedAt, endedAt: Date.now(), turns,
      avgScore: finals.length ? Math.round(finals.reduce((x, y) => x + y, 0) / finals.length) : null,
      improvement: imps.length ? Math.round(imps.reduce((x, y) => x + y, 0) / imps.length) : null,
      mode: modes.size > 1 ? "mixed" : [...modes][0] || "local" };
  }

  async function check() {
    const text = draft.trim(); if (!text || busy) return;
    setBusy(true); setErr("");
    const at = { text, replays, sawTranscript: showTx, at: Date.now(), coverage: keyCoverage(text, chunk.flatMap((s) => s.keys)) };
    if (AI.sample && aiStatus === "ready") {
      try { at.fb = normInterp(await AI.json(interpCheckPrompt(sess, chunk, text, res.attempts, replays, showTx, settings))); at.mode = "ai"; }
      catch (e) { setErr(aiErrorText(e)); if (e && (e.code === "rate_limited" || e.code === "bad_output")) { setBusy(false); return; } at.mode = "local"; }
    } else at.mode = "local";
    const results = sess.results.map((r, i) => (i === sess.idx ? { attempts: [...r.attempts, at] } : r));
    const ns = { ...sess, results, turns: sess.turns.includes(sess.idx) ? sess.turns : [...sess.turns, sess.idx] };
    setSess(ns); saveHistory(histEntry(ns));
    app.recordInterp(ns, sess.idx, at);
    if (at.fb) app.addNotes(at.fb.vocab.map((v) => ({ type: ja ? "term" : "expression", title: v.term, reading: v.reading, meaning: v.meaning, example: src, source: "Interpreting: " + sess.title })));
    setDraft(""); setRetrying(false); setShowTx(false); setBusy(false);
  }
  const next = () => { if (sess.idx < total - 1) setSess({ ...sess, idx: sess.idx + 1 }); else setSess({ ...sess, done: true }); };
  const startRetry = (pre) => { setDraft(pre); setRetrying(true); setErr(""); setReplays(0); setShowTx(false); setTimeout(() => taRef.current && taRef.current.focus(), 40); };
  const finish = () => { if (sess.turns.length) toast("Saved to Progress."); setSess(null); };

  if (sess.done) {
    const h = histEntry(sess);
    return html`<div className="card">
      <div className="row between wrap gap8"><h2>${sess.title}</h2>${h.avgScore != null ? html`<${ScoreRing} score=${h.avgScore} />` : null}</div>
      <p className="muted small">${h.turns.length} of ${total} segments interpreted${h.improvement != null ? ` · average gain from retries ${h.improvement >= 0 ? "+" : ""}${h.improvement}` : ""}. Segments below your pass mark were added to Review › Mistakes.</p>
      <div className="att-trail small">${sess.chunks.map((c, i) => { const a = sess.results[i].attempts, l = a[a.length - 1]; return html`<span key=${i} className="chip">#${i + 1}: ${!l ? "skipped" : l.fb ? l.fb.score : l.coverage.filter((x) => x.hit).length + "/" + l.coverage.length}</span>`; })}</div>
      <div className="row gap8 wrap mt"><${Btn} kind="primary" onClick=${finish}>Finish</${Btn}><${Btn} onClick=${() => setSess({ ...sess, done: false, idx: 0 })}>Go through again</${Btn}><${Btn} onClick=${() => app.go("review")}>Open Review</${Btn}></div>
    </div>`;
  }

  return html`<div className="conv">
    <div className="conv-head card">
      <div>
        <div className="row gap8 wrap"><${Pill}>${ja ? "日本語 → Tiếng Việt" : "English → Tiếng Việt"}</${Pill}><${Pill}>${sess.level}</${Pill}><${Pill}>${sess.chunkSize === 3 ? "3 sentences / segment" : "1 sentence / segment"}</${Pill}><${Pill}>${sess.rate.toFixed(1)}×</${Pill}><${ModeBadge} /></div>
        <h2>${sess.title}</h2>${sess.setting ? html`<p className="muted small">${sess.setting}</p>` : null}
        <div className="seg-dots" aria-label=${"Segment " + (sess.idx + 1) + " of " + total}>${sess.chunks.map((c, i) => { const a = sess.results[i].attempts; return html`<button type="button" key=${i} className=${"sd" + (i === sess.idx ? " cur" : "") + (a.length ? " done" : "")} onClick=${() => setSess({ ...sess, idx: i })} title=${"Segment " + (i + 1)}>${i + 1}</button>`; })}</div>
      </div>
      <div className="col gap8 end">${confirmEnd ? html`<div className="confirm small">End this script? Your checked segments are already saved.<div className="row gap8"><${Btn} kind="primary sm" onClick=${finish}>End</${Btn}><${Btn} kind="sm" onClick=${() => setConfirmEnd(false)}>Keep going</${Btn}></div></div>` : html`<${Btn} kind="sm" onClick=${() => setConfirmEnd(true)}>End session</${Btn}>`}</div>
    </div>

    <div className="card listen">
      <div className="row between wrap gap8">
        <b>Segment ${sess.idx + 1} of ${total}</b>
        <span className="muted small">Played ${replays}×${showTx ? " · transcript shown" : ""}</span>
      </div>
      <div className="row gap8 wrap">
        <${PlayBtn} kind="primary" text=${src} lang=${sess.lang} rate=${sess.rate} onPlay=${() => setReplays((r) => r + 1)} label=${replays ? "Play again" : "Play audio"} />
        ${chunk.length > 1 ? chunk.map((s, i) => html`<${PlayBtn} key=${i} kind="sm" text=${s.text} lang=${sess.lang} rate=${sess.rate} onPlay=${() => setReplays((r) => r + 1)} label=${"Sentence " + (i + 1)} />`) : null}
        <${PlayBtn} kind="sm" text=${src} lang=${sess.lang} rate=${Math.max(0.7, sess.rate - 0.2)} onPlay=${() => setReplays((r) => r + 1)} label="Slower" />
        <${Btn} kind="ghost sm" onClick=${() => setShowTx(!showTx)}>${showTx ? "Hide transcript" : "Show transcript (hint)"}</${Btn}>
      </div>
      ${showTx ? html`<div className="tx">${chunk.map((s, i) => html`<p key=${i} className=${ja ? "jp" : ""}><${Ruby} text=${s.fu} show=${settings.furigana} /></p>`)}</div>` : null}
    </div>

    ${!last || retrying ? html`<div className="card composer">
      <label htmlFor="ip-input" className="small b">${last ? `Retry · attempt ${res.attempts.length + 1}` : "Your Vietnamese interpretation"}</label>
      <textarea id="ip-input" ref=${taRef} rows="3" value=${draft} onChange=${(e) => setDraft(e.target.value)} onKeyDown=${(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); check(); } }} placeholder="Nghe xong, nói hoặc gõ bản dịch tiếng Việt…"></textarea>
      ${err ? html`<p className="err small">${err}</p>` : null}
      <div className="row between wrap gap8"><span className="row gap8"><${MicBtn} onText=${(t) => setDraft((d) => (d ? d + " " : "") + t)} id="ip" />${last ? html`<${Btn} kind="ghost sm" onClick=${() => { setRetrying(false); setDraft(""); }}>Cancel</${Btn}>` : null}</span>
        <span className="row gap8"><span className="muted tiny">Ctrl/⌘ + Enter</span><${Btn} kind="primary" onClick=${check} disabled=${!draft.trim() || busy}>${busy ? "Checking…" : "Check interpretation"}</${Btn}></span></div>
    </div>` : null}

    ${last ? html`<div className="col gap8">
      <div className="card"><div className="muted tiny">Your interpretation · attempt ${res.attempts.length} · played ${last.replays}×${last.sawTranscript ? " · used transcript" : ""}</div><p>${last.text}</p></div>
      ${err && !retrying ? html`<p className="err small">${err}</p>` : null}
      <${InterpFeedback} at=${last} prev=${res.attempts[res.attempts.length - 2]} chunk=${chunk} lang=${sess.lang} />
      ${!retrying ? html`<div className="row gap8 wrap actions">
        <${Btn} kind="primary" icon="arrow" onClick=${next}>${sess.idx < total - 1 ? "Next segment" : "See results"}</${Btn}>
        <${Btn} icon="retry" onClick=${() => startRetry("")}>Listen & retry</${Btn}>
        <${Btn} onClick=${() => startRetry(last.text)}>Edit my interpretation</${Btn}>
      </div>` : null}
    </div>` : null}
  </div>`;
}

function InterpFeedback({ at, prev, chunk, lang }) {
  const { settings } = useApp();
  const f = at.fb, cov = at.coverage, hits = cov.filter((c) => c.hit).length;
  const delta = f && prev && prev.fb ? f.score - prev.fb.score : null;
  const passed = f ? f.score >= settings.passScore : hits === cov.length;
  return html`<div className="fb card">
    ${f ? html`<div className="fb-top"><${ScoreRing} score=${f.score} /><div className="grow">
        <p className="verdict">${f.verdict}${delta != null ? html`<span className=${"delta " + (delta >= 0 ? "up" : "down")}>${delta >= 0 ? "+" : ""}${delta} vs last attempt</span>` : null}</p>
        <${Bar} label="Accuracy" value=${f.accuracy} max=${50} /><${Bar} label="Completeness" value=${f.completeness} max=${30} /><${Bar} label="Delivery" value=${f.delivery} max=${20} />
      </div></div>`
      : html`<div className="row between wrap"><h3>Local check</h3><${Pill} tone="warn">Keyword match · not AI</${Pill}></div><p className="muted small">Without AI, the app only checks whether key ideas appear in your interpretation. Correct wording can still miss a keyword, so this is not a grade.</p>`}
    <div className="fb-sec"><h4>Key ideas ${hits}/${cov.length}</h4><div className="row gap8 wrap">${cov.map((c, i) => html`<span key=${i} className=${"chip " + (c.hit ? "hit" : "miss")}>${c.hit ? "✓" : "–"} ${c.key}</span>`)}</div></div>
    ${f && f.missed.length ? html`<div className="fb-sec"><h4>Missed</h4><ul className="corr">${f.missed.map((m, i) => html`<li key=${i}>${m}</li>`)}</ul></div>` : null}
    ${f && f.errors.length ? html`<div className="fb-sec"><h4>Corrections</h4><ul className="corr">${f.errors.map((e, i) => html`<li key=${i}>${e.heard ? html`<div className=${"small" + (lang === "ja" ? " jp" : "")}>${e.heard}</div>` : null}<div>${e.learner ? html`<s>${e.learner}</s> → ` : "→ "}<b>${e.fix}</b></div><div className="muted small">${e.explanation}</div></li>`)}</ul></div>` : null}
    ${f && f.model ? html`<div className="fb-sec"><h4>Model interpretation</h4><div className="sample">${f.model}</div></div>` : null}
    <div className="fb-sec"><h4>Transcript & reference</h4>${chunk.map((s, i) => html`<div key=${i} className="txr"><div className=${lang === "ja" ? "jp" : ""}><${Ruby} text=${s.fu} show=${settings.furigana} /> <${SpeakBtn} text=${s.text} lang=${lang} /></div><div className="muted small">${s.vi}</div></div>`)}</div>
    ${f && f.tips ? html`<div className="fb-sec"><h4>${settings.feedbackLang === "en" ? "Listening tip" : "Mẹo nghe"}</h4><p className="small">${f.tips}</p></div>` : null}
    ${f && f.vocab.length ? html`<div className="fb-sec"><h4>Key vocabulary</h4><ul className="alts">${f.vocab.map((v, i) => html`<li key=${i}><span><b className=${lang === "ja" ? "jp" : ""}>${v.term}</b>${v.reading ? html` <span className="muted">(${v.reading})</span>` : null} — ${v.meaning}</span><span className="row"><${SpeakBtn} text=${v.term} lang=${lang} /><${SaveBtn} item=${{ ...v, lang, tag: lang === "ja" ? "it-term" : "expression", source: "Interpreting" }} /></span></li>`)}</ul></div>` : null}
    <p className="small muted fb-sec">${passed ? "Passed." : "Below your pass mark — added to Review › Mistakes so you can listen again later."}</p>
  </div>`;
}

/* ======================================================================
   Review: mistakes (câu sai) & knowledge notebook (sổ kiến thức)
   ====================================================================== */
const exSnap = (ex) => ({ id: ex.id, level: ex.level, topic: ex.topic, fu: ex.fu, vi: ex.vi, keys: ex.keys, grammar: ex.grammar, terms: ex.terms, custom: !!ex.custom });
const hasJa = (s) => /[\u3040-\u30ff\u4e00-\u9faf]/.test(str(s));
function mergeNotes(notes, items) {
  const out = notes.slice();
  for (const it of items) {
    if (!it || !str(it.title).trim()) continue;
    const key = it.type + "|" + str(it.title).trim();
    const i = out.findIndex((n) => n.key === key);
    if (i >= 0) {
      const n = out[i], known = it.source && n.sources.includes(it.source);
      out[i] = { ...n, meaning: n.meaning || it.meaning || "", reading: n.reading || it.reading || "", detail: it.detail || n.detail || "", wrong: it.wrong || n.wrong || "",
        example: n.example || it.example || "", level: n.level || it.level || "", sources: it.source && !known ? [...n.sources, it.source] : n.sources, seen: n.seen + (known ? 0 : 1), updatedAt: Date.now() };
    } else {
      out.unshift({ id: uid(), key, type: it.type, title: str(it.title).trim(), reading: it.reading || "", meaning: it.meaning || "", detail: it.detail || "", wrong: it.wrong || "", example: it.example || "", level: it.level || "",
        sources: it.source ? [it.source] : [], seen: 1, myNote: it.myNote || "", learned: false, createdAt: Date.now(), updatedAt: Date.now() });
    }
  }
  return out;
}
function translationNotes(ex, fb) {
  const source = ex.topic + " (" + ex.level + ")", example = plain(ex.fu);
  const g = (fb && fb.grammar.length ? fb.grammar : arr(ex.grammar)).map((x) => ({ type: "grammar", title: x.pattern, meaning: x.meaning, detail: x.note || "", level: x.level, example, source }));
  const t = (fb && fb.terms.length ? fb.terms : arr(ex.terms)).map((x) => ({ type: "term", title: x.term, reading: x.reading, meaning: x.meaning, example, source }));
  const l = fb ? fb.issues.filter((i) => i.fix).map((i) => ({ type: "lesson", title: i.source_part || i.fix, wrong: i.learner_part, meaning: i.fix, detail: i.explanation, example, source })) : [];
  return [...g, ...t, ...l];
}
function translationMistake(prev, ex, at, passScore) {
  const passed = at.fb ? at.fb.score >= passScore : at.coverage.every((c) => c.hit);
  if (!prev && passed) return null;
  const hits = at.coverage.filter((c) => c.hit).length;
  const base = prev || { id: "tr-" + ex.id, type: "translation", createdAt: Date.now(), wrongCount: 0, attempts: [], issues: [] };
  return { ...base, ex: exSnap(ex), lastAnswer: at.text, lastScore: at.fb ? at.fb.score : null, coverage: hits + "/" + at.coverage.length,
    missed: at.coverage.filter((c) => !c.hit).map((c) => c.key), issues: at.fb ? at.fb.issues : passed ? [] : arr(base.issues),
    improved: at.fb ? at.fb.improved : base.improved || "", mode: at.mode, status: passed ? "fixed" : "open", wrongCount: base.wrongCount + (passed ? 0 : 1),
    attempts: [...arr(base.attempts), { text: at.text, score: at.fb ? at.fb.score : null, coverage: hits + "/" + at.coverage.length, at: at.at }].slice(-10), updatedAt: Date.now() };
}
const corrKey = (c) => (str(c.original) + "→" + str(c.corrected)).toLowerCase().replace(/\s+/g, " ").trim();
function correctionMistakes(list, items) {
  const out = list.slice();
  for (const it of items) {
    if (!it || !str(it.corrected).trim()) continue;
    const id = (it.type === "grammar" ? "gp-" : "cv-") + corrKey(it);
    const i = out.findIndex((m) => m.id === id);
    if (i >= 0) out[i] = { ...out[i], wrongCount: out[i].wrongCount + 1, status: "open", updatedAt: Date.now() };
    else out.unshift({ id, type: it.type, original: str(it.original), corrected: str(it.corrected), explanation: str(it.explanation), context: str(it.context), lang: it.lang || "en", natural: str(it.natural), source: str(it.source), status: "open", wrongCount: 1, createdAt: Date.now(), updatedAt: Date.now() });
  }
  return out;
}
function similarity(a, b) {
  const A = normCmp(a), B = normCmp(b);
  if (!A || !B) return 0; if (A === B) return 1; if (A.length < 2 || B.length < 2) return 0;
  const grams = (x) => { const m = new Map(); for (let i = 0; i < x.length - 1; i++) { const g = x.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
  const ga = grams(A), gb = grams(B); let inter = 0; ga.forEach((v, k) => { inter += Math.min(v, gb.get(k) || 0); });
  return (2 * inter) / (A.length - 1 + B.length - 1);
}
const normCmp = (s) => str(s).toLowerCase().replace(/[\s。、.,!?！？「」"“”'’]/g, "");

function Review() {
  const { mistakes, notes } = useApp();
  const [tab, setTab] = useState("mistakes");
  const open = mistakes.filter((m) => m.status === "open").length;
  return html`<div>
    <${PageHead} title="Review" sub="Sentences to redo and a knowledge notebook, both filled in automatically as you practice." />
    <div className="tabs">
      <button type="button" className=${tab === "mistakes" ? "on" : ""} onClick=${() => setTab("mistakes")}>Mistakes · Câu sai (${open})</button>
      <button type="button" className=${tab === "notebook" ? "on" : ""} onClick=${() => setTab("notebook")}>Knowledge notebook · Sổ kiến thức (${notes.length})</button>
    </div>
    ${tab === "mistakes" ? html`<${Mistakes} />` : html`<${Notebook} />`}
  </div>`;
}

function Mistakes() {
  const { mistakes, setMistakes, settings } = useApp();
  const [st, setSt] = useState("open"); const [ty, setTy] = useState("all");
  const list = mistakes.filter((m) => (st === "all" || m.status === st) && (ty === "all" || m.type === ty)).sort((a, b) => b.updatedAt - a.updatedAt);
  const upd = (id, patch) => setMistakes((ms) => ms.map((m) => (m.id === id ? { ...m, ...patch, updatedAt: Date.now() } : m)));
  const del = (id) => setMistakes((ms) => ms.filter((m) => m.id !== id));
  const cnt = (s) => mistakes.filter((m) => s === "all" || m.status === s).length;
  return html`<div>
    <div className="row between wrap gap8">
      <div className="tabs sm">${[["open", "To review"], ["fixed", "Fixed"], ["all", "All"]].map(([k, l]) => html`<button type="button" key=${k} className=${st === k ? "on" : ""} onClick=${() => setSt(k)}>${l} (${cnt(k)})</button>`)}</div>
      <div className="tabs sm">${[["all", "All types"], ["translation", "Translation"], ["interpreting", "Interpreting"], ["conversation", "Speaking"], ["grammar", "Grammar"]].map(([k, l]) => html`<button type="button" key=${k} className=${ty === k ? "on" : ""} onClick=${() => setTy(k)}>${l}</button>`)}</div>
    </div>
    ${list.length ? html`<div className="mlist mt8">${list.map((m) => (m.type === "translation" || m.type === "interpreting" ? html`<${TrMistake} key=${m.id} m=${m} upd=${upd} del=${del} />` : html`<${CorrMistake} key=${m.id} m=${m} upd=${upd} del=${del} />`))}</div>`
      : html`<div className="card mt8"><p className="muted small">${mistakes.length ? "Nothing in this view." : `No mistakes yet. A translation lands here when it scores below ${settings.passScore} (or misses key points in local mode). Corrections the AI makes to what you say in conversations and grammar practice land here too.`}</p></div>`}
  </div>`;
}

function TrMistake({ m, upd, del }) {
  const { settings, openExercise } = useApp();
  const [show, setShow] = useState(false); const [tx, setTx] = useState(false);
  const ex = m.ex, ip = m.type === "interpreting";
  return html`<div className="card m">
    <div className="row between wrap gap8">
      <span className="row gap8 wrap"><${Pill} tone="blue">${ex.level}</${Pill}><span className="muted small">${ex.topic} · ${ip ? "Interpreting " + (m.lang === "ja" ? "日本語" : "English") : "Translation"}</span><${Pill} tone=${m.status === "open" ? "warn" : "ok"}>${m.status === "open" ? "To review" : "Fixed"}</${Pill}></span>
      <span className="muted tiny">Wrong ${m.wrongCount}× · ${fmtDate(m.updatedAt)}</span>
    </div>
    ${!ip || tx || show ? html`<p className=${"src-jp sm" + (ip && m.lang === "en" ? " en" : "")}><${Ruby} text=${ex.fu} show=${settings.furigana} /></p>` : html`<p className="muted small">Listen first and interpret in your head, then compare with your last answer.</p>`}
    <div className=${"m-ans" + (m.status === "fixed" ? " ok" : "")}><div className="muted tiny">Your last ${ip ? "interpretation" : "translation"} · ${m.lastScore != null ? m.lastScore + "/100" : m.coverage + " key points (local check)"}</div><div>${m.lastAnswer}</div></div>
    ${m.missed && m.missed.length ? html`<div className="row gap8 wrap small"><span className="muted">Missed:</span>${m.missed.map((k, i) => html`<span key=${i} className="chip miss">– ${k}</span>`)}</div>` : null}
    ${show ? html`<div className="col gap8">
      ${m.issues.length ? html`<div><h4>Corrections</h4><ul className="corr">${m.issues.map((i, k) => html`<li key=${k}>${i.source_part ? html`<div className="jp small">${i.source_part}</div>` : null}<div>${i.learner_part ? html`<s>${i.learner_part}</s> → ` : "→ "}<b>${i.fix}</b></div><div className="muted small">${i.explanation}</div></li>`)}</ul></div>` : null}
      ${m.improved ? html`<div><h4>Improved version of your translation</h4><div className="sample">${m.improved}</div></div>` : null}
      <div><h4>Reference ${ip ? "interpretation" : "translation"}</h4><div className="sample">${ex.vi}</div></div>
      ${m.attempts && m.attempts.length > 1 ? html`<div className="att-trail small">${m.attempts.map((a, i) => html`<span key=${i} className="chip">#${i + 1}: ${a.score != null ? a.score : a.coverage}</span>`)}</div>` : null}
    </div>` : null}
    <div className="row gap8 wrap">
      ${ip ? html`<${PlayBtn} kind="primary sm" text=${plain(ex.fu)} lang=${m.lang} rate=${1} label="Listen again" />${!show ? html`<${Btn} kind="sm" onClick=${() => setTx(!tx)}>${tx ? "Hide transcript" : "Show transcript"}</${Btn}>` : null}`
        : html`<${Btn} kind="primary sm" icon="retry" onClick=${() => openExercise(ex.id)}>Redo this sentence</${Btn}>`}
      <${Btn} kind="sm" onClick=${() => setShow(!show)}>${show ? "Hide answer" : "Show corrections & answer"}</${Btn}>
      <${Btn} kind="sm" onClick=${() => upd(m.id, { status: m.status === "open" ? "fixed" : "open" })}>${m.status === "open" ? "Mark as fixed" : "Review again"}</${Btn}>
      <button type="button" className="icon-btn" title="Delete" aria-label="Delete mistake" onClick=${() => del(m.id)}><${Icon} d=${IC.trash} size=${15} /></button>
    </div>
  </div>`;
}

function CorrMistake({ m, upd, del }) {
  const { toast } = useApp();
  const [t, setT] = useState(""); const [res, setRes] = useState(null); const [show, setShow] = useState(false);
  const [sim, setSim] = useState(null);
  const check = () => { if (!t.trim()) return; const sc = similarity(t, m.corrected); setSim(Math.round(sc * 100)); const ok = sc >= 0.85; setRes(ok); if (ok) { upd(m.id, { status: "fixed", drilled: (m.drilled || 0) + 1 }); setShow(true); toast("Correct! Moved to Fixed."); } };
  const reveal = show || m.status === "fixed";
  return html`<div className="card m">
    <div className="row between wrap gap8">
      <span className="row gap8 wrap"><${Pill}>${m.type === "grammar" ? "Grammar practice" : "Speaking"}</${Pill}><${Pill}>${m.lang === "ja" ? "日本語" : "English"}</${Pill}><${Pill} tone=${m.status === "open" ? "warn" : "ok"}>${m.status === "open" ? "To review" : "Fixed"}</${Pill}></span>
      <span className="muted tiny">${m.source} · wrong ${m.wrongCount}×</span>
    </div>
    ${m.context ? html`<div className="muted small">Partner said: ${m.context}</div>` : null}
    <div className="m-ans"><div className="muted tiny">You wrote</div><div className=${m.lang === "ja" ? "jp" : ""}>${m.original || "—"}</div></div>
    ${reveal ? html`<div><div className="sample"><b>${m.corrected}</b><${SpeakBtn} text=${m.corrected} lang=${m.lang} /></div><p className="small mt8">${m.explanation}</p>${m.natural ? html`<p className="small muted"><b>Natural full answer:</b> ${m.natural}</p>` : null}</div>`
      : html`<p className="muted small">Say or type the corrected version from memory, then check. (Checked by text similarity ≥ 85%, not AI.)</p>`}
    <div className="row gap8">
      <${MicBtn} onText=${(x) => { setT((d) => (d ? d + " " : "") + x); setRes(null); }} id=${"drill-" + m.id} />
      <input className="grow" value=${t} onChange=${(e) => { setT(e.target.value); setRes(null); }} onKeyDown=${(e) => { if (e.key === "Enter") { e.preventDefault(); check(); } }} placeholder="Type the correct version…" aria-label="Type the correct version" />
      <${Btn} kind="sm" onClick=${check} disabled=${!t.trim()}>Check</${Btn}>
    </div>
    ${res === true ? html`<p className="ok-t small">Correct — marked as fixed.</p>` : res === false ? html`<p className="err small">${sim}% similar — not quite yet.${!reveal ? html` <button type="button" className="link small" onClick=${() => setShow(true)}>Show answer</button>` : null}</p>` : null}
    <div className="row gap8 wrap">
      ${!reveal ? html`<${Btn} kind="sm" onClick=${() => setShow(true)}>Show answer</${Btn}>` : null}
      <${Btn} kind="sm" onClick=${() => upd(m.id, { status: m.status === "open" ? "fixed" : "open" })}>${m.status === "open" ? "Mark as fixed" : "Review again"}</${Btn}>
      <button type="button" className="icon-btn" title="Delete" aria-label="Delete mistake" onClick=${() => del(m.id)}><${Icon} d=${IC.trash} size=${15} /></button>
    </div>
  </div>`;
}

const NOTE_TYPES = [["all", "All"], ["grammar", "Grammar"], ["term", "IT terms"], ["lesson", "Lessons from mistakes"], ["expression", "Expressions"], ["note", "My notes"]];
const NOTE_LABEL = { grammar: "Grammar", term: "IT term", lesson: "Lesson", expression: "Expression", note: "My note" };
function Notebook() {
  const { notes, setNotes, toast } = useApp();
  const [q, setQ] = useState(""); const [ty, setTy] = useState("all"); const [quiz, setQuiz] = useState(false); const [hideLearned, setHideLearned] = useState(false);
  const [revealed, setRevealed] = useState({}); const [adding, setAdding] = useState(false); const [form, setForm] = useState({ title: "", meaning: "" });
  const t = q.trim().toLowerCase();
  const list = notes.filter((n) => (ty === "all" || n.type === ty) && (!hideLearned || !n.learned) && (!t || [n.title, n.reading, n.meaning, n.detail, n.myNote, n.example].join(" ").toLowerCase().includes(t)));
  const upd = (id, patch) => setNotes((ns) => ns.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)));
  const del = (id) => setNotes((ns) => ns.filter((n) => n.id !== id));
  const add = (e) => { e.preventDefault(); if (!form.title.trim()) return; setNotes((ns) => mergeNotes(ns, [{ type: "note", title: form.title, meaning: form.meaning, source: "Manual" }])); setForm({ title: "", meaning: "" }); setAdding(false); toast("Added to your notebook."); };
  const copy = () => navigator.clipboard.writeText(list.map((n) => `[${NOTE_LABEL[n.type]}] ${n.title}${n.reading ? " (" + n.reading + ")" : ""}${n.wrong ? " | sai: " + n.wrong : ""} — ${n.meaning}${n.detail ? " | " + n.detail : ""}${n.myNote ? " | Ghi chú: " + n.myNote : ""}`).join("\n")).then(() => toast("Copied " + list.length + " notes.")).catch(() => toast("Copy was blocked by the browser."));
  const counts = Object.fromEntries(NOTE_TYPES.map(([k]) => [k, notes.filter((n) => k === "all" || n.type === k).length]));
  return html`<div>
    <div className="row gap8 wrap">
      <input className="search grow" value=${q} onChange=${(e) => setQ(e.target.value)} placeholder="Search grammar, terms, lessons, your notes" aria-label="Search notebook" />
      <label className="tog small"><input type="checkbox" checked=${quiz} onChange=${(e) => { setQuiz(e.target.checked); setRevealed({}); }} /> Quiz mode (hide meanings)</label>
      <label className="tog small"><input type="checkbox" checked=${hideLearned} onChange=${(e) => setHideLearned(e.target.checked)} /> Hide learned</label>
    </div>
    <div className="row between wrap gap8 mt8">
      <div className="tabs sm">${NOTE_TYPES.map(([k, l]) => html`<button type="button" key=${k} className=${ty === k ? "on" : ""} onClick=${() => setTy(k)}>${l} (${counts[k]})</button>`)}</div>
      <div className="row gap8">${list.length ? html`<${Btn} kind="sm" icon="copy" onClick=${copy}>Copy</${Btn}>` : null}<${Btn} kind="sm" icon="plus" onClick=${() => setAdding(!adding)}>Add note</${Btn}></div>
    </div>
    ${adding ? html`<form className="card mt8 form" onSubmit=${add}>
      <input value=${form.title} onChange=${(e) => setForm({ ...form, title: e.target.value })} placeholder="What to remember (word, pattern, rule…)" aria-label="Note title" />
      <textarea rows="2" value=${form.meaning} onChange=${(e) => setForm({ ...form, meaning: e.target.value })} placeholder="Meaning, explanation or example" aria-label="Note content"></textarea>
      <div className="row gap8"><${Btn} kind="primary sm" type="submit" disabled=${!form.title.trim()}>Save note</${Btn}><${Btn} kind="ghost sm" onClick=${() => setAdding(false)}>Cancel</${Btn}></div>
    </form>` : null}
    ${list.length ? html`<div className="nlist mt8">${list.map((n) => html`<${NoteCard} key=${n.id} n=${n} upd=${upd} del=${del} hidden=${quiz && !revealed[n.id]} reveal=${() => setRevealed({ ...revealed, [n.id]: true })} />`)}</div>`
      : html`<div className="card mt8"><p className="muted small">${notes.length ? "Nothing matches." : "Your notebook fills itself: every translation you check adds its grammar points and IT terms, AI corrections become lessons, and useful expressions from conversations are kept. You can also add your own notes."}</p></div>`}
  </div>`;
}

function NoteCard({ n, upd, del, hidden, reveal }) {
  const [edit, setEdit] = useState(false); const [txt, setTxt] = useState(n.myNote || "");
  const lang = hasJa(n.title) ? "ja" : "en";
  return html`<div className=${"card g" + (n.learned ? " learned" : "")}>
    <div className="row between gap8">
      <span className="row gap8 wrap"><b className=${"note-t" + (lang === "ja" ? " jp" : "")}>${n.title}</b>${n.reading ? html`<span className="muted small">${n.reading}</span>` : null}</span>
      <span className="row"><${SpeakBtn} text=${n.title} lang=${lang} /><button type="button" className="icon-btn" title="Delete" aria-label="Delete note" onClick=${() => del(n.id)}><${Icon} d=${IC.trash} size=${15} /></button></span>
    </div>
    <div className="row gap8 wrap"><${Pill} tone="blue">${NOTE_LABEL[n.type] || n.type}</${Pill}>${n.level ? html`<${Pill}>${n.level}</${Pill}>` : null}${n.seen > 1 ? html`<span className="muted tiny">seen in ${n.seen} exercises</span>` : null}</div>
    ${hidden ? html`<button type="button" className="reveal" onClick=${reveal}>Show meaning</button>`
      : html`<div>${n.wrong ? html`<s className="err">${n.wrong}</s> → ` : null}${n.meaning ? html`<b>${n.meaning}</b>` : null}${n.detail ? html`<div className="muted small">${n.detail}</div>` : null}</div>`}
    ${n.example && !hidden ? html`<div className="ex small jp">${n.example}</div>` : null}
    ${edit ? html`<div><textarea rows="2" value=${txt} onChange=${(e) => setTxt(e.target.value)} placeholder="Your own note…" aria-label="Your note"></textarea><div className="row gap8"><${Btn} kind="primary sm" onClick=${() => { upd(n.id, { myNote: txt.trim() }); setEdit(false); }}>Save</${Btn}><${Btn} kind="ghost sm" onClick=${() => { setTxt(n.myNote || ""); setEdit(false); }}>Cancel</${Btn}></div></div>`
      : n.myNote ? html`<div className="mynote small"><b>My note:</b> ${n.myNote} <button type="button" className="link small" onClick=${() => setEdit(true)}>Edit</button></div>`
      : html`<button type="button" className="link small" onClick=${() => setEdit(true)}>+ Add my note</button>`}
    <div className="row between wrap gap8 tiny muted"><span>${n.sources.length ? "From: " + n.sources.slice(0, 3).join(", ") + (n.sources.length > 3 ? "…" : "") : ""}</span><label className="tog"><input type="checkbox" checked=${!!n.learned} onChange=${() => upd(n.id, { learned: !n.learned })} /> Learned</label></div>
  </div>`;
}

/* ======================================================================
   Dashboard, Progress, Vocabulary, Settings
   ====================================================================== */
function stats(history) {
  const scored = history.filter((h) => h.avgScore != null);
  const last10 = scored.slice(0, 10);
  const avg = last10.length ? Math.round(last10.reduce((a, h) => a + h.avgScore, 0) / last10.length) : null;
  const imps = history.filter((h) => h.improvement != null).map((h) => h.improvement);
  const days = new Set(history.map((h) => today(h.endedAt || h.startedAt)));
  let streak = 0; const d = new Date();
  if (!days.has(today(d.getTime()))) d.setDate(d.getDate() - 1);
  while (days.has(today(d.getTime()))) { streak++; d.setDate(d.getDate() - 1); }
  const answered = history.reduce((n, h) => n + (h.turns ? h.turns.length : 1), 0);
  return { avg, imp: imps.length ? Math.round(imps.reduce((a, b) => a + b, 0) / imps.length) : null, streak, sessions: history.length, answered };
}
const MODULES = [["dashboard", "Dashboard", "home"], ["speaking", "Speaking practice", "mic"], ["smalltalk", "Small talk", "chat"], ["it-japanese", "IT Japanese Lab", "code"], ["interpreting", "Interpreting", "headphones"], ["interview", "Interview prep", "user"], ["scenarios", "Workplace scenarios", "brief"], ["progress", "Progress", "chart"], ["review", "Review", "list"], ["vocabulary", "Vocabulary", "book"], ["preferences", "Settings", "gear"]];
const MOD_NAME = { speaking: "Speaking", smalltalk: "Small talk", "it-japanese": "IT Japanese", interpreting: "Interpreting", interview: "Interview", scenarios: "Scenarios" };

function Dashboard() {
  const { history, vocab, go, sessions, aiStatus, micMode, ttsMode, mistakes, notes } = useApp();
  const openM = mistakes.filter((m) => m.status === "open").length;
  const open = Object.values(sessions);
  const s = stats(history);
  return html`<div>
    <${PageHead} title="Dashboard" sub="Practice workplace English and IT Japanese every day." />
    ${open.map((a) => html`<div key=${a.id} className="card resume row between wrap gap8"><div><div className="muted tiny">Unfinished · ${MOD_NAME[a.module] || a.module}</div><b>${a.title}</b> <span className="muted small">· ${a.turns.length} turns answered</span></div><${Btn} kind="primary" icon="arrow" onClick=${() => go(a.module)}>Resume</${Btn}></div>`)}
    ${openM || notes.length ? html`<div className="card row between wrap gap8 dash-review"><div><div className="muted tiny">Review</div><b>${openM} sentence${openM === 1 ? "" : "s"} to redo</b> <span className="muted small">· ${notes.length} items in your knowledge notebook</span></div><${Btn} kind="sm" icon="arrow" onClick=${() => go("review")}>Review now</${Btn}></div>` : null}
    <div className="kpis">
      <div className="kpi"><span className="muted small">Avg AI score (last 10)</span><b>${s.avg != null ? s.avg : "—"}</b></div>
      <div className="kpi"><span className="muted small">Avg gain from retries</span><b>${s.imp != null ? (s.imp >= 0 ? "+" : "") + s.imp : "—"}</b></div>
      <div className="kpi"><span className="muted small">Day streak</span><b>${s.streak}</b></div>
      <div className="kpi"><span className="muted small">Answers practiced</span><b>${s.answered}</b></div>
      <div className="kpi"><span className="muted small">Saved items</span><b>${vocab.length}</b></div>
    </div>
    <h3 className="mt">Start practicing</h3>
    <div className="grid2">
      ${[["smalltalk", "Small talk (daily)", "A few relaxed minutes with a friendly coworker, in English or Japanese."], ["speaking", "Speaking practice", "Stand-ups, introductions, delays, asking for advice, phone calls."], ["it-japanese", "IT Japanese Lab", "Translate N2–N1 requirements and clarify them."], ["interpreting", "Interpreting", "Listen to Japanese (IT, 報連相, meetings) or English (news, politics, economy, jobs) and interpret into Vietnamese."], ["interview", "Interview prep", "BA, Sales/BD and Customer Service mock interviews."], ["scenarios", "Workplace scenarios", "Meetings, negotiations, complaints, incidents."]].map(([k, t, d]) => html`<button type="button" key=${k} className="card tile" onClick=${() => go(k)}><b>${t}</b><span className="small muted">${d}</span><span className="tile-f small"><span></span><span className="go">Open <${Icon} d=${IC.arrow} size=${14} /></span></span></button>`)}
    </div>
    <div className="grid2 mt">
      <div className="card"><h3>Recent activity</h3>
        ${history.length ? html`<ul className="recent">${history.slice(0, 5).map((h) => html`<li key=${h.id}><span><b>${h.title}</b><span className="muted small"> · ${MOD_NAME[h.module] || h.module} · ${fmtDate(h.endedAt)}</span></span><span>${h.avgScore != null ? html`<${Pill} tone="blue">${h.avgScore}</${Pill}>` : html`<${Pill}>${h.coverage || "local"}</${Pill}>`}</span></li>`)}</ul>` : html`<p className="muted small">No sessions yet. Your history appears here after you finish a session or check a translation.</p>`}
        ${history.length ? html`<button type="button" className="link small" onClick=${() => go("progress")}>See all progress</button>` : null}
      </div>
      <div className="card"><h3>What's working right now</h3>
        <ul className="status">
          <li><span>AI feedback (Claude)</span>${aiStatus === "ready" ? html`<${Pill} tone="ok">Available</${Pill}>` : aiStatus === "checking" ? html`<${Pill}>Checking</${Pill}>` : html`<${Pill} tone="warn">${aiStatus === "denied" ? "Declined" : "Unavailable"}</${Pill}>`}</li>
          <li><span>Speech-to-text</span>${micMode === "ready" ? html`<${Pill} tone="ok">Available</${Pill}>` : micMode === "checking" ? html`<${Pill}>Checking</${Pill}>` : html`<${Pill} tone="warn">${micMode === "denied" ? "Declined" : "Unavailable"}</${Pill}>`}</li>
          <li><span>Spoken audio</span>${ttsMode === "claude" ? html`<${Pill} tone="ok">Claude voice</${Pill}>` : ttsMode === "browser" ? html`<${Pill} tone="ok">Browser voice</${Pill}>` : ttsMode === "checking" ? html`<${Pill}>Checking</${Pill}>` : html`<${Pill} tone="warn">Unavailable</${Pill}>`}</li>
          <li><span>Saving history on this device</span>${STORAGE_OK ? html`<${Pill} tone="ok">On</${Pill}>` : html`<${Pill} tone="warn">Blocked — not saved</${Pill}>`}</li>
        </ul>
      </div>
    </div>
  </div>`;
}

function Progress() {
  const { history, setHistory, go } = useApp();
  const [filter, setFilter] = useState("all"); const [open, setOpen] = useState(null); const [confirm, setConfirm] = useState(false);
  const s = stats(history);
  const days = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(today(d.getTime())); }
  const counts = days.map((d) => history.filter((h) => today(h.endedAt) === d).length);
  const maxC = Math.max(1, ...counts);
  const byMod = Object.keys(MOD_NAME).map((m) => { const hs = history.filter((h) => h.module === m); const sc = hs.filter((h) => h.avgScore != null); return { m, n: hs.length, avg: sc.length ? Math.round(sc.reduce((a, h) => a + h.avgScore, 0) / sc.length) : null }; });
  const corrections = history.flatMap((h) => (h.turns ? h.turns.flatMap((t) => t.corrections || []) : h.corrections || []).map((c) => ({ ...c, from: h.title }))).slice(0, 12);
  const list = history.filter((h) => filter === "all" || h.module === filter);
  return html`<div>
    <${PageHead} title="Progress" sub="Scores come only from AI-checked answers. Local-mode practice is counted but not scored." />
    <div className="kpis">
      <div className="kpi"><span className="muted small">Sessions</span><b>${s.sessions}</b></div>
      <div className="kpi"><span className="muted small">Avg AI score (last 10)</span><b>${s.avg != null ? s.avg : "—"}</b></div>
      <div className="kpi"><span className="muted small">Avg gain from retries</span><b>${s.imp != null ? (s.imp >= 0 ? "+" : "") + s.imp : "—"}</b></div>
      <div className="kpi"><span className="muted small">Day streak</span><b>${s.streak}</b></div>
    </div>
    <div className="grid2 mt">
      <div className="card"><h3>Last 14 days</h3>
        <div className="days">${counts.map((c, i) => html`<div key=${i} className="day" title=${days[i] + ": " + c}><span style=${{ height: (c / maxC) * 100 + "%" }} className=${c ? "" : "zero"}></span><em>${days[i].slice(8)}</em></div>`)}</div>
      </div>
      <div className="card"><h3>By module</h3>${byMod.map((x) => html`<div key=${x.m} className="bar-row"><span className="bar-l">${MOD_NAME[x.m]}</span><span className="bar"><span style=${{ width: (x.avg || 0) + "%" }}></span></span><span className="bar-v">${x.avg != null ? x.avg : "—"} · ${x.n}</span></div>`)}<p className="muted tiny">Average AI score · number of sessions</p></div>
    </div>
    <div className="card mt"><h3>Recent corrections</h3>
      ${corrections.length ? html`<ul className="corr">${corrections.map((c, i) => html`<li key=${i}><div>${c.original ? html`<s>${c.original}</s> → ` : null}<b>${c.corrected}</b></div><div className="muted small">${c.explanation} <span className="tiny">· ${c.from}</span></div></li>`)}</ul>` : html`<p className="muted small">Corrections from AI feedback collect here so you can review recurring mistakes.</p>`}
    </div>
    <div className="row between wrap gap8 mt"><h3>History</h3>
      <div className="tabs sm">${["all", ...Object.keys(MOD_NAME)].map((m) => html`<button type="button" key=${m} className=${filter === m ? "on" : ""} onClick=${() => setFilter(m)}>${m === "all" ? "All" : MOD_NAME[m]}</button>`)}</div></div>
    ${list.length ? html`<div className="card tbl-wrap"><table className="tbl stack"><thead><tr><th>Session</th><th>Module</th><th>Date</th><th>Score</th><th>Mode</th><th></th></tr></thead><tbody>
      ${list.map((h) => html`<${React.Fragment} key=${h.id}><tr>
        <td><button type="button" className="link" onClick=${() => setOpen(open === h.id ? null : h.id)}>${h.title}</button></td>
        <td>${MOD_NAME[h.module] || h.module}</td><td className="muted">${fmtDate(h.endedAt)}</td>
        <td>${h.avgScore != null ? h.avgScore : h.coverage ? h.coverage + " key pts" : "—"}${h.improvement != null ? html`<span className=${"delta " + (h.improvement >= 0 ? "up" : "down")}>${h.improvement >= 0 ? "+" : ""}${h.improvement}</span>` : null}</td>
        <td>${h.mode === "ai" ? "AI" : h.mode === "mixed" ? "Mixed" : "Local"}</td>
        <td className="r"><button type="button" className="icon-btn" title="Delete" aria-label="Delete session" onClick=${() => setHistory(history.filter((x) => x.id !== h.id))}><${Icon} d=${IC.trash} size=${15} /></button></td>
      </tr>${open === h.id ? html`<tr className="detail"><td colSpan="6">${h.turns ? h.turns.map((t, i) => html`<div key=${i} className="turn"><div className="muted small">${t.partner}</div><div>${t.answer}</div><div className="tiny muted">${t.attempts.length} attempt(s)${t.finalScore != null ? ` · ${t.firstScore} → ${t.finalScore}` : ""}</div>${t.natural ? html`<div className="small"><b>Natural:</b> ${t.natural}</div>` : null}</div>`) : html`<div className="turn"><div>${h.answer || ""}</div><div className="tiny muted">${h.attemptsCount || 1} attempt(s)${h.firstScore != null ? ` · ${h.firstScore} → ${h.avgScore}` : ""}</div></div>`}</td></tr>` : null}</${React.Fragment}>`)}
    </tbody></table></div>` : html`<p className="muted small">No sessions in this view yet.</p>`}
    ${history.length ? html`<div className="mt">${confirm ? html`<span className="confirm-inline small">Delete all ${history.length} sessions? This cannot be undone. <${Btn} kind="danger sm" onClick=${() => { setHistory([]); setConfirm(false); }}>Delete all</${Btn}> <${Btn} kind="sm" onClick=${() => setConfirm(false)}>Cancel</${Btn}></span>` : html`<button type="button" className="link small danger" onClick=${() => setConfirm(true)}>Clear history</button>`}</div>` : null}
  </div>`;
}

function Vocabulary() {
  const { vocab, setVocab, addVocab, toast } = useApp();
  const [q, setQ] = useState(""); const [lang, setLang] = useState("all"); const [tag, setTag] = useState("all");
  const [form, setForm] = useState({ term: "", reading: "", meaning: "", lang: "en", tag: "expression" });
  const t = q.trim().toLowerCase();
  const list = vocab.filter((v) => (lang === "all" || v.lang === lang) && (tag === "all" || v.tag === tag) && (!t || (v.term + " " + v.reading + " " + v.meaning).toLowerCase().includes(t)));
  const add = (e) => { e.preventDefault(); if (!form.term.trim()) return; addVocab({ ...form, term: form.term.trim(), source: "Manual" }); setForm({ ...form, term: "", reading: "", meaning: "" }); };
  const copy = () => { navigator.clipboard.writeText(list.map((v) => [v.term, v.reading, v.meaning].filter(Boolean).join("\t")).join("\n")).then(() => toast("Copied " + list.length + " items.")).catch(() => toast("Copy was blocked by the browser.")); };
  return html`<div>
    <${PageHead} title="Vocabulary" sub="Saved professional expressions, grammar patterns and IT terminology." />
    <form className="card vform" onSubmit=${add}>
      <input id="v-term" value=${form.term} onChange=${(e) => setForm({ ...form, term: e.target.value })} placeholder="Term or expression" />
      <input id="v-reading" value=${form.reading} onChange=${(e) => setForm({ ...form, reading: e.target.value })} placeholder="Reading (optional)" />
      <input id="v-meaning" value=${form.meaning} onChange=${(e) => setForm({ ...form, meaning: e.target.value })} placeholder="Meaning / note" />
      <select id="v-lang" value=${form.lang} onChange=${(e) => setForm({ ...form, lang: e.target.value })}><option value="en">English</option><option value="ja">Japanese</option></select>
      <select id="v-tag" value=${form.tag} onChange=${(e) => setForm({ ...form, tag: e.target.value })}><option value="expression">Expression</option><option value="it-term">IT term</option><option value="grammar">Grammar</option></select>
      <${Btn} kind="primary" type="submit" icon="plus">Add</${Btn}>
    </form>
    <div className="row gap8 wrap mt">
      <input id="v-search" className="search grow" value=${q} onChange=${(e) => setQ(e.target.value)} placeholder="Search saved items" />
      <div className="tabs sm">${[["all", "All"], ["en", "English"], ["ja", "Japanese"]].map(([k, l]) => html`<button type="button" key=${k} className=${lang === k ? "on" : ""} onClick=${() => setLang(k)}>${l}</button>`)}</div>
      <div className="tabs sm">${[["all", "All types"], ["expression", "Expressions"], ["it-term", "IT terms"], ["grammar", "Grammar"]].map(([k, l]) => html`<button type="button" key=${k} className=${tag === k ? "on" : ""} onClick=${() => setTag(k)}>${l}</button>`)}</div>
      ${list.length ? html`<${Btn} kind="sm" icon="copy" onClick=${copy}>Copy list</${Btn}>` : null}
    </div>
    ${list.length ? html`<div className="card tbl-wrap mt8"><table className="tbl stack"><thead><tr><th>Item</th><th>Meaning</th><th>Type</th><th>Learned</th><th></th></tr></thead><tbody>
      ${list.map((v) => html`<tr key=${v.id} className=${v.mastered ? "dim" : ""}>
        <td><b className=${v.lang === "ja" ? "jp" : ""}>${v.term}</b>${v.reading ? html`<div className="muted small">${v.reading}</div>` : null}</td>
        <td>${v.meaning || html`<span className="muted">—</span>`}<div className="tiny muted">${v.source || ""}</div></td>
        <td><${Pill}>${v.tag === "it-term" ? "IT term" : v.tag === "grammar" ? "Grammar" : "Expression"}</${Pill}></td>
        <td><input type="checkbox" aria-label="Mark as learned" checked=${!!v.mastered} onChange=${() => setVocab(vocab.map((x) => x.id === v.id ? { ...x, mastered: !x.mastered } : x))} /></td>
        <td className="r"><span className="row end"><${SpeakBtn} text=${v.term} lang=${v.lang} /><button type="button" className="icon-btn" title="Delete" aria-label="Delete item" onClick=${() => setVocab(vocab.filter((x) => x.id !== v.id))}><${Icon} d=${IC.trash} size=${15} /></button></span></td>
      </tr>`)}
    </tbody></table></div>` : html`<p className="muted small mt">${vocab.length ? "Nothing matches these filters." : "Save expressions with the star button anywhere in the app, or add them above."}</p>`}
  </div>`;
}

function Settings() {
  const app = useApp(); const { settings, setSettings, history, vocab, setHistory, setVocab, customEx, setCustomEx, mistakes, setMistakes, notes, setNotes, toast } = app;
  const [imp, setImp] = useState(""); const [confirm, setConfirm] = useState(false);
  const set = (k, v) => setSettings({ ...settings, [k]: v });
  const exportData = () => { navigator.clipboard.writeText(JSON.stringify({ app: "speakready", v: 2, settings, history, vocab, customEx, mistakes, notes })).then(() => toast("All data copied as JSON.")).catch(() => toast("Copy was blocked by the browser.")); };
  const importData = () => {
    try {
      const d = JSON.parse(imp); if (!d || d.app !== "speakready") throw 0;
      const merge = (a, b) => { const ids = new Set(a.map((x) => x.id)); return [...a, ...arr(b).filter((x) => x && x.id && !ids.has(x.id))]; };
      setHistory(merge(history, d.history).sort((a, b) => b.endedAt - a.endedAt)); setVocab(merge(vocab, d.vocab)); setCustomEx(merge(customEx, d.customEx)); setMistakes(merge(mistakes, d.mistakes)); setNotes(merge(notes, d.notes));
      setImp(""); toast("Data imported and merged.");
    } catch (e) { toast("That text is not a SpeakReady export."); }
  };
  const caps = [
    ["AI feedback, corrections, natural expressions, follow-up replies", "Claude via this artifact (sample)", app.aiStatus === "ready" ? "Working" : app.aiStatus === "denied" ? "Declined" : app.aiStatus === "checking" ? "Checking" : "Unavailable", "Falls back to local rule-based checks with no score."],
    ["Speech-to-text (Speak button)", "Claude dictation (Chromium tab or Claude desktop app)", app.micMode === "ready" ? "Working" : app.micMode === "denied" ? "Declined" : app.micMode === "checking" ? "Checking" : "Unavailable", "Type instead. Japanese recognition quality depends on the dictation service."],
    ["Spoken audio (speaker buttons)", app.ttsMode === "browser" ? "Browser speechSynthesis" : "Claude voice (tts)", app.ttsMode === "none" ? "Unavailable" : app.ttsMode === "checking" ? "Checking" : "Working", "Buttons hide when no voice is available."],
    ["History, vocabulary, settings", "localStorage in this browser", STORAGE_OK ? "Working" : "Blocked", "Stays on this device and browser only. Use export to move it."],
    ["Pronunciation scoring (phoneme level)", "Needs an external speech-assessment API + backend", "Not built", "Would need e.g. Azure Pronunciation Assessment through your own server."],
    ["Cloud sync across devices / accounts", "Needs a backend", "Not built", "Use Export/Import below meanwhile."],
    ["External LLM (OpenAI, Gemini…)", "Needs your own backend proxy", "Not built", "This page cannot call other hosts, and API keys must not be stored in the browser. See AIProvider in app.js."]
  ];
  return html`<div>
    <${PageHead} title="Settings" sub="Learning preferences, integrations and your data." />
    <div className="grid2">
      <div className="card form">
        <h3>Learning</h3>
        <label>Feedback language<select id="s-fb" value=${settings.feedbackLang} onChange=${(e) => set("feedbackLang", e.target.value)}><option value="vi">Tiếng Việt</option><option value="en">English</option></select></label>
        <label>Japanese target level<select id="s-jp" value=${settings.jpLevel} onChange=${(e) => set("jpLevel", e.target.value)}><option>N2</option><option>N1</option></select></label>
        <label>English target level<select id="s-en" value=${settings.enLevel} onChange=${(e) => set("enLevel", e.target.value)}><option>B1</option><option>B2</option><option>C1</option></select></label>
        <label>Translation pass mark (below this, a sentence goes to Review › Mistakes)<select id="s-pass" value=${settings.passScore} onChange=${(e) => set("passScore", Number(e.target.value))}><option value="70">70 / 100</option><option value="80">80 / 100</option><option value="90">90 / 100</option></select></label>
        <label className="tog"><input type="checkbox" id="s-furi" checked=${settings.furigana} onChange=${(e) => set("furigana", e.target.checked)} /> Show furigana by default</label>
      </div>
      <div className="card form">
        <h3>Voice</h3>
        <label className="tog"><input type="checkbox" id="s-auto" checked=${settings.autoSpeak} onChange=${(e) => set("autoSpeak", e.target.checked)} disabled=${app.ttsMode === "none"} /> Read the partner's replies aloud automatically</label>
        <label>Speech rate: ${settings.rate.toFixed(1)}×<input type="range" id="s-rate" min="0.7" max="1.3" step="0.1" value=${settings.rate} onChange=${(e) => set("rate", Number(e.target.value))} /></label>
        <div className="row gap8"><span className="small muted">Test:</span><${SpeakBtn} text="Thank you for your time today." lang="en" label="Test English voice" /><${SpeakBtn} text="本日はお時間をいただきありがとうございます。" lang="ja" label="Test Japanese voice" /></div>
      </div>
    </div>
    <div className="card mt"><h3>Integrations: what is real</h3>
      <div className="tbl-wrap"><table className="tbl stack"><thead><tr><th>Feature</th><th>Provided by</th><th>Status</th><th>Notes</th></tr></thead><tbody>
        ${caps.map((c, i) => html`<tr key=${i}><td>${c[0]}</td><td className="muted">${c[1]}</td><td><${Pill} tone=${c[2] === "Working" ? "ok" : c[2] === "Not built" ? "" : "warn"}>${c[2]}</${Pill}></td><td className="small muted">${c[3]}</td></tr>`)}
      </tbody></table></div>
    </div>
    <div className="card mt form"><h3>Your data</h3>
      <p className="small muted">${history.length} sessions · ${vocab.length} vocabulary items · ${customEx.length} generated exercises · ${mistakes.length} mistakes · ${notes.length} notebook items. Saved only in this browser.</p>
      <div className="row gap8 wrap"><${Btn} icon="copy" onClick=${exportData}>Copy all data (JSON)</${Btn}></div>
      <label>Import (paste an export)<textarea id="s-import" rows="2" value=${imp} onChange=${(e) => setImp(e.target.value)} placeholder='{"app":"speakready", …}'></textarea></label>
      <div className="row gap8 wrap"><${Btn} onClick=${importData} disabled=${!imp.trim()}>Import and merge</${Btn}>
      ${confirm ? html`<span className="confirm-inline small">Delete all history, vocabulary, mistakes, notebook and generated exercises? <${Btn} kind="danger sm" onClick=${() => { setHistory([]); setVocab([]); setCustomEx([]); setMistakes([]); setNotes([]); app.setSessions({}); setConfirm(false); toast("All data deleted."); }}>Delete everything</${Btn}> <${Btn} kind="sm" onClick=${() => setConfirm(false)}>Cancel</${Btn}></span>` : html`<button type="button" className="link small danger" onClick=${() => setConfirm(true)}>Delete all data</button>`}</div>
    </div>
  </div>`;
}

/* ======================================================================
   App shell
   ====================================================================== */
const VIEWS = MODULES.map((m) => m[0]);
const DEFAULT_SETTINGS = { feedbackLang: "vi", jpLevel: "N2", enLevel: "B2", furigana: true, autoSpeak: false, rate: 1, lastLang: "en", passScore: 80 };

function App() {
  const readHash = () => { const h = location.hash.replace("#", ""); return VIEWS.includes(h) ? h : "dashboard"; };
  const [view, setView] = useState(readHash);
  const [settingsRaw, setSettings] = usePersist("sr_settings", DEFAULT_SETTINGS);
  const settings = { ...DEFAULT_SETTINGS, ...settingsRaw };
  const [history, setHistory] = usePersist("sr_history", []);
  const [vocab, setVocab] = usePersist("sr_vocab", []);
  const [sessions, setSessions] = usePersist("sr_sessions", (() => { const old = LS.get("sr_active", null); return old && old.module ? { [old.module]: old } : {}; })());
  const [customEx, setCustomEx] = usePersist("sr_custom_ex", []);
  const [mistakes, setMistakes] = usePersist("sr_mistakes", []);
  const [notes, setNotes] = usePersist("sr_notes", []);
  const [pendingEx, setPendingEx] = useState(null);
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const openMistakes = mistakes.filter((m) => m.status === "open").length;
  const [aiStatus, setAiStatus] = useState("checking");
  const [micMode, setMicMode] = useState("checking");
  const [micState, setMicState] = useState("idle");
  const [partialText, setPartial] = useState("");
  const [ttsMode, setTtsMode] = useState("checking");
  const [toastMsg, setToastMsg] = useState("");
  const toastT = useRef(null);
  const toast = useCallback((m) => { setToastMsg(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToastMsg(""), 3200); }, []);

  useEffect(() => { const f = () => setView(readHash()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  useEffect(() => { const f = () => setAiStatus(AI.status); addEventListener("sr-ai", f); return () => removeEventListener("sr-ai", f); }, []);
  useEffect(() => {
    const c = window.claude;
    const browserTts = !!(window.speechSynthesis && window.SpeechSynthesisUtterance);
    if (!c || typeof c.use !== "function") { AI.status = "none"; setAiStatus("none"); setMicMode("none"); setTtsMode(browserTts ? "browser" : "none"); return; }
    c.use("sample").then((s) => { AI.sample = s || null; AI.status = s ? "ready" : "none"; setAiStatus(AI.status); }).catch(() => { AI.status = "none"; setAiStatus("none"); });
    c.use("dictation").then((d) => {
      SPEECH.dict = d || null; setMicMode(d ? "ready" : "none");
      if (d) {
        d.onFinal(({ text }) => { setPartial(""); if (SPEECH.target && text) SPEECH.target(text); });
        d.onPartial(({ text }) => setPartial(text || ""));
        d.onState(({ state }) => { setMicState(state); if (state !== "listening") setPartial(""); });
      }
    }).catch(() => setMicMode("none"));
    c.use("tts").then((t) => { SPEECH.tts = t || null; setTtsMode(t ? "claude" : browserTts ? "browser" : "none"); }).catch(() => setTtsMode(browserTts ? "browser" : "none"));
  }, []);
  useEffect(() => { const h = window.claude && window.claude.hot; if (h && h.snapshot) h.snapshot(() => ({ drafts: window.__srDrafts || {} })); }, []);

  const go = (v) => { location.hash = v; setView(v); window.scrollTo(0, 0); };
  const saveHistory = useCallback((entry, upsert) => {
    setHistory((h) => { const rest = h.filter((x) => x.id !== entry.id); return [entry, ...rest].slice(0, 500); });
  }, []);
  const addVocab = useCallback((item) => {
    setVocab((v) => v.some((x) => x.term === item.term) ? v : [{ id: uid(), reading: "", meaning: "", lang: "en", tag: "expression", ...item, createdAt: Date.now(), mastered: false }, ...v]);
    toast("Saved to Vocabulary.");
  }, []);

  const recordTranslation = useCallback((ex, at) => {
    setMistakes((ms) => { const prev = ms.find((m) => m.id === "tr-" + ex.id); const m = translationMistake(prev, ex, at, settingsRef.current.passScore); return m ? [m, ...ms.filter((x) => x.id !== m.id)] : ms; });
    setNotes((ns) => mergeNotes(ns, translationNotes(ex, at.fb)));
  }, []);
  const recordInterp = useCallback((sess, idx, at) => {
    const chunk = sess.chunks[idx], id = "ip-" + sess.id + "-" + idx;
    const ex = { id: sess.id + "-" + idx, level: sess.level, topic: sess.title + " · segment " + (idx + 1), fu: chunk.map((s) => s.fu).join(sess.lang === "ja" ? "" : " "), vi: chunk.map((s) => s.vi).join(" "), keys: chunk.flatMap((s) => s.keys) };
    const fbT = at.fb ? { score: at.fb.score, issues: at.fb.errors.map((e) => ({ type: "", source_part: e.heard, learner_part: e.learner, fix: e.fix, explanation: e.explanation })), improved: at.fb.model } : null;
    setMistakes((ms) => {
      const prev = ms.find((m) => m.id === id);
      const m = translationMistake(prev, ex, { ...at, fb: fbT }, settingsRef.current.passScore);
      if (!m) return ms;
      const out = { ...m, id, type: "interpreting", lang: sess.lang, missed: at.fb && at.fb.missed.length ? at.fb.missed : m.missed };
      return [out, ...ms.filter((x) => x.id !== id)];
    });
  }, []);
  const recordCorrections = useCallback((items) => { if (items.length) setMistakes((ms) => correctionMistakes(ms, items)); }, []);
  const addNotes = useCallback((items) => { if (items.length) setNotes((ns) => mergeNotes(ns, items)); }, []);
  const openExercise = (id) => { setPendingEx(id); go("it-japanese"); };
  // One-time: build Review data from practice done before this feature existed.
  useEffect(() => {
    if (LS.get("sr_review_v1", false)) return;
    const exs = [...D.EXERCISES, ...customEx]; let ms = mistakes, ns = notes;
    [...history].reverse().forEach((h) => {
      if (h.kind === "translation") {
        const ex = exs.find((e) => e.id === h.exId); if (!ex) return;
        const [a, b] = str(h.coverage).split("/").map(Number);
        const failed = h.avgScore != null ? h.avgScore < 80 : a < b;
        const id = "tr-" + ex.id;
        if (failed && !ms.some((m) => m.id === id)) ms = [{ id, type: "translation", ex: exSnap(ex), lastAnswer: h.answer || "", lastScore: h.avgScore, coverage: h.coverage || "", missed: [],
          issues: arr(h.corrections).map((c) => ({ type: "", source_part: "", learner_part: c.original, fix: c.corrected, explanation: c.explanation })), improved: "", mode: h.mode, status: "open", wrongCount: 1, attempts: [], createdAt: h.startedAt, updatedAt: h.endedAt }, ...ms];
        ns = mergeNotes(ns, translationNotes(ex, null));
      } else if (h.kind === "conversation") {
        ms = correctionMistakes(ms, arr(h.turns).flatMap((t) => arr(t.corrections).map((c) => ({ type: "conversation", ...c, context: t.partner, lang: h.lang, natural: t.natural, source: h.title }))));
      } else if (h.kind === "grammar") ms = correctionMistakes(ms, arr(h.corrections).map((c) => ({ type: "grammar", ...c, lang: "ja", source: h.title })));
    });
    setMistakes(ms); setNotes(ns); LS.set("sr_review_v1", true);
  }, []);

  const ctx = { view, go, settings, setSettings, history, setHistory, vocab, setVocab, addVocab, sessions, setSessions, customEx, setCustomEx, mistakes, setMistakes, notes, setNotes, recordTranslation, recordInterp, recordCorrections, addNotes, openExercise, pendingEx, setPendingEx, aiStatus, micMode, setMicMode, micState, partialText, ttsMode, toast, saveHistory };
  const Page = { dashboard: Dashboard, speaking: SpeakingPage, smalltalk: SmallTalkPage, "it-japanese": ITLabPage, interpreting: InterpPage, interview: InterviewPage, scenarios: ScenariosPage, progress: Progress, review: Review, vocabulary: Vocabulary, preferences: Settings }[view] || Dashboard;

  return html`<${Ctx.Provider} value=${ctx}>
    <div className="app">
      <nav className="side" aria-label="Main">
        <div className="brand"><span className="logo">S</span><span>SpeakReady <b>AI</b></span></div>
        <div className="nav">${MODULES.map(([k, l, ic]) => html`<a key=${k} href=${"#" + k} className=${view === k ? "on" : ""} aria-current=${view === k ? "page" : null} onClick=${(e) => { e.preventDefault(); go(k); }}><${Icon} d=${IC[ic]} />${l}${k === "review" && openMistakes ? html`<span className="badge" title="Mistakes to review">${openMistakes}</span>` : null}${Object.values(sessions).some((x) => x && x.module === k) ? html`<span className="dot" title="Session in progress"></span>` : null}</a>`)}</div>
        <div className="side-foot small muted">${aiStatus === "ready" ? "AI feedback: on" : aiStatus === "checking" ? "Checking AI…" : "Local practice mode"}${!STORAGE_OK ? html`<div className="err">Storage blocked: progress won't be saved.</div>` : null}</div>
      </nav>
      <main className="main"><${Page} /></main>
    </div>
    ${toastMsg ? html`<div className="toast" role="status">${toastMsg}</div>` : null}
  </${Ctx.Provider}>`;
}


function boot(data) {
  if (data && data.drafts) window.__srDrafts = data.drafts;
  ReactDOM.createRoot(document.getElementById("root")).render(html`<${App} />`);
}
const hot = window.claude && window.claude.hot;
hot && hot.ready ? hot.ready(boot) : boot((hot && hot.data) || {});
}
