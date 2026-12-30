/* حفظ مشروعك بالمتصفح (IndexedDB) حتى ما يضيع عند إعادة التحميل أو انقطاع النت */
(function () {
  "use strict";
  var ready = false, last = "";
  function db() {
    return new Promise(function (ok, no) {
      var r = indexedDB.open("mf_project", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("s"); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
    });
  }
  function op(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (ok, no) {
        var t = d.transaction("s", mode), q = fn(t.objectStore("s"));
        t.oncomplete = function () { d.close(); ok(q.result); };
        t.onerror = t.onabort = function () { d.close(); no(t.error); };
      });
    });
  }
  function sig(o) {
    return JSON.stringify(o, function (k, v) {
      if (v && v.byteLength !== undefined && typeof v === "object") return "bin:" + v.byteLength;
      return v;
    });
  }
  function save(force) {
    var E = window.MF16_ENGINE; if (!ready || !E || !E.stateExport) return;
    try {
      var st = E.stateExport(), s = sig(st);
      if (!force && s === last) return;
      last = s;
      op("readwrite", function (o) { return o.put(st, "project"); }).catch(function (e) {
        /* قيمة ما تنخزن كما هي: نخزن نسخة نصية */
        if (e && e.name === "DataCloneError") return op("readwrite", function (o) { return o.put(JSON.parse(JSON.stringify(st)), "project"); });
        last = ""; console.error("[MF] save", e);
      });
    } catch (e) { last = ""; console.error("[MF] save", e); }
  }
  window.MF_PERSIST = {
    save: save,
    restore: function () {
      return op("readonly", function (o) { return o.get("project"); }).then(function (st) {
        var n = st ? window.MF16_ENGINE.stateImport(st) : 0;
        ready = true; return st ? n || true : 0;
      }, function (e) { console.error("[MF] restore", e); return 0; });
    }
  };
  setInterval(save, 1500);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") save(true); });
  window.addEventListener("pagehide", function () { save(true); });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
})();
