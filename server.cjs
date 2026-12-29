/*
 * ModForge — خادم الواجهة + واجهة الإضافات المشتركة (بدون أي اعتماديات خارجية)
 *
 * الأمان:
 * - التوكن (سر المالك) لا يُخزن ولا يُرجع أبداً — الخادم يحسب هاشه بنفس خوارزمية الموقع
 *   ويقارنه بالهاش المخزن. أي رد ما فيه tokenHash نهائياً — فقط علم mine=true لصاحبه.
 * - النشر فوق نسخة أو مجموعة موجودة = لصاحبها فقط (هاش التوكن يطابق).
 * - أدمن: بسر من متغير البيئة MF_ADMIN_SECRET يحذف أي مود أو نسخة.
 * - حد معدل الطلبات لكل IP (429 عند التجاوز) — وعند امتلاء الجدار ينرفض الجديد
 *   وما تنحذف المودات القديمة أبداً.
 * - الشعار: PNG/JPEG/WebP فقط (فحص بصمة الملف الحقيقية، مو الامتداد).
 * - CORS: مقفول على أصل موقعك (MF_ALLOWED_ORIGIN) + أصل الخادم نفسه.
 *
 * v3.1.0 — إصلاح «تعذر النشر المشترك» (502):
 * - الرد يُرسل للزبون أولاً، والحفظ على القرص يتم بعده بمؤجّل مُجمّع — استضافات بالتشغيل
 *   الساخن (Bonto وغيرها) تعيد تشغيل التطبيق لحظة تغيّر ملف، فكانت تقتل الاتصال وسط
 *   الرد ويرى المستخدم 502 رغم أن العملية تمت فعلاً. الآن العملية تتم والرد يوصل.
 * - سحب بيانات GitHub عند الإقلاع أصبح يدمج (اتحاد بالأحدث) بدل الكتابة فوق المحلي —
 *   إعادة تشغيل وسط نشر ما تعود لبيانات أقدم وما تمسح نسخة.
 * - نفس الجرة الفعلية (نفس بصمة التعريف + نفس المحرك) تُستبدل ما تكررت، حتى لو
 *   تغيّر إصدار ماين كرافت المختار بالواجهة بين الرفعين — وتبقى النسخة الأوضح معلومات.
 * - رسائل الأخطاء صارت بمدلول واضح (code: name_taken / not_owner / full_versions …).
 *
 * التشغيل:
 *   PORT=3000 MF_ADMIN_SECRET=... MF_ALLOWED_ORIGIN=https://user.github.io node server.cjs
 *
 * الاستضافة الثابتة (اختياري): مزامنة البيانات مع ملف داخل مستودع GitHub
 *   MF_GITHUB_REPO=user/modforge-data MF_GITHUB_TOKEN=ghp_...
 *   عند الإقلاع تنجذب البيانات من المستودع، وبعد أي تعديل تُرفع تلقائياً —
 *   فتنحفظ حتى لو الاستضافة المجانية مسحت الملفات عند إعادة التشغيل.
 */
"use strict";
const http = require("http");
const https = require("https");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

/* الجذر: إن كان server.cjs بجانب dist/ (نسخة النشر) فالجذر نفسه، وإلا الأب (نسخة التطوير) */
const ROOT = fs.existsSync(path.join(__dirname, "docs", "index.html")) ? __dirname : path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "docs");
const DATA_DIR = process.env.MF_DATA_DIR || path.join(ROOT, "server-data");
const DATA_FILE = path.join(DATA_DIR, "addons.json");
const SEED_FILE = path.join(ROOT, "server-data", "addons.seed.json");
const PORT = parseInt(process.env.PORT || "3000", 10);
const SERVER_VERSION = "3.2.0";

const LIMITS = {
  body: 8 * 1024 * 1024,        /* 8MB — بيانات وصفية فقط (الشعار png صغير) */
  logo: 512 * 1024,             /* 512KB بعد فك الترميز */
  groups: parseInt(process.env.MF_MAX_GROUPS || "300", 10),
  versionsPerGroup: 12,
  capsPerVersion: 40
};
const ADMIN_SECRET = String(process.env.MF_ADMIN_SECRET || "");
const RATE = {
  post: { max: parseInt(process.env.MF_RATE_POST || "20", 10), windowMs: 60 * 1000 },   /* نشر/تعديل/حذف لكل IP بالدقيقة */
  get: { max: parseInt(process.env.MF_RATE_GET || "180", 10), windowMs: 60 * 1000 }     /* قراءة الجدار لكل IP بالدقيقة */
};
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".jar": "application/java-archive",
  ".zip": "application/zip", ".webp": "image/webp", ".txt": "text/plain; charset=utf-8"
};

