// Inlined in a quote page, or added to a quote's own presentation: reports
// which section is being read and for how long, and which links are followed.
// Sections are the [data-slide] elements, or the presentation's own sections.
(function () {
  var node = document.getElementById("pulsar-proposal");
  if (!node) return;
  var cfg = JSON.parse(node.textContent || "{}");

  var FLUSH_MS = 15000;
  var IDLE_MS = 60000;
  var END_HOLD_MS = 1200;
  var queue = [];

  // Mirrored to Google Analytics when the visitor accepted cookies (gtag only
  // exists then). No names there: who is reading stays in our own store.
  function analytics(name, params) {
    try {
      // A quote's own presentation sits in a frame; gtag lives in the page around it.
      var gtag = window.gtag || (window.parent !== window && window.parent.gtag);
      if (typeof gtag === "function") gtag("event", name, Object.assign({ quote: cfg.slug }, params || {}));
    } catch (_) {}
  }

  function send(type, data) {
    queue.push({ type: type, data: data || {} });
    if (queue.length >= 20) flush(false);
  }

  function flush(leaving) {
    if (!queue.length) return;
    var payload = JSON.stringify({ events: queue.splice(0, 40) });
    try {
      if (leaving && navigator.sendBeacon) {
        navigator.sendBeacon(cfg.track, new Blob([payload], { type: "application/json" }));
        return;
      }
    } catch (_) {}
    try {
      fetch(cfg.track, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: payload,
        keepalive: true,
        credentials: "same-origin",
      }).catch(function () {});
    } catch (_) {}
  }

  // ─── Where the reader is ──────────────────────────────────────────

  function findSlides() {
    var selectors = ["[data-slide]", ".slide", "main > section", "body > section", "section"];
    for (var s = 0; s < selectors.length; s++) {
      var found = Array.prototype.slice.call(document.querySelectorAll(selectors[s]));
      if (found.length >= 2) return found;
    }
    return [];
  }

  var slides = findSlides();
  var total = Math.max(slides.length, 1);
  var current = 0;
  var dwell = 0;
  var lastActive = Date.now();
  var onLastSince = 0;
  var ended = false;

  function slideNow() {
    if (!slides.length) return 0;
    var marked = [];
    for (var i = 0; i < slides.length; i++) {
      var c = slides[i].classList;
      if (c.contains("active") || c.contains("is-active") || c.contains("current")) marked.push(i);
    }
    if (marked.length === 1) return marked[0];
    var el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    while (el) {
      var index = slides.indexOf(el);
      if (index !== -1) return index;
      el = el.parentElement;
    }
    return current;
  }

  function atEnd() {
    if (slides.length) return current === total - 1;
    var doc = document.documentElement;
    var scrollable = doc.scrollHeight - window.innerHeight;
    return scrollable < 40 || window.scrollY >= scrollable * 0.95;
  }

  function report() {
    if (dwell < 500) return;
    send("slide", { i: current, n: total, ms: dwell });
    dwell = 0;
  }

  function tick() {
    var now = Date.now();
    var reading = document.visibilityState === "visible" && now - lastActive < IDLE_MS;
    var here = slideNow();
    if (here !== current) {
      report();
      current = here;
      onLastSince = 0;
      analytics("quote_section", { section: here + 1, sections: total });
    }
    if (reading) dwell += 1000;

    if (!ended && reading && atEnd()) {
      onLastSince = onLastSince || now;
      if (now - onLastSince >= END_HOLD_MS) {
        ended = true;
        send("end");
        analytics("quote_end");
        if (cfg.card) showCard();
      }
    } else if (!atEnd()) {
      onLastSince = 0;
    }
  }

  ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach(function (name) {
    window.addEventListener(name, function () { lastActive = Date.now(); }, { passive: true, capture: true });
  });

  setInterval(tick, 1000);
  setInterval(function () { report(); flush(false); }, FLUSH_MS);

  function leave() { report(); flush(true); }
  window.addEventListener("pagehide", leave);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") leave();
  });

  document.addEventListener(
    "click",
    function (event) {
      var target = event.target;
      if (!target || !target.closest) return;
      var download = target.closest("[data-quote-download], #dlbtn");
      if (download) {
        analytics("quote_download");
        if (cfg.pdf && !download.hasAttribute("href")) {
          event.preventDefault();
          event.stopPropagation();
          window.location.href = cfg.pdf;
        }
        return;
      }
      var link = target.closest("a[href]");
      if (!link) return;
      if (link.hasAttribute("data-quote-work")) {
        send("cta", { target: link.getAttribute("href") });
        analytics("quote_work_click", { link_url: link.href });
      } else {
        send("click", { href: link.href, text: (link.textContent || "").trim().slice(0, 80) });
        analytics("quote_click", { link_url: link.href });
      }
      flush(false);
    },
    true,
  );

  // ─── The closing card ─────────────────────────────────────────────

  var COPY = {
    en: { label: "more signals.", title: "There's more where this came from.", cta: "See all work", close: "Close", open: "work" },
    es: { label: "más señales.", title: "Hay más de donde salió esto.", cta: "Ver todos los proyectos", close: "Cerrar", open: "proyectos" },
    fr: { label: "plus de signaux.", title: "Il y en a d'autres comme celui-ci.", cta: "Voir tous les projets", close: "Fermer", open: "projets" },
  };
  var card = cfg.card || {};
  var copy = COPY[card.lang] || COPY.en;

  var CSS =
    ":host{all:initial}" +
    ".wrap{position:fixed;right:20px;bottom:20px;z-index:2147483000;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;color:#f5f5f5;line-height:1.3}" +
    ".card{width:min(340px,calc(100vw - 40px));background:#0a0a0a;border:1px solid rgba(255,255,255,.14);border-radius:20px;padding:20px;box-shadow:0 24px 60px rgba(0,0,0,.45);animation:in .5s cubic-bezier(.2,.7,.2,1) both}" +
    "@keyframes in{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}" +
    "@media (prefers-reduced-motion:reduce){.card{animation:none}}" +
    ".top{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}" +
    ".label{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:rgba(245,245,245,.55)}" +
    "button{all:unset;cursor:pointer;box-sizing:border-box}" +
    ".x{width:28px;height:28px;border-radius:50%;text-align:center;line-height:28px;font-size:16px;color:rgba(245,245,245,.7)}" +
    ".x:hover,.x:focus-visible{background:rgba(255,255,255,.1);color:#fff}" +
    "h2{margin:0 0 14px;font-size:20px;font-weight:600;letter-spacing:-.02em;text-transform:lowercase}" +
    ".grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px}" +
    "a{color:inherit;text-decoration:none}" +
    ".item span{display:block;margin-top:6px;font-size:11px;color:rgba(245,245,245,.7);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-transform:lowercase}" +
    ".thumb{aspect-ratio:4/3;border-radius:10px;background:#1c1c1c center/cover no-repeat;transition:opacity .2s}" +
    ".item:hover .thumb{opacity:.8}" +
    ".cta{display:flex;justify-content:space-between;align-items:center;background:#f5f5f5;color:#0a0a0a;border-radius:999px;padding:12px 18px;font-size:14px;font-weight:500}" +
    ".cta:hover{background:#fff}" +
    ".pill{display:inline-flex;gap:8px;align-items:center;background:#0a0a0a;border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:10px 16px;font-size:13px;color:#f5f5f5}" +
    ".pill:hover{border-color:rgba(255,255,255,.5)}" +
    "a:focus-visible,button:focus-visible{outline:2px solid #fff;outline-offset:2px}" +
    "[hidden]{display:none!important}";

  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text) e.textContent = text;
    return e;
  }

  function workLink(href, className) {
    var a = el("a", className);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    a.addEventListener("click", function () {
      send("cta", { target: href });
      analytics("quote_work_click", { link_url: href });
      flush(false);
    });
    return a;
  }

  var shown = false;
  function showCard() {
    if (shown) return;
    shown = true;

    var host = document.createElement("div");
    var root = host.attachShadow({ mode: "open" });
    var style = document.createElement("style");
    style.textContent = CSS;
    var wrap = el("div", "wrap");

    var box = el("div", "card");
    box.setAttribute("role", "complementary");
    box.setAttribute("aria-label", copy.title);
    var top = el("div", "top");
    top.appendChild(el("span", "label", copy.label));
    var close = el("button", "x", "×");
    close.setAttribute("aria-label", copy.close);
    top.appendChild(close);
    box.appendChild(top);
    box.appendChild(el("h2", "", copy.title));

    if (card.work && card.work.length) {
      var grid = el("div", "grid");
      card.work.forEach(function (project) {
        var item = workLink(project.href, "item");
        var thumb = el("div", "thumb");
        if (project.cover) thumb.style.backgroundImage = 'url("' + String(project.cover).replace(/"/g, "%22") + '")';
        item.appendChild(thumb);
        item.appendChild(el("span", "", project.name));
        grid.appendChild(item);
      });
      box.appendChild(grid);
    }

    var cta = workLink(card.workUrl, "cta");
    cta.appendChild(el("span", "", copy.cta));
    cta.appendChild(el("span", "", "→"));
    box.appendChild(cta);

    var pill = el("button", "pill", card.brand + " · " + copy.open + " ↗");
    pill.hidden = true;

    close.addEventListener("click", function () { box.hidden = true; pill.hidden = false; });
    pill.addEventListener("click", function () { box.hidden = false; pill.hidden = true; });

    wrap.appendChild(box);
    wrap.appendChild(pill);
    root.appendChild(style);
    root.appendChild(wrap);
    document.body.appendChild(host);
  }
})();
