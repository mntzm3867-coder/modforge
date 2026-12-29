/* معرض المودات: صور من Modrinth + معاينة توضيحية لقدرات كل مود بالجدار */
(function () {
  "use strict";
  var FX = { lightning: "صاعقة", beam: "شعاع", teleport: "انتقال", area_damage: "ضرر منطقة", ignite: "إشعال", iceburst: "انفجار جليد", heal: "شفاء", rain: "مطر", summon: "استدعاء", spawn_aimed: "إطلاق موجّه" };
  var COL = { lightning: "#fde047", beam: "#a78bfa", teleport: "#c084fc", area_damage: "#f87171", ignite: "#fb923c", iceburst: "#7dd3fc", heal: "#4ade80", rain: "#60a5fa", summon: "#f0abfc", spawn_aimed: "#facc15" };

  function el(tag, css, text) {
    var e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text != null) e.textContent = text; /* textContent فقط: بيانات الجدار من الزوار */
    return e;
  }
  function server() {
    var u = "";
    try { u = localStorage.getItem("mf_server_url") || ""; } catch (e) {}
    return (u || window.MF_SERVER_URL || "").replace(/\/+$/, "");
  }
  function getJson(url) {
    return fetch(url).then(function (r) { if (!r.ok) { var e = new Error("HTTP " + r.status); e.status = r.status; throw e; } return r.json(); });
  }
  function safeImg(src, css) {
    if (!/^(data:image\/(png|jpeg|webp);base64,|https:\/\/cdn\.modrinth\.com\/)/.test(src || "")) return null;
    var i = el("img", css); i.src = src; i.loading = "lazy"; i.alt = ""; return i;
  }

  /* رسم توضيحي متحرك للقدرة */
  function animate(cv, effect) {
    var c = cv.getContext("2d"), W = cv.width, H = cv.height, col = COL[effect] || "#94a3b8", t = 0;
    function dot(x, y, r, color) { c.fillStyle = color; c.fillRect(x - r, y - r, r * 2, r * 2); }
    function frame() {
      if (!cv.isConnected) return;
      t = (t + 1) % 90; var p = t / 90, i, a;
      c.clearRect(0, 0, W, H);
      dot(0, H, 0, col); c.fillStyle = "#1f2937"; c.fillRect(0, H - 14, W, 14);
      var me = 34, foe = W - 40, y = H - 28;
      if (effect === "teleport") me = p < 0.5 ? 34 : foe - 30;
      dot(me, y, 10, "#e5e7eb");
      if (effect !== "heal") dot(foe, y, 10, "#ef4444");
      c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 3;
      if (effect === "lightning" && p > 0.3 && p < 0.7) { c.beginPath(); c.moveTo(foe - 8, 0); c.lineTo(foe + 8, H / 3); c.lineTo(foe - 6, H / 2); c.lineTo(foe, y - 10); c.stroke(); }
      else if (effect === "beam") { c.fillRect(me + 12, y - 4, (foe - me - 24) * Math.min(1, p * 2), 8); }
      else if (effect === "area_damage" || effect === "iceburst") { c.beginPath(); c.arc(foe, y, 5 + p * 45, 0, 7); c.stroke(); if (effect === "iceburst") for (i = 0; i < 8; i++) { a = i * 0.785; dot(foe + Math.cos(a) * p * 55, y + Math.sin(a) * p * 40, 3, col); } }
      else if (effect === "ignite") { for (i = 0; i < 9; i++) dot(foe - 12 + i * 3, y + 8 - ((t * 2 + i * 13) % 40), 3, i % 2 ? col : "#fde047"); }
      else if (effect === "heal") { for (i = 0; i < 6; i++) { var hx = me - 20 + i * 9, hy = y - ((t + i * 15) % 50); c.fillRect(hx - 1, hy - 5, 3, 11); c.fillRect(hx - 5, hy - 1, 11, 3); } }
      else if (effect === "rain") { for (i = 0; i < 18; i++) c.fillRect(W * 0.45 + i * 9, (t * 4 + i * 23) % (H - 16), 2, 9); }
      else if (effect === "summon") { for (i = 0; i < 3; i++) dot(me + 40 + i * 30, H - 14 - Math.min(14, p * 40), 8, col); }
      else if (effect === "teleport") { for (i = 0; i < 10; i++) { a = i * 0.63 + t / 8; dot(me + Math.cos(a) * 20, y + Math.sin(a) * 20, 2, col); } }
      else if (effect !== "lightning") dot(me + (foe - me) * p, y - Math.sin(p * 3.14) * 30, 6, col);
      requestAnimationFrame(frame);
    }
    frame();
  }

  function modrinthImages(group, box) {
    var ids = [group.modId, group.key].filter(function (s, i, a) { return /^[\w-]{3,60}$/.test(s || "") && a.indexOf(s) === i; });
    var note = el("div", "color:#94a3b8;font-size:12px", "نبحث عن صور…");
    box.appendChild(note);
    (function next(i) {
      if (i >= ids.length) { note.textContent = "ماكو صور منشورة لهذا المود على Modrinth."; return; }
      getJson("https://api.modrinth.com/v2/project/" + encodeURIComponent(ids[i])).then(function (p) {
        var urls = [p.icon_url].concat((p.gallery || []).map(function (g) { return g.url; }));
        var n = 0;
        urls.forEach(function (u) { var im = safeImg(u, "width:100%;border-radius:10px;margin-bottom:8px;max-height:260px;object-fit:contain"); if (im) { box.appendChild(im); n++; } });
        if (!n) return next(i + 1);
        note.textContent = "من Modrinth: «" + p.title + "» (مطابقة بالمعرّف، تأكد إنه نفس المود)";
      }).catch(function (e) {
        if (e.status === 404) return next(i + 1);
        note.textContent = "تعذر جلب الصور من Modrinth، جرب لاحقاً.";
      });
    })(0);
  }

  function detail(body, group, back) {
    body.textContent = "";
    var b = el("button", BTN, "→ رجوع"); b.onclick = back; body.appendChild(b);
    body.appendChild(el("h3", "margin:12px 0 8px", group.name));
    var imgs = el("div"); body.appendChild(imgs); modrinthImages(group, imgs);
    body.appendChild(el("h4", "margin:14px 0 6px", "القدرات (رسم توضيحي، مو لقطة من اللعبة)"));
    var seen = {}, any = false;
    (group.versions || []).forEach(function (v) {
      (v.caps || []).forEach(function (cap) {
        var k = cap.id + "|" + cap.effect; if (seen[k]) return; seen[k] = any = true;
        var card = el("div", "background:#161a23;border-radius:12px;padding:10px;margin-bottom:10px");
        card.appendChild(el("b", "", cap.nameAr || cap.name || cap.id));
        card.appendChild(el("div", "color:#94a3b8;font-size:12px;margin:4px 0", (FX[cap.effect] || cap.effect) + " • ضرر " + cap.dmg + " • مدى " + cap.radius + " • انتظار " + cap.cooldownSec + " ثانية"));
        var cv = el("canvas", "width:100%;max-width:320px;background:#0b0d12;border-radius:8px"); cv.width = 240; cv.height = 90;
        card.appendChild(cv); body.appendChild(card);
        setTimeout(function () { animate(cv, cap.effect); }, 0);
      });
    });
    if (!any) body.appendChild(el("div", "color:#94a3b8", "هذا المود ما مسجلة إله قدرات."));
  }

  var BTN = "background:#232838;color:#eef;border:1px solid #3a4157;border-radius:10px;padding:8px 14px;font:inherit;cursor:pointer";
  function open() {
    var ov = el("div", "position:fixed;inset:0;z-index:99999;background:#0f1117;color:#eef3fb;overflow:auto;direction:rtl;padding:14px;font-family:Cairo,sans-serif");
    var x = el("button", BTN + ";float:left", "✕ إغلاق"); x.onclick = function () { ov.remove(); };
    var body = el("div", "max-width:520px;margin:0 auto;clear:both;padding-top:8px");
    ov.appendChild(x); ov.appendChild(el("h2", "margin:4px 0", "معرض المودات")); ov.appendChild(body);
    document.body.appendChild(ov);
    function load() {
      body.textContent = "نحمّل المودات… (السيرفر ممكن يحتاج شوية حتى يصحى)";
      getJson(server() + "/api/addons").then(function (j) {
        (function list() {
          body.textContent = "";
          if (!(j.groups || []).length) body.textContent = "ماكو مودات منشورة بعد.";
          (j.groups || []).forEach(function (g) {
            var row = el("button", BTN + ";display:flex;align-items:center;gap:10px;width:100%;margin-bottom:8px;text-align:right");
            var lg = safeImg(g.logo, "width:44px;height:44px;border-radius:8px;object-fit:cover"); if (lg) row.appendChild(lg);
            row.appendChild(el("span", "font-weight:700", g.name));
            row.onclick = function () { detail(body, g, list); };
            body.appendChild(row);
          });
        })();
      }).catch(function () {
        body.textContent = "تعذر الاتصال بالسيرفر. ";
        var r = el("button", BTN, "إعادة المحاولة"); r.onclick = load; body.appendChild(r);
      });
    }
    load();
  }
  function init() {
    var f = el("button", BTN + ";position:fixed;bottom:14px;left:14px;z-index:9999;box-shadow:0 4px 14px #0008", "🖼 صور وقدرات");
    f.onclick = open; document.body.appendChild(f);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