/* ============ هاش التوكن — نفس خوارزمية الموقع حرفياً (FNV مركب بصيغة hex 32) ============ */
const TOKEN_SALT = "mf-wall-v1";
function tokenToHash(tok) {
  const s = String(tok == null ? "" : tok) + TOKEN_SALT;
  let h1 = 0x3436dead, h2 = 0x2beefcad;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((c + 0x9e37) & 0xffff), 0x85ebca6b) >>> 0;
  }
  return (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0"));
}
function isHashStr(s) { return /^[0-9a-f]{16}$/.test(String(s || "")); } /* بصمة التوكن: 64بت = 16 خانة hex */
/* مقارنة بأمان زمني (للأدمن) */
function safeEq(a, b) {
  const da = crypto.createHash("sha256").update(String(a)).digest();
  const db = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(da, db);
}

/* ============ التخزين ============ */
let store = { v: 2, groups: [] };
let fromSeed = false;

function loadStore() {
  try {
    if (!fs.existsSync(DATA_FILE) && fs.existsSync(SEED_FILE)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.copyFileSync(SEED_FILE, DATA_FILE);
      fromSeed = true;
      log("استُصلحت البيانات من البذرة المحزومة");
    }
  } catch (e) { log("تعذر استصلاح البذرة: " + e.message); }
  try {
    if (fs.existsSync(DATA_FILE)) {
      const j = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      if (j && Array.isArray(j.groups)) store = { v: 2, groups: j.groups };
    }
  } catch (e) { log("تعذر قراءة مخزن الإضافات: " + e.message); }
}
/* ============ الحفظ بعد إرسال الرد (مؤجّل ومُجمّع) ============
   ليش؟ استضافة بالتشغيل الساخن تراقب تغيّر الملفات وتعيد تشغيل التطبيق لحظة الكتابة —
   لو كتبنا قبل الرد، انقتل الاتصال والزبون يشوف 502 رغم أن العملية تمت.
   الحل: نعلّم «متسخ» ونرد للزبون فوراً، وبعد ما يوصل الرد (finish) نكتب بتأخير قصير،
   والكتابات المتتالية تنجمع بملف واحد — تشغيل واحد بدل تشغيل لكل نشر. */
let dirty = false;
let saveTimer = null;
function markDirty() { dirty = true; }
function scheduleSave(res) {
  const kick = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 300);
  };
  try { if (res && !res.writableEnded && typeof res.once === "function") res.once("finish", kick); else kick(); }
  catch (e) { kick(); }
}
function flushSave() {
  if (!dirty) return;
  dirty = false;
  writeStoreNow();
}
function writeStoreNow() {
  /* كتابة ذرّية (tmp ثم rename) — ما فيه فقد بيانات لو انطفاى الخادم وسط الكتابة */
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DATA_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(store));
    fs.renameSync(tmp, DATA_FILE);
    /* حدّث البذرة فقط بوضع الملف الافتراضي — استضافة بمجلد بيانات مخصص ما تلمس البذرة المحزومة */
    if (DATA_DIR === path.join(ROOT, "server-data")) {
      try { fs.writeFileSync(SEED_FILE, JSON.stringify(store)); } catch (e2) {}
    }
  } catch (e) { log("تعذر حفظ المخزن: " + e.message); }
  ghScheduleCommit();
}
function log(msg) { try { console.log("[mf-server] " + new Date().toISOString() + " — " + msg); } catch (e) {} }

/* ============ مزامنة GitHub (اختيارية — حفظ دائم على استضيفة تمسح الملفات) ============ */
const GH = {
  token: process.env.MF_GITHUB_TOKEN || "",
  repo: process.env.MF_GITHUB_REPO || "",
  path: (process.env.MF_GITHUB_PATH || "addons.json").replace(/^\/+/, ""),
  branch: process.env.MF_GITHUB_BRANCH || "main",
  sha: null,
  busyCommit: false,
  enabled() { return !!(this.token && this.repo); }
};
function ghUrl() { return "/repos/" + GH.repo + "/contents/" + encodeURI(GH.path) + "?ref=" + encodeURIComponent(GH.branch); }
function ghRequest(method, bodyObj) {
  return new Promise((resolve) => {
    let data = "";
    if (bodyObj) data = JSON.stringify(bodyObj);
    const req = https.request({
      hostname: "api.github.com", path: ghUrl(), method: method,
      headers: {
        "Authorization": "Bearer " + GH.token,
        "Accept": "application/vnd.github+json",
        "User-Agent": "modforge-server/" + SERVER_VERSION,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(data)
      }, timeout: 15000
    }, (res) => {
      let buf = "";
      res.on("data", (c) => { buf += c; });
      res.on("end", () => {
        let j = null;
        try { j = JSON.parse(buf); } catch (e) {}
        resolve({ status: res.statusCode, json: j });
      });
    });
    req.on("timeout", () => { req.destroy(); resolve({ status: 0, json: null }); });
    req.on("error", () => resolve({ status: 0, json: null }));
    if (data) req.write(data);
    req.end();
  });
}
/* ============ دمج آمن: اتحاد المجموعات والنسخ — الأحدث يفوز وما ينحذف شيء ============
   يستعمل عند سحب بيانات GitHub بعد الإقلاع: لو انعاد تشغيل التطبيق (تشغيل ساخن) بعد نشر
   وقبل رفع البيانات إلى GitHub، الدمج يحافظ على النسخة المحلية الأحدث بدل التراجع عنها. */
