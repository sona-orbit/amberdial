// 琥珀台 Amberdial website: the only script. The pages read fine without it; only the radio needs it.
// 1) The radio on the home page (John 2026-12-17: the site is mainly for listening). Every band of the app with its
//    https streams. Nothing plays until the visitor presses the red key. Like the app: drag the dial window and let go
//    to stop at the nearest station; the tuning knob and the previous / next keys step through the band; the volume
//    knob; the sleep key cycles 15 / 30 / 60 / 90 minutes / off; the menu key goes to the band buttons. A short burst of
//    static (Web Audio, made here, never touches the stream) plays while tuning.
//    Direct streams go into a plain <audio>. HLS (.m3u8): the browser's own HLS when it has it (Safari), otherwise
//    hls.js (vendored, loaded only when an HLS station is played; also tried once when the browser's own HLS fails).
//    A station that fails shows a plain message and is marked; the radio does not move on by itself.
//    The last band, station and volume are kept in localStorage.
// 2) The Sona Orbit app carousel shows a different three apps on each visit.
(function () {
  var box = document.querySelector("[data-radio]");
  if (box) radio(box);

  document.querySelectorAll("[data-promo] ul").forEach(function (ul) {
    var items = Array.prototype.slice.call(ul.children);
    for (var i = items.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)); var t = items[i]; items[i] = items[j]; items[j] = t;
    }
    items.forEach(function (li) { ul.appendChild(li); });
  });

  function radio(box) {
    var ds = box.dataset, LO = +ds.lo, HI = +ds.hi;
    var bands = JSON.parse(box.querySelector("[data-stations]").textContent);
    var q = function (s, root) { return (root || box).querySelector(s); };
    var audio = q("[data-audio]"), st = q("[data-st]"), red = q("[data-play]");
    var msg = document.querySelector("[data-msg]"), why = document.querySelector("[data-why]");
    var chips = document.querySelector("[data-bands]");
    var el = { freq: q("[data-freq]"), name: q("[data-name]"), flag: q("[data-flag]"), band: q("[data-band-name]"),
               needle: q("[data-needle]"), dots: q("[data-dots]"), dial: q("[data-dial]"), sig: q("[data-sig]").children,
               sleep: q("[data-sleep-left]"), tune: q("[data-tune]"), vol: q("[data-vol]") };
    var regions = null;
    try { regions = new Intl.DisplayNames([ds.lang], { type: "region" }); } catch (e) {}
    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var mse = !!(window.MediaSource || window.ManagedMediaSource);
    var KEY = "amberdial.web";
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}

    var b = Math.max(0, bands.findIndex(function (x) { return x.id === (saved.b || ds.band); }));
    var i = saved.b ? Math.max(0, bands[b].st.findIndex(function (s) { return s.n === saved.n; })) : +ds.station;
    var vol = typeof saved.v === "number" ? saved.v : 0.8;
    var hls = null, timer = 0, token = 0, on = false, native = false, sigTimer = 0, sleepEnd = 0, sleepTimer = 0, sleepStep = 0;
    var tuneAngle = 0, failed = {};

    function save() {
      try { localStorage.setItem(KEY, JSON.stringify({ b: bands[b].id, n: bands[b].st[i].n, v: vol })); } catch (e) {}
    }
    function pct(f) { return ((f - LO) / (HI - LO) * 100).toFixed(3) + "%"; }
    function mhz(f) { return (f / 10).toFixed(1); }
    function flag(cc) {
      return /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(0x1F1E6 + cc.charCodeAt(0) - 65, 0x1F1E6 + cc.charCodeAt(1) - 65) : "";
    }

    // ---- what the radio shows
    function drawBand() {
      var band = bands[b];
      el.band.textContent = band.name;
      el.dots.innerHTML = band.st.map(function (s) { return '<i style="left:' + pct(s.f) + '"></i>'; }).join("");
      el.tune.setAttribute("aria-valuemax", band.st.length);
      chips.querySelectorAll("[data-band-id]").forEach(function (c) { c.setAttribute("aria-pressed", c.dataset.bandId === band.id ? "true" : "false"); });
      document.querySelectorAll("[data-list]").forEach(function (sec) { sec.classList.toggle("on", sec.dataset.list === band.id); });
    }
    function show(n) {
      var list = bands[b].st;
      i = (n + list.length) % list.length;
      var s = list[i];
      el.freq.textContent = mhz(s.f);
      el.name.textContent = s.n;
      el.flag.textContent = flag(s.c);
      el.flag.title = regions ? regions.of(s.c) || s.c : s.c;
      el.needle.style.left = pct(s.f);
      el.dial.setAttribute("aria-valuenow", s.f / 10);
      el.dial.setAttribute("aria-valuetext", s.n + ", " + mhz(s.f) + " MHz");
      el.tune.setAttribute("aria-valuenow", i + 1);
      el.tune.setAttribute("aria-valuetext", s.n);
      why.textContent = s.w || "";
      why.hidden = !s.w;
      msg.hidden = true;
      var cur = document.querySelector('[data-list="' + bands[b].id + '"]');
      document.querySelectorAll("[data-pick][aria-current]").forEach(function (x) { x.removeAttribute("aria-current"); });
      var btn = cur && cur.querySelector('[data-pick="' + i + '"]');
      if (btn) btn.setAttribute("aria-current", "true");
      save();
    }
    function signal(level) {
      for (var k = 0; k < el.sig.length; k++) el.sig[k].className = k < level ? "on" : "";
    }
    function status(kind) {
      st.textContent = ds["st" + kind.charAt(0).toUpperCase() + kind.slice(1)];
      on = kind === "tune" || kind === "live";
      red.setAttribute("aria-pressed", on ? "true" : "false");
      red.classList.toggle("down", !on);            // the app: the red key stays down while the radio is off
      box.classList.toggle("is-on", kind === "live");
      clearInterval(sigTimer);
      if (kind === "live") {
        var live = function () { signal(13 + Math.floor(Math.random() * 5)); };
        live(); if (!reduce) sigTimer = setInterval(live, 1400);
      } else if (kind === "tune") {
        var tune = function () { signal(1 + Math.floor(Math.random() * 4)); };
        tune(); if (!reduce) sigTimer = setInterval(tune, 300);
      } else signal(0);
    }

    // ---- static while tuning (its own Web Audio graph, quiet, about one second)
    var ac = null, noiseBuf = null, noiseGain = null;
    function staticBurst(len) {
      try {
        if (!ac) {
          var C = window.AudioContext || window.webkitAudioContext;
          if (!C) return;
          ac = new C();
          noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
          var d = noiseBuf.getChannelData(0);
          for (var k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
        }
        if (ac.state === "suspended") ac.resume();
        if (noiseGain) { try { noiseGain.disconnect(); } catch (e) {} }
        var src = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
        src.buffer = noiseBuf; src.loop = true;
        bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 0.6;
        var t = ac.currentTime, peak = 0.09 * vol;
        g.gain.setValueAtTime(peak, t);
        g.gain.linearRampToValueAtTime(0, t + (len || 0.9));
        src.connect(bp); bp.connect(g); g.connect(ac.destination);
        src.start(t); src.stop(t + (len || 0.9) + 0.05);
        noiseGain = g;
      } catch (e) {}
    }

    // ---- playing
    function halt() {
      token++;
      clearTimeout(timer);
      if (hls) { hls.destroy(); hls = null; }
      audio.pause();
      audio.removeAttribute("src");
      audio.load();                      // stops the download of the live stream
    }
    function stop() { halt(); status("stop"); }
    function fail(kind) {
      halt();
      status("fail");
      msg.textContent = kind === "hls" ? ds.hlsErr : ds.err;
      msg.hidden = false;
      var s = bands[b].st[i];
      failed[s.u] = 1;
      var btn = document.querySelector('[data-list="' + bands[b].id + '"] [data-pick="' + i + '"]');
      if (btn) btn.classList.add("failed");
    }
    function loadHls() {
      if (window.Hls) return Promise.resolve(window.Hls);
      return new Promise(function (ok, no) {
        var sc = document.createElement("script");
        sc.src = ds.hls; sc.integrity = ds.hlsSri; sc.crossOrigin = "anonymous";
        sc.onload = function () { window.Hls ? ok(window.Hls) : no(); };
        sc.onerror = no;
        document.head.appendChild(sc);
      });
    }
    function start(viaHls) {
      halt();
      var me = token, s = bands[b].st[i];
      msg.hidden = true;
      status("tune");
      if (!viaHls) staticBurst();
      audio.volume = vol;
      timer = setTimeout(function () { if (me === token && audio.readyState < 2) fail(s.h ? "hls" : "err"); }, 20000);
      if ("mediaSession" in navigator && window.MediaMetadata) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: s.n, artist: bands[b].name + " · " + mhz(s.f) + " MHz", album: "Amberdial" });
      }
      if (window.gtag) window.gtag("event", "web_player_play", { station: s.n, band: bands[b].id });
      var go = function () {
        var p = audio.play();
        if (p && p.catch) p.catch(function (e) { if (me === token && e && e.name !== "AbortError") fail(s.h ? "hls" : "err"); });
      };
      native = !s.h || (!viaHls && !!audio.canPlayType("application/vnd.apple.mpegurl"));
      if (native) { audio.src = s.u; go(); return; }
      loadHls().then(function (Hls) {
        if (me !== token) return;
        if (!Hls.isSupported()) { fail("hls"); return; }
        hls = new Hls({ enableWorker: true, lowLatencyMode: false });
        hls.on(Hls.Events.ERROR, function (_, d) { if (d && d.fatal && me === token) fail("hls"); });
        hls.loadSource(s.u);
        hls.attachMedia(audio);
        go();
      }, function () { if (me === token) fail("hls"); });
    }
    audio.addEventListener("playing", function () { if (on) { clearTimeout(timer); status("live"); } });
    audio.addEventListener("waiting", function () { if (on) st.textContent = ds.stTune; });
    audio.addEventListener("error", function () {
      if (!on || !audio.getAttribute("src") || hls) return;
      if (bands[b].st[i].h && native && mse) { start(true); return; }
      fail(bands[b].st[i].h ? "hls" : "err");
    });

    function tuneTo(n) { var was = on; show(n); if (was) start(false); else stop(); }
    function step(d) { tuneTo(i + d); }
    function toggle() { on ? stop() : start(false); }
    function setBand(id) {
      var nb = bands.findIndex(function (x) { return x.id === id; });
      if (nb < 0 || nb === b) return;
      b = nb; drawBand(); tuneTo(0);
    }

    // ---- keys
    red.addEventListener("click", toggle);
    q("[data-prev]").addEventListener("click", function () { step(-1); });
    q("[data-next]").addEventListener("click", function () { step(1); });
    q("[data-menu]").addEventListener("click", function () {
      chips.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      var cur = chips.querySelector('[aria-pressed="true"]');
      if (cur) cur.focus({ preventScroll: true });
    });
    var SLEEP = [0, 15, 30, 60, 90];
    q("[data-sleep]").addEventListener("click", function () {
      sleepStep = (sleepStep + 1) % SLEEP.length;
      clearInterval(sleepTimer);
      sleepEnd = SLEEP[sleepStep] ? Date.now() + SLEEP[sleepStep] * 60000 : 0;
      this.setAttribute("aria-pressed", sleepEnd ? "true" : "false");
      var tick = function () {
        if (!sleepEnd) { el.sleep.textContent = ""; return; }
        var left = Math.max(0, Math.round((sleepEnd - Date.now()) / 1000));
        el.sleep.textContent = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
        if (!left) { sleepEnd = 0; sleepStep = 0; clearInterval(sleepTimer); el.sleep.textContent = ""; stop(); }
      };
      tick();
      if (sleepEnd) sleepTimer = setInterval(tick, 1000);
    });
    q("[data-sleep]").setAttribute("aria-pressed", "false");
    chips.addEventListener("click", function (e) {
      var c = e.target.closest("[data-band-id]");
      if (c) setBand(c.dataset.bandId);
    });
    document.querySelectorAll("[data-list]").forEach(function (sec) {
      sec.addEventListener("click", function (e) {
        var p = e.target.closest("[data-pick]");
        if (!p) return;
        if (sec.dataset.list !== bands[b].id) { b = bands.findIndex(function (x) { return x.id === sec.dataset.list; }); drawBand(); }
        show(+p.dataset.pick);
        start(false);
        box.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      });
    });

    // ---- the dial window: drag, let go at the nearest station
    var dragging = false;
    function freqAt(x) {
      var r = el.dial.getBoundingClientRect();
      return Math.round(LO + Math.min(1, Math.max(0, (x - r.left) / r.width)) * (HI - LO));
    }
    function nearest(f) {
      var best = 0, d = 1e9;
      bands[b].st.forEach(function (s, k) { var dd = Math.abs(s.f - f); if (dd < d) { d = dd; best = k; } });
      return best;
    }
    el.dial.addEventListener("pointerdown", function (e) {
      dragging = true; el.dial.setPointerCapture(e.pointerId); box.classList.add("dragging");
      if (on) staticBurst(0.5);
      move(e);
    });
    function move(e) {
      if (!dragging) return;
      var f = freqAt(e.clientX);
      el.needle.style.left = pct(f);
      el.freq.textContent = mhz(f);
    }
    el.dial.addEventListener("pointermove", move);
    var up = function (e) {
      if (!dragging) return;
      dragging = false; box.classList.remove("dragging");
      var n = nearest(freqAt(e.clientX));
      if (n !== i) tuneTo(n); else show(n);
    };
    el.dial.addEventListener("pointerup", up);
    el.dial.addEventListener("pointercancel", function () { dragging = false; box.classList.remove("dragging"); show(i); });
    el.dial.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") { step(-1); e.preventDefault(); }
      else if (e.key === "ArrowRight" || e.key === "ArrowUp") { step(1); e.preventDefault(); }
      else if (e.key === "Home") { tuneTo(0); e.preventDefault(); }
      else if (e.key === "End") { tuneTo(bands[b].st.length - 1); e.preventDefault(); }
    });

    // ---- knobs: drag around (or up / down), scroll, or arrow keys
    function knob(node, onTurn) {
      var last = null;
      function angle(e) {
        var r = node.getBoundingClientRect();
        return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
      }
      node.addEventListener("pointerdown", function (e) { node.setPointerCapture(e.pointerId); last = { a: angle(e), y: e.clientY }; e.preventDefault(); });
      node.addEventListener("pointermove", function (e) {
        if (!last) return;
        var a = angle(e), d = a - last.a;
        if (d > 180) d -= 360; if (d < -180) d += 360;
        var dy = last.y - e.clientY;
        var r = node.getBoundingClientRect();
        var near = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) < r.width * 0.18;
        onTurn(near ? dy * 1.5 : d, true);   // close to the centre the angle jumps, so use the vertical drag there
        last = { a: a, y: e.clientY };
      });
      var end = function () { if (last) { last = null; onTurn(0, false); } };
      node.addEventListener("pointerup", end);
      node.addEventListener("pointercancel", end);
      node.addEventListener("wheel", function (e) { e.preventDefault(); onTurn(e.deltaY < 0 ? 30 : -30, false); }, { passive: false });
      node.addEventListener("keydown", function (e) {
        var d = { ArrowRight: 30, ArrowUp: 30, ArrowLeft: -30, ArrowDown: -30 }[e.key];
        if (d) { e.preventDefault(); onTurn(d, false); }
      });
    }
    var tuneAcc = 0;
    knob(el.tune, function (d) {
      tuneAngle += d;
      el.tune.style.setProperty("--a", tuneAngle + "deg");
      tuneAcc += d;
      while (Math.abs(tuneAcc) >= 30) { step(tuneAcc > 0 ? 1 : -1); tuneAcc -= tuneAcc > 0 ? 30 : -30; }
    });
    function setVol(v) {
      vol = Math.min(1, Math.max(0, v));
      audio.volume = vol;
      el.vol.style.setProperty("--a", (-135 + vol * 270) + "deg");
      el.vol.setAttribute("aria-valuenow", Math.round(vol * 100));
    }
    knob(el.vol, function (d, dragging) { if (d) setVol(vol + d / 270); if (!dragging) save(); });

    // ---- the keyboard anywhere on the page (not while typing or on a control that handles it)
    document.addEventListener("keydown", function (e) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target;
      if (t !== document.body && t !== document.documentElement) return;
      if (e.key === " ") { e.preventDefault(); toggle(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    });
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.setActionHandler("previoustrack", function () { step(-1); });
        navigator.mediaSession.setActionHandler("nexttrack", function () { step(1); });
        navigator.mediaSession.setActionHandler("pause", stop);
        navigator.mediaSession.setActionHandler("stop", stop);
        navigator.mediaSession.setActionHandler("play", function () { if (!on) start(false); });
      } catch (e) {}
    }

    drawBand();
    show(i);
    setVol(vol);
    status("stop");
  }
})();
