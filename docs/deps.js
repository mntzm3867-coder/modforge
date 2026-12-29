/* متطلبات المود: يقرأها من الـ jar المختار ويعرض تنزيلها من Modrinth أو تضمينها (Fabric) */
(function () {
  "use strict";
  var SKIP = /^(minecraft|java|fabricloader|fabric-loader|forge|neoforge|quilt_loader|mixinextras)$/;
  var ALIAS = { fabric: "fabric-api", geckolib3: "geckolib", cloth_config: "cloth-config", "cloth-config2": "cloth-config", architectury: "architectury-api" };
  var dec = new TextDecoder(), enc = new TextEncoder();

  /* ---- zip ---- */
  function readZip(buf) {
    var d = new DataView(buf), e = buf.byteLength - 22;
    while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("الملف مو jar صالح");
    var n = d.getUint16(e + 10, true), p = d.getUint32(e + 16, true), list = [];
    if (n === 0xffff || p === 0xffffffff) throw new Error("jar كبير جداً (ZIP64)");
    for (var i = 0; i < n; i++) {
      var nl = d.getUint16(p + 28, true), len = 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
      list.push({ name: dec.decode(new Uint8Array(buf, p + 46, nl)), method: d.getUint16(p + 10, true), csize: d.getUint32(p + 20, true), off: d.getUint32(p + 42, true), cd: new Uint8Array(buf, p, len) });
      p += len;
    }
    return list;
  }
  function dataStart(buf, x) { var d = new DataView(buf); return x.off + 30 + d.getUint16(x.off + 26, true) + d.getUint16(x.off + 28, true); }
  function text(buf, x) {
    var raw = new Uint8Array(buf, dataStart(buf, x), x.csize);
    if (x.method === 0) return Promise.resolve(dec.decode(raw));
    return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  }
  var CRC = [];
  for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
  function crc32(u) { var c = 0xffffffff; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  /* ينسخ المدخلات كما هي ويضيف/يستبدل ملفات بدون ضغط */
  function writeZip(buf, list, add) {
    var parts = [], cds = [], off = 0, count = 0, sorted = list.slice().sort(function (a, b) { return a.off - b.off; });
    var cdStart = list.reduce(function (m, x) { return Math.max(m, x.off); }, 0);
    var e = buf.byteLength - 22, d = new DataView(buf);
    while (d.getUint32(e, true) !== 0x06054b50) e--;
    cdStart = d.getUint32(e + 16, true);
    sorted.forEach(function (x, i) {
      if (add.has(x.name)) return;
      var end = i + 1 < sorted.length ? sorted[i + 1].off : cdStart, seg = new Uint8Array(buf, x.off, end - x.off);
      var cd = x.cd.slice(); new DataView(cd.buffer).setUint32(42, off, true);
      parts.push(seg); cds.push(cd); off += seg.length; count++;
    });
    add.forEach(function (data, name) {
      var nm = enc.encode(name), crc = crc32(data);
      var lh = new Uint8Array(30 + nm.length), l = new DataView(lh.buffer);
      l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x800, true); l.setUint16(12, 33, true);
      l.setUint32(14, crc, true); l.setUint32(18, data.length, true); l.setUint32(22, data.length, true); l.setUint16(26, nm.length, true); lh.set(nm, 30);
      var ch = new Uint8Array(46 + nm.length), h = new DataView(ch.buffer);
      h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true); h.setUint16(6, 20, true); h.setUint16(8, 0x800, true); h.setUint16(14, 33, true);
      h.setUint32(16, crc, true); h.setUint32(20, data.length, true); h.setUint32(24, data.length, true); h.setUint16(28, nm.length, true); h.setUint32(42, off, true); ch.set(nm, 46);
      parts.push(lh, data); cds.push(ch); off += lh.length + data.length; count++;
    });
    var size = cds.reduce(function (s, x) { return s + x.length; }, 0), end = new Uint8Array(22), v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, count, true); v.setUint16(10, count, true); v.setUint32(12, size, true); v.setUint32(16, off, true);
    return new Blob(parts.concat(cds, [end]), { type: "application/java-archive" });
  }

  /* ---- قراءة المتطلبات ---- */
  function inspect(buf) {
    var list = readZip(buf);
    function find(name) { return list.find(function (x) { return x.name === name; }); }
    var fab = find("fabric.mod.json"), neo = find("META-INF/neoforge.mods.toml"), forge = find("META-INF/mods.toml");
    var x = fab || neo || forge;
    if (!x) return Promise.resolve(null);
    return text(buf, x).then(function (t) {
      var ids = [], mc = "", loader = fab ? "fabric" : neo ? "neoforge" : "forge";
      if (fab) {
        var j = JSON.parse(t); ids = Object.keys(j.depends || {}); mc = String((j.depends || {}).minecraft || "");
      } else {
        t.split(/^\s*\[\[/m).forEach(function (block) {
          if (!/^dependencies\./.test(block)) return;
          var id = (/modId\s*=\s*["']([^"']+)/.exec(block) || [])[1];
          if (id === "minecraft") mc = (/versionRange\s*=\s*["']([^"']+)/.exec(block) || [])[1] || "";
          if (id && (/mandatory\s*=\s*true/.test(block) || /type\s*=\s*["']required/i.test(block))) ids.push(id);
        });
      }
      ids = ids.filter(function (i) { return !SKIP.test(i) && !/^fabric-.+-v\d+$/.test(i); });
      return { loader: loader, mc: (mc.match(/\d+\.\d+(\.\d+)?/) || [""])[0], ids: ids, list: list };
    });
  }

  /* ---- الواجهة ---- */
  function el(tag, css, t) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (t != null) e.textContent = t; return e; }
  var BTN = "border:1px solid #3a4157;border-radius:10px;padding:10px 14px;font:inherit;cursor:pointer;color:#eef;background:#232838";
  function getJson(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); }
  function cdn(u) { return /^https:\/\/cdn\.modrinth\.com\//.test(u || ""); }
  function save(blob, name) {
    var a = document.createElement("a"), u = URL.createObjectURL(blob);
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }

  function show(file, buf, info) {
    var ov = el("div", "position:fixed;inset:0;z-index:100000;background:#000b;display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;font-family:Cairo,sans-serif");
    var box = el("div", "background:#0f1117;color:#eef3fb;border:1px solid #3a4157;border-radius:16px;padding:16px;width:100%;max-width:420px;max-height:88vh;overflow:auto");
    box.className = "mf-sys";
    box.appendChild(el("h3", "margin:0 0 4px", "⚠️ هذا المود يحتاج مودات"));
    box.appendChild(el("div", "color:#94a3b8;font-size:12px;margin-bottom:8px", file.name + " • " + info.loader));
    var row = el("label", "display:block;margin-bottom:10px;font-size:13px", "إصدار ماين كرافت: ");
    var ver = el("input", "background:#161a23;color:#eef;border:1px solid #3a4157;border-radius:8px;padding:6px;width:100px;direction:ltr");
    ver.value = info.mc; row.appendChild(ver); box.appendChild(row);
    var listEl = el("div"), note = el("div", "color:#fbbf24;font-size:12px;margin:8px 0");
    var embedRow = el("label", "display:block;margin:8px 0;font-size:13px"), embed = el("input"); embed.type = "checkbox";
    embedRow.appendChild(embed); embedRow.appendChild(document.createTextNode(" ضمّن المتطلبات داخل jar (Fabric فقط، تجريبي)"));
    embed.disabled = info.loader !== "fabric";
    var ok = el("button", BTN + ";background:#16a34a;border-color:#16a34a;margin-left:8px", "✔ تأكيد التحميل");
    var no = el("button", BTN, "إلغاء");
    no.onclick = function () { ov.remove(); };
    var found = [], run = 0;

    function search() {
      var mine = ++run; found = []; ok.disabled = true; listEl.textContent = ""; note.textContent = "نبحث في Modrinth…";
      Promise.all(info.ids.map(function (id) {
        var slug = encodeURIComponent(ALIAS[id] || id);
        var card = el("div", "display:flex;gap:10px;align-items:center;background:#161a23;border-radius:12px;padding:10px;margin-bottom:8px");
        var icon = el("div", "width:44px;height:44px;border-radius:8px;background:#232838;display:flex;align-items:center;justify-content:center;flex:none", "📦");
        var info2 = el("div"), title = el("b", "display:block", id), st = el("span", "font-size:12px;color:#94a3b8", "…");
        info2.appendChild(title); info2.appendChild(st); card.appendChild(icon); card.appendChild(info2); listEl.appendChild(card);
        return getJson("https://api.modrinth.com/v2/project/" + slug).then(function (p) {
          if (mine !== run) return;
          title.textContent = p.title;
          if (cdn(p.icon_url)) { var im = el("img", "width:44px;height:44px;border-radius:8px;flex:none"); im.src = p.icon_url; im.alt = ""; icon.replaceWith(im); }
          var v = ver.value.trim();
          if (!v) { st.textContent = "مطلوب • اكتب الإصدار"; return; }
          return getJson("https://api.modrinth.com/v2/project/" + slug + "/version?loaders=" + encodeURIComponent(JSON.stringify([info.loader])) + "&game_versions=" + encodeURIComponent(JSON.stringify([v]))).then(function (vs) {
            if (mine !== run) return;
            var pick = vs.find(function (x) { return x.version_type === "release"; }) || vs[0];
            var f = pick && (pick.files.find(function (y) { return y.primary; }) || pick.files[0]);
            if (!f || !cdn(f.url)) { st.textContent = "مطلوب • ماكو نسخة لهذا الإصدار"; return; }
            st.textContent = "مطلوب • " + pick.version_number;
            found.push({ url: f.url, name: f.filename.replace(/[^\w.+-]/g, "_") });
          });
        }).catch(function () { st.textContent = "مطلوب • ما لگيناه، نزله يدوياً"; });
      })).then(function () {
        if (mine !== run) return;
        ok.disabled = !found.length;
        note.textContent = found.length < info.ids.length ? "جاهز " + found.length + " من " + info.ids.length + ". الباقي نزله يدوياً." : "";
      });
    }
    ver.onchange = search;
    ok.onclick = function () {
      ok.disabled = true; note.textContent = "ننزّل…";
      Promise.all(found.map(function (f) {
        return fetch(f.url).then(function (r) { if (!r.ok) throw new Error(); return r.arrayBuffer(); }).then(function (b) { return { name: f.name, data: new Uint8Array(b) }; });
      })).then(function (files) {
        if (!embed.checked) { files.forEach(function (f, i) { setTimeout(function () { save(new Blob([f.data]), f.name); }, i * 700); }); note.textContent = "انزلت. حطها بمجلد mods مع المود."; return; }
        var fab = info.list.find(function (x) { return x.name === "fabric.mod.json"; });
        return text(buf, fab).then(function (t) {
          var j = JSON.parse(t), add = new Map(); j.jars = j.jars || [];
          files.forEach(function (f) {
            var path = "META-INF/jars/" + f.name; add.set(path, f.data);
            if (!j.jars.some(function (x) { return x.file === path; })) j.jars.push({ file: path });
          });
          add.set("fabric.mod.json", enc.encode(JSON.stringify(j, null, 2)));
          save(writeZip(buf, info.list, add), file.name.replace(/\.jar$/i, "") + "-with-deps.jar");
          note.textContent = "انزل jar جديد وبيه المتطلبات. جربه باللعبة قبل لا تنشره.";
        });
      }).catch(function () { note.textContent = "فشل التنزيل، جرب مرة ثانية."; ok.disabled = false; });
    };
    [listEl, embedRow, note, ok, no].forEach(function (x) { box.appendChild(x); });
    ov.appendChild(box); document.body.appendChild(ov); search();
  }

  window.MF_ZIP = { readZip: readZip, writeZip: writeZip, text: text, inspect: inspect };

  /* يراقب اختيار الملفات بدون ما يغير عمل الموقع */
  document.addEventListener("change", function (ev) {
    var t = ev.target;
    if (!t || t.getAttribute("data-mf") || t.type !== "file" || !t.files || !t.files[0]) return;
    var file = t.files[0];
    if (!/\.jar$/i.test(file.name) || file.size > 150 * 1048576) return;
    file.arrayBuffer().then(function (buf) {
      return inspect(buf).then(function (info) { if (info && info.ids.length) show(file, buf, info); });
    }).catch(function (e) { console.warn("deps:", e.message); });
  }, true);
})();