function mergeGroups(localArr, remoteArr) {
  const byKey = new Map();
  const putG = (g) => {
    if (!g || !g.key) return;
    const ex = byKey.get(g.key);
    if (!ex || (g.updatedAt || 0) > (ex.updatedAt || 0)) byKey.set(g.key, g);
  };
  (localArr || []).forEach(putG);
  (remoteArr || []).forEach(putG);
  const out = [];
  byKey.forEach((g) => {
    const ex = (localArr || []).find((x) => x.key === g.key);
    const base = (ex && (ex.updatedAt || 0) >= (g.updatedAt || 0)) ? ex : g;
    const vmap = new Map();
    const putV = (v) => {
      if (!v || !v.vid) return;
      const old = vmap.get(v.vid);
      if (!old || (v.uploadedAt || 0) > (old.uploadedAt || 0)) vmap.set(v.vid, v);
    };
    ((base && base.versions) || []).forEach(putV);
    /* المجموعة الأخرى المحتملة (المحلية أو البعيدة) — نسخها تدخل الدمج بالأحدث يفوز */
    const other = (base === ex) ? g : ex;
    ((other && other.versions) || []).forEach(putV);
    /* نفس الجرة الفعلية (نفس البصمة + نفس المحرك) → نسخة وحدة: الأحدث معلومات مع الحفاظ على vid الأصل */
    const byJar = new Map();
    const versions = [...vmap.values()].sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
    const vers = [];
    versions.forEach((v) => {
      if (v.profileFp) {
        const k = v.profileFp + "|" + String(v.loader || "").toLowerCase();
        const ex2 = byJar.get(k);
        if (ex2) {
          const keepMc = (!v.mc || v.mc === "؟") ? ex2.mc : v.mc;
          const keepJar = (!v.jarName || v.jarName === "mod.jar") ? ex2.jarName : v.jarName;
          const merged = Object.assign({}, ex2, v, { mc: keepMc, jarName: keepJar, vid: ex2.vid });
          const idx = vers.findIndex((x) => x.vid === ex2.vid);
          if (idx >= 0) vers[idx] = merged; else vers.push(merged);
          byJar.set(k, merged);
          return;
        }
        byJar.set(k, v);
      }
      vers.push(v);
    });
    out.push(Object.assign({}, base, { versions: vers }));
  });
  return out;
}

async function ghPull() {
  if (!GH.enabled()) return;
  const r = await ghRequest("GET");
  if (r.status === 200 && r.json && r.json.content) {
    GH.sha = r.json.sha;
    try {
      const raw = Buffer.from(String(r.json.content).replace(/\s+/g, ""), "base64").toString("utf8");
      const j = JSON.parse(raw);
      if (j && Array.isArray(j.groups)) {
        /* دمج بدل الكتابة فوق — النسخ المحلية الأحدث ما تنمسح أبداً */
        store = { v: 2, groups: mergeGroups(fromSeed ? [] : store.groups, j.groups) };
        try {
          fs.mkdirSync(DATA_DIR, { recursive: true });
          const tmp = DATA_FILE + ".tmp";
          fs.writeFileSync(tmp, JSON.stringify(store));
          fs.renameSync(tmp, DATA_FILE);
        } catch (e2) {}
        log("استُرجعت البيانات من مستودع GitHub — اندمجت مع المحلي بدون فقد أي نسخة");
        return;
      }
    } catch (e) { log("بيانات GitHub تالفة — كمل بالملف المحلي: " + e.message); }
  } else if (r.status === 404) {
    log("ملف البيانات غير موجود بمستودع GitHub — رح يُنشأ مع أول تعديل");
  } else {
    log("تعذر جلب البيانات من GitHub (HTTP " + r.status + ") — كمل بالملف المحلي");
  }
}
async function ghCommit() {
  if (!GH.enabled() || GH.busyCommit) return;
  GH.busyCommit = true;
  try {
    let sha = GH.sha;
    if (!sha) {
      const g = await ghRequest("GET");
      if (g.status === 200 && g.json && g.json.sha) { sha = g.json.sha; GH.sha = sha; }
    }
    const body = {
      message: "تحديث جدار الإضافات (ModForge تلقائي)",
      content: Buffer.from(JSON.stringify(store)).toString("base64"),
      branch: GH.branch
    };
    if (sha) body.sha = sha;
    let r = await ghRequest("PUT", body);
    if ((r.status === 409 || r.status === 422) && sha) {
      /* تغيّر الملف من مكان آخر — نجيب الsha الجديد ونرفع نسختنا مرة وحدة */
      const g = await ghRequest("GET");
      if (g.status === 200 && g.json && g.json.sha) {
        GH.sha = g.json.sha;
        body.sha = g.json.sha;
        r = await ghRequest("PUT", body);
      }
    }
    if (r.status === 200 || r.status === 201) {
      if (r.json && r.json.content && r.json.content.sha) GH.sha = r.json.content.sha;
      log("انرفعت البيانات إلى GitHub — محفوظة دائماً");
    } else if (r.status) {
      log("تعذر رفع البيانات إلى GitHub (HTTP " + r.status + ") — كمل محلياً وبرجع نحاول");
    }
  } finally { GH.busyCommit = false; }
}
let ghTimer = null;
function ghScheduleCommit() {
  if (!GH.enabled()) return;
  clearTimeout(ghTimer);
  ghTimer = setTimeout(() => { ghCommit().catch(() => {}); }, 5000);
}

