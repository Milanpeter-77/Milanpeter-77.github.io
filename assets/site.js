/* ==========================================================
   1. Liquid-glass refraction (Chrome / Edge / Arc only).
      Safari and Firefox can't run an SVG filter as a
      backdrop-filter, so there the glass stays frosted —
      which still looks right. This only adds the bent edges.
   2. Light / dark appearance switch.
   3. Depth: titles and glass drift slightly slower than the paper.
   4. Title block that follows the scroll, and the color of the
      paper past the page's top or bottom edge.
   ========================================================== */

(function () {
  "use strict";

  // ---------- 1. Refraction ----------

  var canRefract =
    !!navigator.userAgentData &&                      // Chromium-only API
    !window.matchMedia("(prefers-reduced-transparency: reduce)").matches;

  if (canRefract) {
    var SVG_NS = "http://www.w3.org/2000/svg";
    var defs = document.createElementNS(SVG_NS, "svg");
    defs.setAttribute("width", "0");
    defs.setAttribute("height", "0");
    defs.setAttribute("aria-hidden", "true");
    defs.style.position = "absolute";
    document.body.appendChild(defs);

    var counter = 0;

    // A displacement map for a rounded rectangle: neutral grey in the
    // middle, and near the rim it points inward, so the edge of the glass
    // "pulls in" what's behind it, like the thick edge of a lens.
    function makeMap(w, h, r, bezel) {
      var s = 0.5; // half resolution is plenty
      var cw = Math.max(2, Math.ceil(w * s));
      var ch = Math.max(2, Math.ceil(h * s));
      var c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      var ctx = c.getContext("2d");
      var img = ctx.createImageData(cw, ch);
      var d = img.data;
      r = Math.min(r, w / 2, h / 2);
      var hw = w / 2, hh = h / 2;

      for (var j = 0; j < ch; j++) {
        for (var i = 0; i < cw; i++) {
          var px = (i + 0.5) / s - hw;
          var py = (j + 0.5) / s - hh;
          var qx = Math.abs(px) - (hw - r);
          var qy = Math.abs(py) - (hh - r);
          var ox = Math.max(qx, 0), oy = Math.max(qy, 0);
          var outside = Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
          var inside = -outside; // distance from the rim, inward
          var nx = 0, ny = 0, mag = 0;
          if (inside < bezel) {
            var t = 1 - Math.max(inside, 0) / bezel;
            mag = t * t;
            if (qx > 0 && qy > 0) {
              var len = Math.sqrt(qx * qx + qy * qy) || 1;
              nx = (qx / len) * Math.sign(px);
              ny = (qy / len) * Math.sign(py);
            } else if (qx > qy) {
              nx = Math.sign(px);
            } else {
              ny = Math.sign(py);
            }
          }
          var k = (j * cw + i) * 4;
          d[k]     = 128 - nx * mag * 127; // sample from further inside
          d[k + 1] = 128 - ny * mag * 127;
          d[k + 2] = 128;
          d[k + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return c.toDataURL();
    }

    function applyGlass(el) {
      var rect = el.getBoundingClientRect();
      var w = Math.round(rect.width), h = Math.round(rect.height);
      if (w < 4 || h < 4) return;
      if (el._lgSize === w + "x" + h) return;
      el._lgSize = w + "x" + h;

      var cs = getComputedStyle(el);
      var radius = parseFloat(cs.borderTopLeftRadius) || 0;
      var blur = (parseFloat(cs.getPropertyValue("--glass-blur")) || 5) / 2.5;
      var bezel = Math.min(22, Math.min(w, h) / 3);
      var scale = Math.round(bezel * 1.4);
      var id = el._lgId || (el._lgId = "lg-" + ++counter);

      var old = document.getElementById(id);
      if (old) old.remove();

      var f = document.createElementNS(SVG_NS, "filter");
      f.setAttribute("id", id);
      f.setAttribute("x", "0");
      f.setAttribute("y", "0");
      f.setAttribute("width", w);
      f.setAttribute("height", h);
      f.setAttribute("filterUnits", "userSpaceOnUse");
      f.setAttribute("primitiveUnits", "userSpaceOnUse");
      f.setAttribute("color-interpolation-filters", "sRGB");
      f.innerHTML =
        '<feGaussianBlur in="SourceGraphic" stdDeviation="' + blur + '" result="b"/>' +
        '<feImage href="' + makeMap(w, h, radius, bezel) + '" x="0" y="0" width="' + w + '" height="' + h + '" preserveAspectRatio="none" result="m"/>' +
        '<feDisplacementMap in="b" in2="m" scale="' + scale + '" xChannelSelector="R" yChannelSelector="G" result="d"/>' +
        '<feColorMatrix in="d" type="saturate" values="1.7"/>';
      defs.appendChild(f);

      el.style.backdropFilter = "url(#" + id + ") brightness(1.08)";
    }

    var glass = Array.prototype.slice.call(document.querySelectorAll(".glass"));
    var ro = new ResizeObserver(function (entries) {
      entries.forEach(function (e) { applyGlass(e.target); });
    });
    glass.forEach(function (el) { ro.observe(el); });
  }

  // ---------- 2. Appearance: Automatic → Light → Dark ----------

  var root = document.documentElement;
  var LABELS = { auto: "Appearance: Automatic", light: "Appearance: Light", dark: "Appearance: Dark" };
  var NEXT = { auto: "light", light: "dark", dark: "auto" };
  var systemDark = window.matchMedia("(prefers-color-scheme: dark)");
  var themeMeta = document.querySelector('meta[name="theme-color"]');

  function currentChoice() { return root.getAttribute("data-choice") || "auto"; }

  function applyChoice(choice, save) {
    root.setAttribute("data-choice", choice);
    if (choice === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", choice);
    if (save) {
      try { localStorage.setItem("theme", choice); } catch (e) { /* private mode: fine */ }
    }
    document.querySelectorAll(".theme-toggle").forEach(function (b) {
      b.setAttribute("aria-label", LABELS[choice]);
      b.setAttribute("title", LABELS[choice]);
    });
    if (themeMeta) {
      var dark = choice === "dark" || (choice === "auto" && systemDark.matches);
      themeMeta.setAttribute("content", dark ? "#111821" : "#eef4fb");
    }
  }

  document.querySelectorAll(".theme-toggle").forEach(function (b) {
    b.addEventListener("click", function () { applyChoice(NEXT[currentChoice()], true); });
  });
  if (systemDark.addEventListener) {
    systemDark.addEventListener("change", function () { applyChoice(currentChoice(), false); });
  }
  applyChoice(currentChoice(), false);

  // ---------- 3. Depth: titles and glass drift a little slower than the paper ----------
  // Measured from the middle of each element's section, not of the element itself:
  // a section's cards then move as one piece, and its title can't slide into them.
  // (Measured per element, two elements one under the other always moved towards
  // each other.) Off on one-column screens, where everything is stacked.

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var oneColumn = window.matchMedia("(max-width: 760px)");
  var DEPTHS = [
    // [selector, depth]  — 0 = moves with the page; 0.1 = 10% slower
    [".hero > .eyebrow", 0.10],
    [".hero > h1", 0.09],
    [".hero > .lede", 0.08],
    [".hero > .spec", 0.07],
    ["section > .eyebrow, section > h1, section > h2, section > .lede, section > p.muted, section > .updated", 0.08],
    [".app-card:not(.draft), .drafts, .panel", 0.04]
  ];
  var MAX_SHIFT = 60;
  var layers = [];

  if (!reduceMotion) {
    DEPTHS.forEach(function (pair) {
      document.querySelectorAll(pair[0]).forEach(function (el) {
        if (el.hasAttribute("data-depth")) return; // first match wins
        el.setAttribute("data-depth", pair[1]);
        layers.push({ el: el, depth: pair[1], group: el.closest("section") || el.parentElement, mid: 0 });
      });
    });
  }

  function drifting() { return layers.length > 0 && !oneColumn.matches; }

  function measure() {
    // Sections are never moved themselves, so their boxes are the layout as designed.
    var y = window.scrollY;
    layers.forEach(function (l) {
      var r = l.group.getBoundingClientRect();
      l.mid = r.top + y + r.height / 2;
    });
  }

  function drift() {
    var y = window.scrollY;
    var mid = window.innerHeight / 2;
    layers.forEach(function (l) {
      // 0 when the section is in the middle of the screen; it lags a little above and below.
      var shift = (mid - (l.mid - y)) * l.depth;
      shift = Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, shift));
      l.el.style.transform = "translate3d(0," + shift.toFixed(1) + "px,0)";
    });
  }

  function stopDrift() {
    layers.forEach(function (l) { l.el.style.transform = ""; });
  }
  if (oneColumn.addEventListener) {
    oneColumn.addEventListener("change", function () { if (!drifting()) stopDrift(); remeasure(); });
  }

  // ---------- 4. Title block ----------

  var sections = Array.prototype.slice.call(document.querySelectorAll("[data-sheet]"));
  var sheetName = document.getElementById("tb-sheet");
  var sheetNo = document.getElementById("tb-no");
  var yReadout = document.getElementById("tb-y");
  var navLinks = Array.prototype.slice.call(document.querySelectorAll(".nav a.link[href^='#']"));
  var total = sections.length;

  function pad(n, len) { n = String(n); while (n.length < len) n = "0" + n; return n; }

  function onScroll() {
    var y = window.scrollY;
    var docHeight = document.documentElement.scrollHeight;
    // The paper past the page's edges (see html in style.css) takes the color of the
    // edge that's nearer: the top's glow, or the bottom's darker edge.
    root.classList.toggle("paper-end", y + window.innerHeight / 2 > docHeight / 2);
    if (drifting()) drift();
    if (yReadout) yReadout.textContent = pad(Math.round(y), 5);

    if (!sections.length) return;
    var line = window.innerHeight * 0.4;
    var current = sections[0];
    sections.forEach(function (s) {
      if (s.getBoundingClientRect().top <= line) current = s;
    });
    // At the very bottom, the last sheet wins.
    if (window.innerHeight + y >= docHeight - 4) current = sections[total - 1];

    var i = sections.indexOf(current) + 1;
    if (sheetName) sheetName.textContent = current.getAttribute("data-sheet");
    if (sheetNo) sheetNo.textContent = pad(i, 2) + " / " + pad(total, 2);
    navLinks.forEach(function (a) {
      a.classList.toggle("is-active", a.getAttribute("href") === "#" + current.id);
    });
  }

  var ticking = false;
  window.addEventListener("scroll", function () {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(function () { ticking = false; onScroll(); });
    }
  }, { passive: true });

  function remeasure() { if (drifting()) measure(); onScroll(); }
  window.addEventListener("resize", remeasure);
  window.addEventListener("load", remeasure);       // after images and fonts
  if (window.ResizeObserver) new ResizeObserver(remeasure).observe(document.body);
  remeasure();

  // ---------- 5. Detail panels: an app card opens its panel ----------

  function openDetail(id) {
    var d = document.getElementById(id);
    if (!d || d.open || typeof d.showModal !== "function") return;
    root.classList.add("detail-open");
    d.showModal();
    var scroller = d.querySelector(".detail-scroll");
    if (scroller) scroller.scrollTop = 0;
  }

  document.querySelectorAll("dialog.detail").forEach(function (d) {
    d.addEventListener("close", function () { root.classList.remove("detail-open"); });
    // A click on the dimmed page around the panel closes it.
    d.addEventListener("click", function (e) {
      if (e.target !== d) return;
      var r = d.getBoundingClientRect();
      var inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) d.close();
    });
  });

  document.querySelectorAll("[data-detail]").forEach(function (card) {
    card.addEventListener("click", function (e) {
      // Links and buttons inside the card keep their own click.
      if (e.target.closest("a, button")) return;
      openDetail(card.getAttribute("data-detail"));
    });
  });
  document.querySelectorAll("[data-open]").forEach(function (b) {
    b.addEventListener("click", function () { openDetail(b.getAttribute("data-open")); });
  });

  // A link to an app (…/#quicktranslate, as on its store page) opens its panel.
  function openFromHash() {
    var card = location.hash && document.getElementById(location.hash.slice(1));
    if (card && card.hasAttribute("data-detail")) openDetail(card.getAttribute("data-detail"));
  }
  window.addEventListener("hashchange", openFromHash);
  openFromHash();

  // ---------- 6. Beta expiry: a countdown to the date in data-expires ----------
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July",
                "August", "September", "October", "November", "December"];
  document.querySelectorAll("[data-expires]").forEach(function (el) {
    var p = el.getAttribute("data-expires").split("-").map(Number);
    var now = new Date();
    // Whole calendar days, counted on the reader's own date
    var days = Math.round((Date.UTC(p[0], p[1] - 1, p[2]) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    var on = p[2] + " " + MONTHS[p[1] - 1] + " " + p[0];
    if (days > 1) el.textContent = "The current beta build expires in " + days + " days, on " + on + ".";
    else if (days === 1) el.textContent = "The current beta build expires tomorrow, " + on + ".";
    else if (days === 0) el.textContent = "The current beta build expires today.";
    else el.textContent = "The beta build expired on " + on + ". A new one is on its way.";
  });

  var yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();
})();
