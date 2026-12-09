// Inlined in a quote page: reports which section is being read and for how
// long, and which links are followed. Sections are the [data-slide] elements.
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
      if (typeof window.gtag === "function") window.gtag("event", name, Object.assign({ quote: cfg.slug }, params || {}));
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
      var link = target && target.closest ? target.closest("a[href]") : null;
      if (!link) return;
      if (link.hasAttribute("data-quote-download")) return analytics("quote_download");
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

})();