/* ============ حد معدل الطلبات (بإطار زمني منزلق، بالذاكرة) ============ */
const rateMap = new Map(); /* ip → { post: [ts], get: [ts] } */
function rateCheck(key, kind) {
  const now = Date.now();
  const r = RATE[kind];
  let e = rateMap.get(key);
  if (!e) { e = { post: [], get: [] }; rateMap.set(key, e); }
  const arr = e[kind];
  while (arr.length && now - arr[0] > r.windowMs) arr.shift();
  if (arr.length >= r.max) {
    const retry = Math.ceil((r.windowMs - (now - arr[0])) / 1000);
    return { ok: false, retry: Math.max(1, retry) };
  }
  arr.push(now);
  /* تنظيف دوري حتى ما تنفخ الذاكرة */
  if (rateMap.size > 10000) {
    for (const [k, v] of rateMap) {
      if (!v.post.length && !v.get.length) rateMap.delete(k);
      if (rateMap.size <= 5000) break;
    }
  }
  return { ok: true, retry: 0 };
}
function clientIp(req) {
  /* خلف بروكسي (Render وغيره) X-Forwarded-For يجي محجوز */
  const xf = String(req.headers["x-forwarded-for"] || "");
  if (xf) return xf.split(",")[0].trim();
  return (req.socket && req.socket.remoteAddress) || "؟";
}

/* ============ أدوات ============ */
function normKey(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}
function cleanStr(s, max) {
  const t = String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim();
  return t.slice(0, max || 120);
}
function groupOf(key) {
  return store.groups.find((g) => g.key === key) || null;
}
function touchGroup(g) { g.updatedAt = Date.now(); store.groups.sort((a, b) => b.updatedAt - a.updatedAt); }

