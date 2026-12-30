/* معرض المودات: صور من CurseForge و Modrinth + فيديوهات قدرات المودات */
(function () {
  "use strict";
  var FX = { lightning: "صاعقة", beam: "شعاع", teleport: "انتقال", area_damage: "ضرر منطقة", ignite: "إشعال", iceburst: "انفجار جليد", heal: "شفاء", rain: "مطر", summon: "استدعاء", spawn_aimed: "إطلاق موجّه" };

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

  function link(text, url) {
    var a = el("a", BTN + ";display:inline-block;text-decoration:none;margin:0 0 8px 8px", text);
    a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; return a;
  }
  function media(path, q) { return getJson(server() + path + "?q=" + encodeURIComponent(q)); }

  function curse(q, box) {
    box.textContent = "";
    box.appendChild(link("🔎 افتح في CurseForge", "https://www.curseforge.com/minecraft/search?class=mc-mods&search=" + encodeURIComponent(q)));
    var note = el("div", "color:#94a3b8;font-size:12px", "نبحث في CurseForge…"); box.appendChild(note);
    media("/api/curse", q).then(function (j) {
      if (!j.enabled) { note.textContent = "صور CurseForge داخل الموقع تحتاج مفتاح بالسيرفر."; return; }
      note.textContent = j.items.length ? "نتائج البحث (تأكد من اسم المود):" : "ماكو نتائج.";
      j.items.forEach(function (m) {
        box.appendChild(el("b", "display:block;margin:10px 0 6px", m.name));
        m.images.forEach(function (u) { var im = safeImg(u, "width:100%;border-radius:10px;margin-bottom:8px;max-height:260px;object-fit:contain"); if (im) box.appendChild(im); });
      });
    }).catch(function () { note.textContent = "تعذر الجلب من CurseForge."; });
  }

  function videos(q, box) {
    var s = encodeURIComponent(q + " minecraft mod showcase");
    box.appendChild(link("▶ يوتيوب", "https://www.youtube.com/results?search_query=" + s));
    box.appendChild(link("♪ تيك توك", "https://www.tiktok.com/search?q=" + s));
    var list = el("div"); box.appendChild(list);
    media("/api/videos", q).then(function (j) {
      j.items.forEach(function (v) {
        if (!/^[\w-]{11}$/.test(v.id)) return;
        var f = el("iframe", "width:100%;aspect-ratio:16/9;border:0;border-radius:10px;margin-bottom:10px");
        f.src = "https://www.youtube-nocookie.com/embed/" + v.id; f.title = v.title || ""; f.allow = "fullscreen; encrypted-media; picture-in-picture"; f.allowFullscreen = true;
        list.appendChild(f);
      });
    }).catch(function () {});
  }

  /* أنيميشن توضيحي بأسلوب البكسل: شخصية، هدف، جزيئات، اهتزاز ورقم الضرر */
  var COL = { lightning: "#fde047", beam: "#c084fc", teleport: "#e879f9", area_damage: "#fb7185", ignite: "#fb923c", iceburst: "#7dd3fc", heal: "#4ade80", rain: "#60a5fa", summon: "#f0abfc", spawn_aimed: "#facc15" };
  function animate(cv, cap) {
    var c = cv.getContext("2d"), t = 0, fx = cap.effect, col = COL[fx] || "#e5e7eb", G = 138;
    function r(x, y, w, h, k) { c.fillStyle = k; c.fillRect(x | 0, y | 0, w, h); }
    function guy(x, skin, shirt, hit) {
      var b = hit ? "#fff" : shirt;
      r(x, G - 44, 16, 16, hit ? "#fff" : skin); r(x + 3, G - 39, 3, 3, "#111"); r(x + 10, G - 39, 3, 3, "#111");
      r(x, G - 28, 16, 16, b); r(x - 5, G - 28, 5, 14, b); r(x + 16, G - 28, 5, 14, b);
      r(x + 1, G - 12, 6, 12, "#334155"); r(x + 9, G - 12, 6, 12, "#334155");
    }
    function sparks(x, y, p, n, k) { for (var i = 0; i < n; i++) { var a = i * 6.283 / n + i, d = p * (30 + (i % 3) * 14); r(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7 + p * p * 20, 4, 4, i % 3 ? k : "#fff"); } }
    function frame() {
      if (!cv.isConnected) return;
      t = (t + 1) % 120;
      var p = t / 120, hit = p > 0.45 && p < 0.75, q = (p - 0.45) / 0.3, i, me = 44, foe = 250, friendly = fx === "heal";
      c.save(); c.clearRect(0, 0, 320, 170);
      if (hit && !friendly && t % 4 < 2) c.translate(3, -2);
      r(-4, -4, 328, 174, "#0b1020"); for (i = 0; i < 20; i++) r((i * 67) % 320, (i * 29) % 70, 2, 2, "#475569");
      for (i = 0; i < 21; i++) { r(i * 16, G, 16, 6, i % 2 ? "#4d7c0f" : "#65a30d"); r(i * 16, G + 6, 16, 30, i % 2 ? "#713f12" : "#854d0e"); }
      if (fx === "teleport" && p > 0.4) me = foe - 44;
      guy(me, "#f2c79b", "#6366f1", false);
      if (!friendly) guy(foe, "#86b36b", "#7f1d1d", hit && t % 6 < 3);
      if (p < 0.4) sparks(me + 8, G - 24, 1 - p / 0.4, 10, col); /* شحن */
      if (fx === "beam" && p > 0.4 && p < 0.75) { r(me + 22, G - 27, foe - me - 22, 12, col); r(me + 22, G - 23, foe - me - 22, 4, "#fff"); }
      if (fx === "lightning" && hit) { var x = foe + 8, y = 0; for (i = 0; i < 9; i++) { var nx = foe + 8 + (i % 2 ? 9 : -9); r(Math.min(x, nx), y, Math.abs(nx - x) + 4, 4, col); r(nx, y, 5, 14, "#fff"); x = nx; y += 12; } }
      if (fx === "spawn_aimed" && p > 0.2 && p <= 0.45) { var k = (p - 0.2) / 0.25; r(me + 20 + (foe - me - 20) * k, G - 30 - Math.sin(k * 3.14) * 40, 10, 10, col); r(me + 8 + (foe - me - 20) * k, G - 28 - Math.sin(k * 3.14) * 34, 6, 6, "#fff"); }
      if (fx === "rain" && p > 0.3 && p < 0.85) for (i = 0; i < 16; i++) r(foe - 60 + i * 9, (t * 7 + i * 31) % G, 3, 12, col);
      if (fx === "ignite" && hit) for (i = 0; i < 18; i++) r(foe - 6 + (i * 7) % 28, G - (t * 3 + i * 11) % 52, 5, 7, i % 2 ? col : "#fde047");
      if (fx === "iceburst" && hit) for (i = 0; i < 7; i++) r(foe - 26 + i * 11, G - 10 - (i % 3) * 13 * Math.min(1, q * 2), 8, 10 + (i % 3) * 13, i % 2 ? col : "#e0f2fe");
      if (fx === "summon" && p > 0.35) for (i = 0; i < 3; i++) guy(90 + i * 42, "#c4b5fd", "#7c3aed", false);
      if (fx === "heal" && p > 0.3) for (i = 0; i < 9; i++) { var hx = me - 18 + (i * 13) % 52, hy = G - (t + i * 17) % 70; r(hx, hy, 3, 11, col); r(hx - 4, hy + 4, 11, 3, col); }
      if (hit && !friendly) { sparks(foe + 8, G - 24, q, 22, col); if (fx === "area_damage") { c.strokeStyle = col; c.lineWidth = 5; c.beginPath(); c.arc(foe + 8, G - 20, 6 + q * 60, 0, 6.3); c.stroke(); } c.fillStyle = "#fff"; c.font = "bold 18px monospace"; c.fillText("-" + (cap.dmg || "?"), foe - 2, G - 52 - q * 26); }
      c.restore(); requestAnimationFrame(frame);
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
    body.appendChild(el("h4", "margin:14px 0 6px", "🎬 فيديوهات القدرات"));
    var vids = el("div"); body.appendChild(vids); videos(group.name, vids);
    body.appendChild(el("h4", "margin:14px 0 6px", "🖼 صور من CurseForge"));
    var cf = el("div"); body.appendChild(cf); curse(group.name, cf);
    body.appendChild(el("h4", "margin:14px 0 6px", "صور من Modrinth"));
    var imgs = el("div"); body.appendChild(imgs); modrinthImages(group, imgs);
    body.appendChild(el("h4", "margin:14px 0 6px", "القدرات"));
    var seen = {}, groups = { skill: [], entity: [], weapon: [], item: [] };
    (group.versions || []).forEach(function (v) {
      (v.caps || []).forEach(function (cap) {
        var kind = cap.kind === "cap" ? "skill" : cap.kind, k = kind + "|" + cap.id;
        if (seen[k] || !groups[kind]) return; seen[k] = true; groups[kind].push(cap);
      });
    });
    if (!groups.skill.length) body.appendChild(el("div", "color:#fbbf24;margin-bottom:8px", "هذا المود ما بيه قدرات خاصة."));
    groups.skill.forEach(function (cap) {
      var card = el("div", "background:#161a23;border-radius:12px;padding:10px;margin-bottom:10px");
      card.appendChild(el("b", "", cap.nameAr || cap.name || cap.id));
      var cv = el("canvas", "width:100%;border-radius:10px;margin:8px 0;image-rendering:pixelated"); cv.width = 320; cv.height = 170;
      card.appendChild(cv);
      card.appendChild(el("div", "color:#94a3b8;font-size:12px", "أنيميشن توضيحي، مو لقطة من اللعبة"));
      card.appendChild(link("▶ شوفها بفيديو حقيقي", "https://www.youtube.com/results?search_query=" + encodeURIComponent(group.name + " " + (cap.name || "") + " minecraft")));
      body.appendChild(card);
      setTimeout(function () { animate(cv, cap); }, 0);
    });
    [["entity", "🐉 المخلوقات"], ["weapon", "⚔ الأسلحة"], ["item", "💎 العناصر"]].forEach(function (x) {
      if (!groups[x[0]].length) return;
      body.appendChild(el("h4", "margin:14px 0 6px", x[1]));
      body.appendChild(el("div", "background:#161a23;border-radius:12px;padding:10px;line-height:2", groups[x[0]].map(function (c) { return c.nameAr || c.name || c.id; }).join(" • ")));
    });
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
          var inp = el("input", "width:100%;box-sizing:border-box;margin-bottom:8px;padding:10px;border-radius:10px;border:1px solid #3a4157;background:#161a23;color:#eef;font:inherit");
          inp.placeholder = "ابحث عن أي مود (بالإنكليزي)";
          var go = el("button", BTN + ";width:100%;margin-bottom:12px", "بحث");
          go.onclick = function () {
            var q = inp.value.trim(); if (!q) return;
            detail(body, { name: q, versions: [] }, list);
          };
          body.appendChild(inp); body.appendChild(go);
          if (!(j.groups || []).length) body.appendChild(el("div", "", "ماكو مودات منشورة بعد."));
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
  /* الزر داخل قسم الإضافات */
  var btn;
  function mount() {
    var input = document.querySelector('[data-testid="addon-file"]');
    if (!input || (btn && btn.isConnected)) return;
    var section = input.closest("section") || input.parentNode;
    if (!btn) { btn = el("button", BTN + ";width:100%;margin:0 0 12px", "🖼 صور وقدرات المودات"); btn.type = "button"; btn.onclick = open; }
    section.parentNode.insertBefore(btn, section);
  }
  new MutationObserver(mount).observe(document.documentElement, { childList: true, subtree: true });
  mount();
})();
