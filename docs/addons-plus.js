/* قسم الإضافات: فحص توافق الـ jar قبل الرفع + بحث وتصفية بالجدار */
(function () {
  "use strict";
  var FALLBACK = { fabric: ["26.4.1", "26.4", "26.3", "26.2", "26.1.2", "26.1.1", "26.1", "1.21.11", "1.21.1", "1.21", "1.20.1"], forge: ["1.20.1"], neoforge: ["1.21.1"] };
  var NAMES = { fabric: "Fabric", forge: "Forge", neoforge: "NeoForge" };
  function supported() {
    var v = window.MF16_ENGINE && window.MF16_ENGINE.CONST && window.MF16_ENGINE.CONST.VERSIONS;
    if (!v) return FALLBACK;
    var out = { fabric: [], forge: [], neoforge: [] };
    Object.keys(v).forEach(function (mc) { (v[mc].loaders || []).forEach(function (l) { l = l === "neo" ? "neoforge" : l; if (out[l]) out[l].push(mc); }); });
    return out;
  }
  function el(tag, css, t) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (t != null) e.textContent = t; return e; }
  var FIELD = "background:#161a23;color:#eef;border:1px solid #3a4157;border-radius:10px;padding:9px;font:inherit;min-width:0";

  /* ---- مطابقة الإصدارات ---- */
  function cmp(a, b) {
    a = a.split("."); b = b.split(".");
    for (var i = 0; i < 3; i++) { var d = (+a[i] || 0) - (+b[i] || 0); if (d) return d < 0 ? -1 : 1; }
    return 0;
  }
  /* صيغة Forge: [1.20,1.21) أو [1.20.1] */
  function inMaven(v, range) {
    var parts = range.match(/[\[\(][^\[\]\(\)]*[\]\)]/g);
    if (!parts) return true; /* رقم مجرد = توصية */
    return parts.some(function (p) {
      var x = p.slice(1, -1).split(",").map(function (s) { return s.trim(); });
      if (x.length === 1) return cmp(v, x[0]) === 0;
      return (!x[0] || cmp(v, x[0]) > (p[0] === "[" ? -1 : 0)) && (!x[1] || cmp(v, x[1]) < (p.slice(-1) === "]" ? 1 : 0));
    });
  }
  /* صيغة Fabric: ~1.20.1 أو >=1.20 <1.21 أو 1.20.x */
  function inFabric(v, spec) {
    return [].concat(spec).some(function (s) {
      return String(s).split("||").some(function (alt) {
        return alt.trim().split(/\s+/).every(function (c) {
          var m = /^(>=|<=|>|<|=|~|\^)?\s*(\d+(?:\.\d+)*)(\.[xX*])?/.exec(c);
          if (!m) return true;
          var op = m[1] || "=", t = m[2], p = t.split(".");
          if (m[3]) return v === t || v.indexOf(t + ".") === 0;
          if (op === ">=") return cmp(v, t) >= 0;
          if (op === "<=") return cmp(v, t) <= 0;
          if (op === ">") return cmp(v, t) > 0;
          if (op === "<") return cmp(v, t) < 0;
          if (op === "~") return cmp(v, t) >= 0 && v.split(".")[0] === p[0] && v.split(".")[1] === (p[1] || "0");
          if (op === "^") return cmp(v, t) >= 0 && v.split(".")[0] === p[0];
          return cmp(v, t) === 0;
        });
      });
    });
  }

  /* ---- قراءة المحركات من الـ jar ---- */
  function entries(buf) {
    var d = new DataView(buf), e = buf.byteLength - 22, out = {};
    while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) return out;
    var n = d.getUint16(e + 10, true), p = d.getUint32(e + 16, true);
    for (var i = 0; i < n && p + 46 <= buf.byteLength; i++) {
      var nl = d.getUint16(p + 28, true), name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl));
      if (/^(fabric\.mod\.json|META-INF\/(neoforge\.)?mods\.toml)$/.test(name)) out[name] = { method: d.getUint16(p + 10, true), size: d.getUint32(p + 20, true), off: d.getUint32(p + 42, true) };
      p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
    return out;
  }
  function read(buf, x) {
    var d = new DataView(buf), raw = new Uint8Array(buf, x.off + 30 + d.getUint16(x.off + 26, true) + d.getUint16(x.off + 28, true), x.size);
    if (!x.method) return Promise.resolve(new TextDecoder().decode(raw));
    return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  }
  function targets(buf) {
    var z = entries(buf);
    return Promise.all(Object.keys(z).map(function (name) {
      return read(buf, z[name]).then(function (t) {
        if (name === "fabric.mod.json") { var j = JSON.parse(t); return [{ loader: "fabric", fabric: (j.depends || {}).minecraft }]; }
        var deps = {};
        t.split(/^\s*\[\[/m).forEach(function (b) {
          var id = /^dependencies\./.test(b) && (/modId\s*=\s*["']([^"']+)/.exec(b) || [])[1];
          if (id) deps[id] = (/versionRange\s*=\s*["']([^"']*)/.exec(b) || [])[1] || "";
        });
        var mc = deps.minecraft || "";
        if (name.indexOf("neoforge") > 0) return [{ loader: "neoforge", maven: mc }];
        /* mods.toml: اعتماد neoforge يعني نيو فورج فقط؛ اعتماد forge يعني فورج */
        return [{ loader: "neoforge" in deps && !("forge" in deps) ? "neoforge" : "forge", maven: mc }];
      }).catch(function () { return []; });
    })).then(function (a) { return [].concat.apply([], a); });
  }
  function judge(list) {
    var sup = supported(), good = [], bad = [];
    list.forEach(function (t) {
      var ok = (sup[t.loader] || []).filter(function (v) { return t.loader === "fabric" ? !t.fabric || inFabric(v, t.fabric) : !t.maven || inMaven(v, t.maven); });
      (ok.length ? good : bad).push(NAMES[t.loader] + " " + (ok.length ? ok.join("، ") : String(t.fabric || t.maven || "")));
    });
    return { good: good, bad: bad, reject: !good.length && !!bad.length };
  }

  window.MF_COMPAT = { targets: targets, inFabric: inFabric, inMaven: inMaven, supported: supported };

  function banner(title, lines, color) {
    var old = document.getElementById("mf-compat"); if (old) old.remove();
    var b = el("div", "position:fixed;top:12px;left:12px;right:12px;max-width:440px;margin:auto;z-index:100001;background:#0f1117;color:#eef3fb;border:2px solid " + color + ";border-radius:14px;padding:12px;direction:rtl;font-family:Cairo,sans-serif");
    b.id = "mf-compat"; b.className = "mf-sys"; b.appendChild(el("b", "display:block;margin-bottom:4px", title));
    lines.forEach(function (l) { b.appendChild(el("div", "font-size:13px", l)); });
    var x = el("button", FIELD + ";margin-top:8px;cursor:pointer", "تمام"); x.onclick = function () { b.remove(); }; b.appendChild(x);
    document.body.appendChild(b);
  }
  function check(file, pass, reset) {
    var old = document.getElementById("mf-compat"); if (old) old.remove();
    if (!/\.jar$/i.test(file.name) || file.size > 150 * 1048576) return pass();
    file.arrayBuffer().then(targets).then(function (list) {
      var r = judge(list), sup = supported();
      if (r.reject) {
        reset();
        return banner("⛔ المود غير مقبول", ["محركه/إصداره: " + r.bad.join(" • "), "المدعوم: Fabric (" + sup.fabric.length + " إصدار)، Forge " + sup.forge.join("، ") + "، NeoForge " + sup.neoforge.join("، ")], "#ef4444");
      }
      if (r.bad.length) banner("⚠️ مقبول مع تنبيه", ["المدعوم: " + r.good.join(" • "), "غير المدعوم: " + r.bad.join(" • ")], "#fbbf24");
      pass();
    }).catch(function () { pass(); });
  }

  /* نوقف حدث الرفع، نفحص، وبعدها نعيده للموقع إذا مقبول */
  var passing = false;
  document.addEventListener("change", function (ev) {
    var t = ev.target;
    if (passing || !t || t.getAttribute("data-testid") !== "addon-file" || !t.files || !t.files[0]) return;
    ev.stopImmediatePropagation();
    check(t.files[0], function () { passing = true; try { t.dispatchEvent(new Event("change", { bubbles: true })); } finally { passing = false; } }, function () { t.value = ""; });
  }, true);
  document.addEventListener("drop", function (ev) {
    var f = ev.dataTransfer && ev.dataTransfer.files[0], t = ev.target;
    var onAddons = document.querySelector('[data-testid="addon-file"]');
    if (passing || !f || !onAddons || !/\.jar$/i.test(f.name)) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    check(f, function () {
      var dt = new DataTransfer(); dt.items.add(f); passing = true;
      try { t.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); } finally { passing = false; }
    }, function () {});
  }, true);

  /* ---- البحث والتصفية ---- */
  var data = {}, loadedAt = 0, bar, q, loader, ver, none;
  function server() { var u = ""; try { u = localStorage.getItem("mf_server_url") || ""; } catch (e) {} return (u || window.MF_SERVER_URL || "").replace(/\/+$/, ""); }
  function load() {
    if (Date.now() - loadedAt < 15000) return; loadedAt = Date.now();
    fetch(server() + "/api/addons").then(function (r) { return r.json(); }).then(function (j) { (j.groups || []).forEach(function (g) { data[g.key] = g; }); apply(); }).catch(function () {});
  }
  function apply() {
    if (!bar || !bar.isConnected) return;
    var text = q.value.trim().toLowerCase(), shown = 0;
    document.querySelectorAll('[data-testid^="wall-card-"]').forEach(function (card) {
      var g = data[card.getAttribute("data-testid").slice(10)];
      if (!g) load();
      var name = (g ? g.name + " " + g.modId + " " + g.author : card.textContent).toLowerCase();
      var match = (!text || name.indexOf(text) >= 0) && (!(loader.value || ver.value) || !g || (g.versions || []).some(function (v) {
        var l = String(v.loader).toLowerCase(); if (l === "neo") l = "neoforge";
        return (!loader.value || l === loader.value) && (!ver.value || v.mc === ver.value);
      }));
      var want = match ? "" : "none";
      if (card.style.display !== want) card.style.display = want;
      if (match) shown++;
    });
    var d = shown ? "none" : "";
    if (none.style.display !== d) none.style.display = d;
  }
  function select(first, items) {
    var s = el("select", FIELD + ";flex:1");
    [["", first]].concat(items).forEach(function (i) { var o = el("option", "", i[1]); o.value = i[0]; s.appendChild(o); });
    s.onchange = apply; return s;
  }
  function mount() {
    var card = document.querySelector('[data-testid^="wall-card-"]');
    if (!card) return;
    if (!bar) {
      var sup = supported(), all = [].concat(sup.fabric, sup.forge, sup.neoforge).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(cmp).reverse();
      bar = el("div", "display:flex;flex-wrap:wrap;gap:8px;margin:4px 0");
      q = el("input", FIELD + ";flex:1 0 100%"); q.type = "search"; q.placeholder = "🔎 ابحث عن مود بالاسم"; q.oninput = apply;
      loader = select("كل المحركات", [["fabric", "Fabric"], ["forge", "Forge"], ["neoforge", "NeoForge"]]);
      ver = select("كل الإصدارات", all.map(function (v) { return [v, v]; }));
      none = el("div", "display:none;flex:1 0 100%;text-align:center;color:#94a3b8", "ماكو مود يطابق البحث.");
      [q, loader, ver, none].forEach(function (x) { bar.appendChild(x); });
    }
    if (!bar.isConnected) { card.parentNode.insertBefore(bar, card); load(); }
    apply();
  }
  var queued = false;
  new MutationObserver(function () {
    if (queued) return; queued = true;
    requestAnimationFrame(function () { queued = false; mount(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