/* ============ الشعار: PNG/JPEG/WebP فقط — فحص البصمة الحقيقية بعد فك الترميز ============ */
function validLogo(logo) {
  if (typeof logo !== "string") return null;
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(logo);
  if (!m) return null;
  let buf;
  try { buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64"); } catch (e) { return null; }
  if (!buf.length || buf.length > LIMITS.logo) return null;
  const png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const jpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const webp = buf.slice(0, 4).toString("latin1") === "RIFF" && buf.slice(8, 12).toString("latin1") === "WEBP";
  return (png || jpg || webp) ? logo : null;
}

/* ============ التحقق من حمولة النشر ============ */
function sanitizeCaps(caps) {
  if (!Array.isArray(caps)) return [];
  return caps.slice(0, LIMITS.capsPerVersion).map((c, i) => ({
    id: cleanStr(c.id, 60) || ("cap" + (i + 1)),
    slug: cleanStr(c.slug, 60),
    name: cleanStr(c.name, 80),
    nameAr: cleanStr(c.nameAr, 80),
    kind: cleanStr(c.kind, 20) || "cap",
    effect: cleanStr(c.effect, 30) || "area_damage",
    cooldownSec: cleanStr(c.cooldownSec, 10) || "15",
    dmg: cleanStr(c.dmg, 10) || "6",
    radius: cleanStr(c.radius, 10) || "5",
    durability: cleanStr(c.durability, 10) || "120",
    entityId: cleanStr(c.entityId, 60),
    shape: cleanStr(c.shape, 20) || "weapon",
    color: /^#[0-9a-fA-F]{3,8}$/.test(String(c.color || "")) ? c.color : "",
    craft: c.craft !== false
  }));
}
/* ملاحظة: tokenHash ما ينقبل من الجسم نهائياً — الخادم يحسبه من السر نفسه */
function sanitizeVersionEntry(b) {
  const mod = b.mod || {};
  return {
    vid: cleanStr(b.vid, 80),
    mc: cleanStr(b.mc, 16) || "؟",
    loader: cleanStr(b.loader, 16) || "؟",
    modVersion: cleanStr(mod.version, 40),
    jarName: cleanStr(b.jarName, 120),
    size: Math.max(0, Math.min(Number(b.size) || 0, 5 * 1024 * 1024 * 1024)),
    profileFp: cleanStr(b.profileFp, 60),
    logo: validLogo(mod.logo),
    name: cleanStr(mod.name, 80) || cleanStr(mod.id, 80) || "مود",
    modId: cleanStr(mod.id, 60),
    description: cleanStr(mod.description, 400),
    author: cleanStr(mod.author, 60),
    license: cleanStr(mod.license, 60),
    caps: sanitizeCaps(b.caps),
    reasons: (Array.isArray(b.reasons) ? b.reasons : []).slice(0, 12).map((r) => cleanStr(r, 220)),
    tokenHash: "",
    uploadedAt: Date.now()
  };
}

/* ============ ردود JSON — CORS مقفول على أصل موقعك ============ */
function originAllowed(req) {
  const o = req.headers.origin;
  if (!o) return null; /* نفس الأصل أو أداة خارج المتصفح — ما نحتاج ترويسات CORS */
  const list = (process.env.MF_ALLOWED_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (list.indexOf(o) !== -1) return o;
  /* نفس الأصل (الموقع مخدوم من هالخادم نفسه): نقارن المضيف — نتسامح بفرق http/https خلف البروكسي */
  try {
    const u = new URL(o);
    if (u.host === (req.headers.host || "")) return o;
  } catch (e) {}
  return null;
}
function corsHeaders(req) {
  const o = originAllowed(req);
  if (!o) return null;
  return {
    "Access-Control-Allow-Origin": o,
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-MF-Token",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(res, code, obj, extra) {
  const headers = Object.assign({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  }, extra || {});
  const buf = Buffer.from(JSON.stringify(obj));
  headers["Content-Length"] = buf.length;
  res.writeHead(code, headers);
  res.end(buf);
}
function ok(res, data, extra) { json(res, 200, Object.assign({ ok: true }, data), extra); }
function bad(res, code, msg, extra) { json(res, code, { ok: false, error: msg }, extra); }
/* رفض مع مدلول واضح (code) داخل الجسم + ترويسات CORS */
function badCode(res, code, msg, errCode, cors) { json(res, code, { ok: false, error: msg, code: errCode }, cors || {}); }

/* ============ الرد العلني: بلا tokenHash نهائياً — فقط mine لصاحبه ============ */
function publicGroup(g, viewerHash) {
  return {
    key: g.key, name: g.name, modId: g.modId, logo: g.logo || null, description: g.description || "",
    author: g.author || "", license: g.license || "", createdAt: g.createdAt, updatedAt: g.updatedAt,
    versions: (g.versions || []).map((v) => ({
      vid: v.vid, mc: v.mc, loader: v.loader, modVersion: v.modVersion, jarName: v.jarName, size: v.size,
      profileFp: v.profileFp, logo: v.logo || null, name: v.name, description: v.description,
      author: v.author, license: v.license, caps: v.caps || [], reasons: v.reasons || [],
      uploadedAt: v.uploadedAt,
      mine: !!(viewerHash && v.tokenHash && v.tokenHash === viewerHash)
    }))
  };
}
function allGroups(viewerHash) { return store.groups.map((g) => publicGroup(g, viewerHash)); }

/* ============ المعالجات ============ */
/* السر ييجي وقت النشر فقط — الخادم يحسب الهاش ويقارنه */
function ownerHashFrom(body) {
  const tok = String((body || {}).token || "");
  if (tok.length < 8 || tok.length > 200) return null;
  return tokenToHash(tok);
}

function handlePublish(body, res, cors) {
  if (!body || typeof body !== "object") return badCode(res, 400, "حمولة ناقصة", "bad_payload", cors);
  const hash = ownerHashFrom(body);
  if (!hash) return badCode(res, 400, "سر المالك ناقص — الموقع يرسله تلقائياً وقت النشر. حدّث نسخة الموقع (docs/index.html) وأعد المحاولة", "bad_token", cors);
  /* الشعار: PNG/JPEG/WebP فقط — أي صيغة ثانية تُرفض بوضوح */
  const rawLogo = (body.mod && typeof body.mod.logo === "string") ? body.mod.logo : "";
  if (rawLogo && !validLogo(rawLogo))
    return badCode(res, 400, "الشعار لازم يكون PNG أو JPEG أو WebP (بحد 512KB) — صيغ ثانية تنرفض", "bad_logo", cors);
  const entry = sanitizeVersionEntry(body);
  if (!entry.vid) return badCode(res, 400, "معرف النسخة ناقص", "bad_vid", cors);
  const key = normKey(entry.name) || normKey(entry.modId) || ("mod-" + entry.vid.replace(/[^a-z0-9]+/gi, "-").toLowerCase());
  let g = groupOf(key);
  let replaceIdx = -1; /* نفس الجرة الفعلية موجودة (بصمة + محرك) → نستبدلها بدل التكرار */
  if (g) {
    /* مجموعة موجودة → النشر فوقها لصاحبها فقط */
    let i = g.versions.findIndex((v) => v.vid === entry.vid);
    /* نفس الجرة برقم نسخة مختلف — مثلا أُعيد رفعها بعد تغيير إصدار ماين كرافت المختار
       بالواجهة: نعتبرها نفس النسخة ونستبدلها، ما تنحفظ مرتين وما تمسح نسخة ثانية */
    if (i < 0 && entry.profileFp) {
      const j2 = g.versions.findIndex((v) => v.profileFp && v.profileFp === entry.profileFp && String(v.loader || "").toLowerCase() === String(entry.loader || "").toLowerCase());
      if (j2 >= 0) i = j2;
    }
    if (i >= 0) {
      /* فوق نسخة موجودة → مالك هذي النسخة تحديداً */
      if (!g.versions[i].tokenHash || g.versions[i].tokenHash !== hash)
        return badCode(res, 403, "النسخة موجودة ومنشورة من رافعها — النشر فوقها لصاحبها فقط", "not_owner", cors);
      replaceIdx = i;
    } else {
      /* نسخة جديدة بنفس المود → صاحب المجموعة فقط */
      const isOwner = g.versions.some((v) => v.tokenHash && v.tokenHash === hash);
      if (!isOwner)
        return badCode(res, 403, "المود «" + g.name + "» منشور من رافع آخر — إضافة نسخة جديدة له لصاحبه فقط. لو أنت نشرته، انشر من نفس المتصفح اللي نشر النسخة الأولى", "name_taken", cors);
      if (g.versions.length >= LIMITS.versionsPerGroup)
        return badCode(res, 403, "وصلنا الحد الأقصى للنسخ لهذا المود (" + LIMITS.versionsPerGroup + ") — ما نحذف القديم؛ نرفض الجديد", "full_versions", cors);
    }
  } else {
    /* مود جديد — إذا الجدار ممتلئ: نرفض الجديد وما نسحب القديم */
    if (store.groups.length >= LIMITS.groups)
      return badCode(res, 403, "الجدار وصل الحد الأقصى (" + LIMITS.groups + " مود) — ما نحذف مودات قديمة؛ نرفض الجديد", "full_wall", cors);
    g = { key, name: entry.name, modId: entry.modId, logo: entry.logo, description: entry.description, author: entry.author, license: entry.license, createdAt: Date.now(), updatedAt: Date.now(), versions: [] };
    store.groups.push(g);
  }
  /* الشعار/الاسم الأحدث يفوز إن وُجد */
  if (entry.logo) g.logo = entry.logo;
  if (entry.name) g.name = entry.name;
  if (entry.description) g.description = entry.description;
  if (entry.author) g.author = entry.author;
  if (entry.license) g.license = entry.license;
  if (entry.modId && !g.modId) g.modId = entry.modId;
  entry.tokenHash = hash;
  if (replaceIdx >= 0) {
    /* استبدال نفس الجرة — نحتفظ بـ vid وmc واسم الجرة الأصلية إن كانت الأوضح (مثلا بدل «mod.jar» و«؟») */
    const oldV = g.versions[replaceIdx];
    if (!entry.mc || entry.mc === "؟") entry.mc = oldV.mc;
    if (!entry.jarName || entry.jarName === "mod.jar") entry.jarName = oldV.jarName;
    entry.vid = oldV.vid;
    g.versions[replaceIdx] = entry;
  } else {
    const idx = g.versions.findIndex((v) => v.vid === entry.vid);
    if (idx >= 0) g.versions[idx] = entry; else g.versions.push(entry);
  }
  touchGroup(g);
  markDirty();
  scheduleSave(res);
  ok(res, { group: publicGroup(g, hash) }, cors);
  log("نشر: " + g.name + " [" + entry.loader + " " + entry.mc + "] قدرات=" + entry.caps.length + (replaceIdx >= 0 ? " (استبدال نفس الجرة)" : ""));
}

function handleEdit(body, res, cors) {
  const body2 = body || {};
  const g = groupOf(String(body2.groupId || ""));
  if (!g) return bad(res, 404, "المود غير موجود", cors);
  const v = g.versions.find((x) => x.vid === String(body2.vid || ""));
  if (!v) return bad(res, 404, "النسخة غير موجودة", cors);
  const hash = ownerHashFrom(body2);
  if (!hash || !v.tokenHash || v.tokenHash !== hash)
    return bad(res, 403, "التعديل لرافع المود فقط — السر ما يطابق", cors);
  const patch = body2.patch;
  if (patch && typeof patch === "object") {
    if (patch.name !== undefined) { v.name = cleanStr(patch.name, 80) || v.name; g.name = v.name; }
    if (patch.description !== undefined) v.description = cleanStr(patch.description, 400);
    if (patch.caps && Array.isArray(patch.caps)) v.caps = sanitizeCaps(patch.caps);
  }
  touchGroup(g);
  markDirty();
  scheduleSave(res);
  ok(res, { group: publicGroup(g, hash) }, cors);
  log("تعديل: " + g.name + " [" + v.vid + "]");
}

function handleDelete(body, res, cors) {
  const body2 = body || {};
  const g = groupOf(String(body2.groupId || ""));
  if (!g) return bad(res, 404, "المود غير موجود", cors);
  /* أدمن بسر من البيئة — يحذف أي مود */
  const isAdmin = !!(ADMIN_SECRET && typeof body2.adminSecret === "string" && body2.adminSecret && safeEq(body2.adminSecret, ADMIN_SECRET));
  const hash = ownerHashFrom(body2);
  if (!isAdmin && !hash) return bad(res, 403, "الحذف لرافع المود فقط (أو أدمن بسر الإدارة)", cors);
  if (body2.vid) {
    const v = g.versions.find((x) => x.vid === String(body2.vid));
    if (!v) return bad(res, 404, "النسخة غير موجودة", cors);
    if (!isAdmin && (!v.tokenHash || v.tokenHash !== hash))
      return bad(res, 403, "الحذف لرافع المود فقط — السر ما يطابق", cors);
    g.versions = g.versions.filter((x) => x.vid !== String(body2.vid));
    if (!g.versions.length) store.groups = store.groups.filter((x) => x.key !== g.key);
  } else {
    /* حذف المود كله: أدمن، أو من رفع كل نسخه بنفس السر */
    const mine = isAdmin || g.versions.every((v) => v.tokenHash && hash && v.tokenHash === hash);
    if (!mine) return bad(res, 403, "حذف المود كله فقط لمن رفع كل نسخه — احذف نسخك أنت تحديداً", cors);
    store.groups = store.groups.filter((x) => x.key !== g.key);
  }
  markDirty();
  scheduleSave(res);
  ok(res, { groups: allGroups(hash || (isAdmin ? "" : "")) }, cors);
  log("حذف: " + g.name + (body2.vid ? " [" + body2.vid + "]" : " كامل") + (isAdmin ? " (أدمن)" : ""));
}

/* ============ الملفات الثابتة ============ */
function serveStatic(req, res, pathname) {
  let p = pathname === "/" ? "/index.html" : pathname;
  const f = path.join(DIST, path.normalize(p).replace(/^(\.\.[\/\\])+/, ""));
  if (!f.startsWith(DIST)) { res.writeHead(403); res.end(); return; }
  fs.readFile(f, (err, data) => {
    if (err) {
      /* مسار بلا امتداد → صفحة الواجهة */
      if (!path.extname(p)) {
        fs.readFile(path.join(DIST, "index.html"), (e2, d2) => {
          if (e2) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("404"); return; }
          res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-store" });
          res.end(d2);
        });
        return;
      }
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("404");
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(data);
  });
}

function readBody(req, res, cb, cors) {
  const chunks = [];
  let n = 0;
  req.on("data", (c) => {
    n += c.length;
    if (n > LIMITS.body) {
      json(res, 413, { ok: false, error: "الحمولة أكبر من الحد (8MB) — تُنشر بيانات الوصف فقط وليس الجرة نفسها" }, cors);
      req.destroy();
      return;
    }
    chunks.push(c);
  });
  req.on("end", () => {
    try { cb(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
    catch (e) { bad(res, 400, "JSON غير صالح", cors); }
  });
  req.on("error", () => {});
}

/* ============ وسيط CurseForge و YouTube — المفاتيح تبقى بالسيرفر فقط ============ */
const extCache = new Map(); /* 10 دقائق حتى ما تخلص الحصة */
function extGet(url, headers) {
  return new Promise((resolve, reject) => {
    const hit = extCache.get(url);
    if (hit && Date.now() - hit.at < 600000) return resolve(hit.data);
    const r = https.get(url, { headers: Object.assign({ "Accept": "application/json", "User-Agent": "modforge" }, headers || {}), timeout: 9000 }, (res) => {
      let buf = "";
      res.on("data", (c) => { buf += c; });
      res.on("end", () => {
        try {
          if (res.statusCode !== 200) throw new Error("HTTP " + res.statusCode);
          const data = JSON.parse(buf);
          if (extCache.size > 200) extCache.clear();
          extCache.set(url, { at: Date.now(), data });
          resolve(data);
        } catch (e) { reject(e); }
      });
    });
    r.on("timeout", () => r.destroy(new Error("timeout")));
    r.on("error", reject);
  });
}
async function handleMedia(kind, q, res, cors) {
  const key = process.env[kind === "curse" ? "MF_CURSEFORGE_KEY" : "MF_YOUTUBE_KEY"] || "";
  if (!key) return ok(res, { enabled: false, items: [] }, cors);
  if (!q) return ok(res, { enabled: true, items: [] }, cors);
  try {
    let items;
    if (kind === "curse") {
      const j = await extGet("https://api.curseforge.com/v1/mods/search?gameId=432&classId=6&pageSize=5&sortField=2&sortOrder=desc&searchFilter=" + encodeURIComponent(q), { "x-api-key": key });
      items = (j.data || []).map((m) => ({
        name: m.name, url: (m.links && m.links.websiteUrl) || "",
        images: [m.logo && m.logo.url].concat((m.screenshots || []).map((x) => x.url)).filter(Boolean).slice(0, 8)
      }));
    } else {
      const j = await extGet("https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&safeSearch=strict&maxResults=3&q=" + encodeURIComponent(q + " minecraft mod showcase") + "&key=" + encodeURIComponent(key));
      items = (j.items || []).map((v) => ({ id: v.id && v.id.videoId, title: v.snippet && v.snippet.title })).filter((v) => v.id);
    }
    return ok(res, { enabled: true, items }, cors);
  } catch (e) { log("تعذر " + kind + ": " + e.message); return bad(res, 502, "تعذر الجلب من " + kind, cors); }
}

/* ============ الخادم ============ */
loadStore();
const bootThen = GH.enabled() ? ghPull() : Promise.resolve();
const server = http.createServer((req, res) => {
  let pathname = "/";
  try { pathname = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch (e) {}
  const cors = corsHeaders(req);

  if (req.method === "OPTIONS") {
    if (!cors) { res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify({ ok: false, error: "أصل غير مسموح (CORS)" })); return; }
    res.writeHead(204, cors);
    res.end();
    return;
  }

  if (pathname === "/api/health") {
    const totalVersions = store.groups.reduce((n, g) => n + (g.versions || []).length, 0);
    return ok(res, {
      ts: Date.now(), v: SERVER_VERSION,
      groups: store.groups.length, versions: totalVersions,
      uptime: Math.round(process.uptime()),
      adminEnabled: !!ADMIN_SECRET,
      persist: GH.enabled() ? "file+github" : "file",
      originLock: !!(process.env.MF_ALLOWED_ORIGIN || "")
    }, cors);
  }

  if (pathname.indexOf("/api/") === 0) {
    /* حد معدل الطلبات للـAPI */
    const kind = req.method === "POST" ? "post" : "get";
    const rl = rateCheck(clientIp(req), kind);
    if (!rl.ok) {
      log("تجاوز حد الطلبات: " + clientIp(req) + " (" + kind + ")");
      return badCode(res, 429, "طلبات كثيرة — انتظر " + rl.retry + " ثانية وعد محاولة", "rate", Object.assign({ "Retry-After": String(rl.retry) }, cors || {}));
    }
    /* طلبات API من أصل مرفوض → رفض (يكتب ويقرأ بس من أصول مسموحة) */
    if (req.headers.origin && !cors) return badCode(res, 403, "أصل غير مسموح (CORS) — أضف أصل موقعك بـ MF_ALLOWED_ORIGIN", "origin", null);

    if ((pathname === "/api/curse" || pathname === "/api/videos") && req.method === "GET") {
      const q = cleanStr(new URL(req.url, "http://x").searchParams.get("q"), 80);
      return handleMedia(pathname === "/api/curse" ? "curse" : "youtube", q, res, cors);
    }

    if (pathname === "/api/addons" && req.method === "GET") {
      const h = String(req.headers["x-mf-token"] || "");
      const viewer = isHashStr(h) ? h : "";
      return ok(res, { groups: allGroups(viewer) }, cors);
    }
    if (pathname.indexOf("/api/addons/") === 0 && req.method === "POST") {
      const act = pathname.slice("/api/addons/".length);
      return readBody(req, res, (body) => {
        try {
          if (act === "publish") return handlePublish(body, res, cors);
          if (act === "edit") return handleEdit(body, res, cors);
          if (act === "delete") return handleDelete(body, res, cors);
          return bad(res, 404, "عملية غير معروفة", cors);
        } catch (e) { log("خطأ API: " + (e && e.message)); return bad(res, 500, "خطأ داخلي: " + (e && e.message), cors); }
      }, cors);
    }
    return bad(res, 404, "لا يوجد مسار API كهذا", cors);
  }

  if (req.method === "GET" || req.method === "HEAD") return serveStatic(req, res, pathname);
  res.writeHead(405); res.end();
});

bootThen.then(() => {
  server.listen(PORT, "0.0.0.0", () => {
    log("الخادم v" + SERVER_VERSION + " يعمل على 0.0.0.0:" + PORT + " — dist=" + DIST);
    log("البيانات: " + DATA_FILE + (GH.enabled() ? " + مزامنة GitHub (" + GH.repo + " → " + GH.path + ")" : " (ملف محلي فقط)"));
    log("الأدمن: " + (ADMIN_SECRET ? "مفعّل (MF_ADMIN_SECRET)" : "غير مفعّل") + " — CORS: " + (process.env.MF_ALLOWED_ORIGIN || "أصل الخادم نفسه فقط"));
    log("حدود: " + LIMITS.groups + " مود كحد أقصى — الامتلاء ينرفض الجديد وما يمسح القديم — معدل الطلبات: " + RATE.post.max + " POST/" + (RATE.post.windowMs / 1000) + "s لكل IP");
  });
});
