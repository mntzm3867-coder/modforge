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
    var seen = {}, any = false;
    (group.versions || []).forEach(function (v) {
      (v.caps || []).forEach(function (cap) {
        var k = cap.id + "|" + cap.effect; if (seen[k]) return; seen[k] = any = true;
        var card = el("div", "background:#161a23;border-radius:12px;padding:10px;margin-bottom:10px");
        card.appendChild(el("b", "", cap.nameAr || cap.name || cap.id));
        card.appendChild(el("div", "color:#94a3b8;font-size:12px;margin:4px 0", (FX[cap.effect] || cap.effect) + " • ضرر " + cap.dmg + " • مدى " + cap.radius + " • انتظار " + cap.cooldownSec + " ثانية"));
        card.appendChild(link("▶ شوف هذي القدرة", "https://www.youtube.com/results?search_query=" + encodeURIComponent(group.name + " " + (cap.name || "") + " minecraft")));
        body.appendChild(card);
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
