/* قسم «إضافات كاملة»: يدمج مودات كاملة داخل jar مودك (Jar-in-Jar) */
(function () {
  "use strict";
  var enc = new TextEncoder(), MAX = 150 * 1048576;
  var API = "https://api.modrinth.com/v2";
  function el(tag, css, t) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (t != null) e.textContent = t; return e; }
  var BTN = "background:#232838;color:#eef;border:1px solid #3a4157;border-radius:10px;padding:10px 14px;font:inherit;cursor:pointer;display:inline-block;text-decoration:none;margin:0 0 8px 8px";
  var FIELD = "background:#161a23;color:#eef;border:1px solid #3a4157;border-radius:10px;padding:10px;font:inherit;width:100%;box-sizing:border-box;margin-bottom:8px";
  var CARD = "background:#161a23;border-radius:12px;padding:10px;margin-bottom:8px";
  function getJson(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); }
  function cdn(u) { return /^https:\/\/cdn\.modrinth\.com\//.test(u || ""); }

  var base = null, mods = [], mc = "", root, msg, listEl, depsEl, buildBtn;

  /* معلومات jar: المحركات، رقم المود، المتطلبات */
  function info(name, buf) {
    var Z = window.MF_ZIP, C = window.MF_COMPAT;
    var list = Z.readZip(buf);
    return Promise.all([C.targets(buf), Z.inspect(buf)]).then(function (r) {
      var x = list.find(function (e) { return /^(fabric\.mod\.json|META-INF\/(neoforge\.)?mods\.toml)$/.test(e.name); });
      if (!x || !r[0].length) throw new Error("ما هو مود Fabric أو Forge أو NeoForge");
      return Z.text(buf, x).then(function (t) {
        var id, ver;
        if (x.name === "fabric.mod.json") { var j = JSON.parse(t); id = j.id; ver = j.version; }
        else {
          var block = t.split(/^\s*\[\[mods\]\]/m)[1] || "";
          id = (/modId\s*=\s*["']([^"']+)/.exec(block) || [])[1];
          ver = (/\bversion\s*=\s*["']([^"'$]+)["']/.exec(block) || [])[1];
        }
        return { name: name, buf: buf, list: list, targets: r[0], deps: r[1] ? r[1].ids : [], id: String(id || name).replace(/[^\w.-]/g, "_"), version: ver || "1.0.0" };
      });
    });
  }
  function fits(m) {
    var C = window.MF_COMPAT;
    return m.targets.some(function (t) {
      return t.loader === base.loader && (t.loader === "fabric" ? !t.fabric || C.inFabric(mc, t.fabric) : !t.maven || C.inMaven(mc, t.maven));
    });
  }
  function say(t, bad) { msg.textContent = t; msg.style.color = bad ? "#f87171" : "#4ade80"; }

  function add(name, buf) {
    if (!base || !mc) return Promise.resolve(say("أول شي ارفع مودك واختار الإصدار.", true));
    return info(name, buf).then(function (m) {
      if (!fits(m)) return say("⛔ «" + name + "» مرفوض: ما يناسب " + base.loader + " " + mc, true);
      if (m.id === base.id || mods.some(function (x) { return x.id === m.id; })) return say("«" + name + "» مضاف من قبل.", true);
      mods.push(m); say("✅ انضاف «" + name + "»"); render();
    }).catch(function (e) { say("⛔ «" + name + "»: " + e.message, true); });
  }

  function latest(slug) {
    return getJson(API + "/project/" + encodeURIComponent(slug) + "/version?loaders=" + encodeURIComponent(JSON.stringify([base.loader])) + "&game_versions=" + encodeURIComponent(JSON.stringify([mc]))).then(function (vs) {
      var v = vs.find(function (x) { return x.version_type === "release"; }) || vs[0];
      var f = v && (v.files.find(function (y) { return y.primary; }) || v.files[0]);
      if (!f || !cdn(f.url)) throw new Error("ماكو نسخة لـ " + base.loader + " " + mc);
      return { url: f.url, name: f.filename.replace(/[^\w.+-]/g, "_"), size: f.size || 0 };
    });
  }
  function fromModrinth(slug) {
    say("ننزّل…");
    latest(slug).then(function (f) {
      if (f.size > MAX) throw new Error("الملف أكبر من 150MB");
      return fetch(f.url).then(function (r) { if (!r.ok) throw new Error("فشل التنزيل"); return r.arrayBuffer(); }).then(function (b) { return add(f.name, b); });
    }).catch(function (e) { say(e.message, true); });
  }

  /* نافذة المتطلبات اللي لازم يثبتها اللاعب */
  function renderDeps() {
    depsEl.textContent = "";
    var have = [base].concat(mods).map(function (m) { return m && m.id; });
    var need = [];
    mods.concat(base ? [base] : []).forEach(function (m) { m.deps.forEach(function (d) { if (have.indexOf(d) < 0 && need.indexOf(d) < 0) need.push(d); }); });
    if (!need.length) return;
    var box = el("div", CARD + ";border:1px solid #fbbf24");
    box.appendChild(el("b", "display:block;margin-bottom:6px", "⚠️ يحتاج متطلبات (حطها بمجلد mods)"));
    need.forEach(function (d) {
      var slug = { fabric: "fabric-api", geckolib3: "geckolib" }[d] || d;
      var row = el("div", "margin-bottom:6px"); row.appendChild(el("span", "", "📦 " + d + " "));
      var b = el("button", BTN, "تحميل"); b.onclick = function () {
        b.disabled = true;
        latest(slug).then(function (f) { var a = el("a"); a.href = f.url; a.rel = "noopener"; a.target = "_blank"; document.body.appendChild(a); a.click(); a.remove(); b.disabled = false; })
          .catch(function () { b.textContent = "ما لگيناه، نزله يدوياً"; });
      };
      var into = el("button", BTN, "ادمجه وياهم"); into.onclick = function () { fromModrinth(slug); };
      row.appendChild(b); row.appendChild(into); box.appendChild(row);
    });
    depsEl.appendChild(box);
  }
  function render() {
    listEl.textContent = "";
    mods.forEach(function (m, i) {
      var row = el("div", CARD); row.appendChild(el("span", "", "🧩 " + m.name + " "));
      var x = el("button", BTN + ";margin:0 8px", "حذف"); x.onclick = function () { mods.splice(i, 1); render(); };
      row.appendChild(x); listEl.appendChild(row);
    });
    buildBtn.disabled = !base || !mods.length;
    renderDeps();
  }

  function merge() {
    var Z = window.MF_ZIP, files = new Map(), bad = mods.filter(function (m) { return !fits(m); });
    if (bad.length) return say("⛔ احذف أول: " + bad.map(function (m) { return m.name; }).join("، "), true);
    var dir = base.loader === "fabric" ? "META-INF/jars/" : "META-INF/jarjar/";
    var metaName = base.loader === "fabric" ? "fabric.mod.json" : "META-INF/jarjar/metadata.json";
    var entry = base.list.find(function (e) { return e.name === metaName; });
    (entry ? Z.text(base.buf, entry) : Promise.resolve("{}")).then(function (t) {
      var j = JSON.parse(t); j.jars = j.jars || [];
      mods.forEach(function (m) {
        var path = dir + m.id + ".jar";
        files.set(path, new Uint8Array(m.buf));
        j.jars = j.jars.filter(function (x) { return (x.file || x.path) !== path; });
        j.jars.push(base.loader === "fabric" ? { file: path } : { identifier: { group: "mf.added", artifact: m.id }, version: { range: "[" + m.version + ",)", artifactVersion: m.version }, path: path, isObfuscated: false });
      });
      files.set(metaName, enc.encode(JSON.stringify(j, null, 2)));
      var blob = Z.writeZip(base.buf, base.list, files), u = URL.createObjectURL(blob), a = el("a");
      a.href = u; a.download = base.name.replace(/\.jar$/i, "") + "-full.jar"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
      say("✅ انزل الملف. جربه باللعبة.");
    }).catch(function (e) { say("فشل الدمج: " + e.message, true); });
  }

  function filePick(label, multiple, onFiles) {
    var w = el("label", "display:block;margin-bottom:8px"); w.appendChild(el("div", "margin-bottom:4px", label));
    var i = el("input", FIELD); i.type = "file"; i.accept = ".jar"; i.multiple = multiple; i.setAttribute("data-mf", "full");
    i.onchange = function () { var fs = Array.from(i.files); i.value = ""; onFiles(fs); };
    w.appendChild(i); return w;
  }

  function build() {
    root = el("div", "position:fixed;top:0;left:0;right:0;bottom:0;z-index:99998;background:#0f1117;color:#eef3fb;overflow:auto;direction:rtl;padding:14px;font-family:Cairo,sans-serif;display:none");
    var body = el("div", "max-width:520px;margin:0 auto");
    body.appendChild(el("h2", "margin:6px 0", "➕ إضافات كاملة"));
    body.appendChild(el("p", "color:#94a3b8;margin:0 0 10px", "تضيف مود كامل داخل مودك: ابنِ مودك، ارفعه هنا، أضف المودات، ونزّل ملف واحد."));
    var verSel = el("select", FIELD);
    body.appendChild(filePick("1️⃣ مودك (الـ jar اللي بنيته)", false, function (fs) {
      if (!fs[0] || fs[0].size > MAX) return say("الملف أكبر من 150MB", true);
      fs[0].arrayBuffer().then(function (b) { return info(fs[0].name, b); }).then(function (m) {
        var C = window.MF_COMPAT, sup = C.supported();
        var t = m.targets[0]; m.loader = t.loader;
        var opts = (sup[m.loader] || []).filter(function (v) { return m.loader === "fabric" ? !t.fabric || C.inFabric(v, t.fabric) : !t.maven || C.inMaven(v, t.maven); });
        if (!opts.length) return say("⛔ إصدار مودك غير مدعوم", true);
        base = m; mods = []; mc = opts[0]; verSel.textContent = "";
        opts.forEach(function (v) { var o = el("option", "", m.loader + " " + v); o.value = v; verSel.appendChild(o); });
        say("✅ مودك: " + m.name + " (" + m.loader + ")"); render();
      }).catch(function (e) { say("⛔ " + e.message, true); });
    }));
    verSel.onchange = function () { mc = verSel.value; render(); };
    body.appendChild(verSel);
    body.appendChild(filePick("2️⃣ ارفع مودات تضيفها", true, function (fs) {
      fs.reduce(function (p, f) { return p.then(function () { return f.size > MAX ? say("«" + f.name + "» أكبر من 150MB", true) : f.arrayBuffer().then(function (b) { return add(f.name, b); }); }); }, Promise.resolve());
    }));
    var q = el("input", FIELD); q.placeholder = "أو ابحث في Modrinth (مثل ice and fire)";
    var go = el("button", BTN, "🔎 بحث"), res = el("div");
    go.onclick = function () {
      if (!base) return say("أول شي ارفع مودك.", true);
      res.textContent = "نبحث…";
      var facets = JSON.stringify([["project_type:mod"], ["categories:" + base.loader], ["versions:" + mc]]);
      getJson(API + "/search?limit=8&query=" + encodeURIComponent(q.value.trim()) + "&facets=" + encodeURIComponent(facets)).then(function (j) {
        res.textContent = j.hits.length ? "" : "ماكو نتائج تناسب محرك وإصدار مودك.";
        j.hits.forEach(function (h) {
          var row = el("div", CARD + ";display:flex;gap:10px;align-items:center");
          if (cdn(h.icon_url)) { var im = el("img", "width:40px;height:40px;border-radius:8px"); im.src = h.icon_url; im.alt = ""; row.appendChild(im); }
          row.appendChild(el("span", "flex:1", h.title));
          var b = el("button", BTN + ";margin:0", "أضف"); b.onclick = function () { fromModrinth(h.slug); }; row.appendChild(b); res.appendChild(row);
        });
      }).catch(function () { res.textContent = "تعذر البحث، جرب مرة ثانية."; });
    };
    var store = el("a", BTN, "🛒 متجر المودات مالك"); store.href = "https://mntzm3867-coder.github.io/minecraft-mods--5/"; store.target = "_blank"; store.rel = "noopener";
    msg = el("div", "margin:10px 0;font-weight:700"); listEl = el("div"); depsEl = el("div");
    buildBtn = el("button", BTN + ";background:#16a34a;border-color:#16a34a;width:100%;margin:8px 0", "3️⃣ ادمج ونزّل"); buildBtn.disabled = true; buildBtn.onclick = merge;
    [q, go, store, res, msg, listEl, depsEl, buildBtn].forEach(function (e) { body.appendChild(e); });
    body.appendChild(el("p", "color:#94a3b8;font-size:12px", "⚖️ أغلب المودات تمنع إعادة نشرها داخل مود ثاني. استعمل الملف لنفسك، أو خذ إذن صاحب المود قبل النشر."));
    root.appendChild(body); document.body.appendChild(root);
  }
  /* تبويب بالشريط العلوي، والقسم يظهر تحت الشريط */
  var tab;
  function hide() { if (root) root.style.display = "none"; if (tab) tab.style.outline = ""; }
  function show() {
    if (!root) build();
    window.scrollTo(0, 0);
    var bar = document.querySelector('[data-testid="tabs-scroll"]');
    root.style.top = Math.max(0, bar.getBoundingClientRect().bottom) + "px";
    root.style.display = "block"; tab.style.outline = "2px solid #8b5cf6";
  }
  function mount() {
    var navs = document.querySelectorAll('[data-testid^="nav-"]');
    if (!navs.length) return;
    if (!tab) {
      tab = el("button", "white-space:nowrap;flex:none;background:transparent;border:1px solid transparent;color:inherit;cursor:pointer", "➕ إضافات كاملة");
      tab.type = "button"; tab.setAttribute("data-mf-tab", "full"); tab.onclick = show;
    }
    var after = document.querySelector('[data-testid="nav-addons"]') || navs[navs.length - 1];
    if (!tab.isConnected) {
      tab.className = (document.querySelector('[data-testid="nav-build"]') || after).className.replace(/\b(active|on)\b/g, "");
      after.parentNode.insertBefore(tab, after.nextSibling);
    }
  }
  document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest('[data-testid^="nav-"]')) hide(); }, true);
  new MutationObserver(mount).observe(document.documentElement, { childList: true, subtree: true });
  mount();
})();
