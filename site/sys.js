/* نافذة "السيستم" الزرقاء للتحذيرات */
(function () {
  "use strict";
  var st = document.createElement("style");
  st.textContent = ".mf-sys{background:linear-gradient(160deg,#0a3fd1,#06238a 60%,#0a35b8)!important;color:#fff!important;border:2px solid #6fd0ff!important;border-radius:4px!important;box-shadow:0 0 6px #6fd0ff,0 0 22px #1673ff,inset 0 0 18px #2b8cff!important;outline:1px solid #2b8cff;outline-offset:4px;text-align:center;text-shadow:0 0 6px #bfe8ff;animation:mf-sys .35s ease-out}" +
    ".mf-sys:before{content:'— ▢ ✕';display:block;direction:ltr;text-align:right;font-size:11px;letter-spacing:4px;color:#bfe8ff;margin-bottom:6px}" +
    ".mf-sys [style*='background:#161a23']{background:#04185c99!important}" +
    "@keyframes mf-sys{from{transform:scaleY(.05);opacity:0}to{transform:scaleY(1);opacity:1}}";
  document.head.appendChild(st);
  window.alert = function (msg) {
    var o = document.createElement("div"); o.style.cssText = "position:fixed;inset:0;z-index:100002;background:#000c;display:flex;align-items:center;justify-content:center;padding:20px";
    var b = document.createElement("div"); b.className = "mf-sys"; b.style.cssText = "padding:14px;width:100%;max-width:400px;direction:rtl;font-family:Cairo,sans-serif;white-space:pre-wrap";
    var t = document.createElement("div"); t.textContent = String(msg);
    var x = document.createElement("button"); x.textContent = "تمام"; x.style.cssText = "margin-top:12px;padding:8px 26px;background:#04185c;color:#fff;border:1px solid #6fd0ff;font:inherit;cursor:pointer";
    x.onclick = function () { o.remove(); };
    b.appendChild(t); b.appendChild(x); o.appendChild(b); document.body.appendChild(o);
  };
})();
