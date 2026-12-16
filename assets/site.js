// 琥珀台 Amberdial website: the only script. The pages read fine without it; only the player needs it.
// 1) 試聽: plays the editors' picks on the home page. Nothing plays until the visitor presses play.
//    Direct streams go into a plain <audio>. HLS (.m3u8): the browser's own HLS when it has it (Safari),
//    otherwise hls.js (vendored, loaded only when an HLS station is played; also tried once when the browser's own
//    HLS fails on a stream). A station that fails shows a
//    plain message and is marked; the player does not move on by itself.
// 2) The Sona Orbit app carousel shows a different three apps on each visit.
(function () {
  var box = document.querySelector("[data-player]");
  if (box) player(box);

  document.querySelectorAll("[data-promo] ul").forEach(function (ul) {
    var items = Array.prototype.slice.call(ul.children);
    for (var i = items.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)); var t = items[i]; items[i] = items[j]; items[j] = t;
    }
    items.forEach(function (li) { ul.appendChild(li); });
  });

  function player(box) {
    var ds = box.dataset;
    var data = JSON.parse(box.querySelector("[data-picks]").textContent);
    var audio = box.querySelector("[data-audio]");
    var sel = box.querySelector("[data-select]");
    var btn = box.querySelector("[data-play]");
    var label = box.querySelector("[data-play-label]");
    var st = box.querySelector("[data-st]");
    var msg = box.querySelector("[data-msg]");
    var el = { freq: box.querySelector("[data-freq]"), name: box.querySelector("[data-name]"),
               flag: box.querySelector("[data-flag]"), why: box.querySelector("[data-why]") };
    var regions = null;
    try { regions = new Intl.DisplayNames([ds.lang], { type: "region" }); } catch (e) {}
    var i = +sel.value || 0;
    var hls = null, timer = 0, token = 0, on = false, native = false;
    var mse = !!(window.MediaSource || window.ManagedMediaSource);

    function flag(cc) {
      return /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(0x1F1E6 + cc.charCodeAt(0) - 65, 0x1F1E6 + cc.charCodeAt(1) - 65) : "";
    }
    function show(n) {
      i = (n + data.length) % data.length;
      var s = data[i];
      el.freq.textContent = s.f;
      el.name.textContent = s.n;
      el.flag.textContent = flag(s.c);
      el.flag.title = regions ? regions.of(s.c) || s.c : s.c;
      el.why.textContent = s.w;
      sel.value = String(i);
      msg.hidden = true;
    }
    function status(kind) {
      st.textContent = ds["st" + kind.charAt(0).toUpperCase() + kind.slice(1)];
      on = kind === "tune" || kind === "live";
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      label.textContent = on ? ds.tStop : ds.tPlay;
    }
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
      var o = sel.options[i];
      if (o && !o.dataset.failed) { o.dataset.failed = "1"; o.textContent += " ×"; }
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
      var me = token, s = data[i];
      msg.hidden = true;
      status("tune");
      timer = setTimeout(function () { if (me === token && audio.readyState < 2) fail(s.h ? "hls" : "err"); }, 20000);
      if ("mediaSession" in navigator && window.MediaMetadata) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: s.n, artist: "Amberdial" });
      }
      if (window.gtag) window.gtag("event", "web_player_play", { station: s.n });
      var go = function () {
        var p = audio.play();
        if (p && p.catch) p.catch(function (e) { if (me === token && e && e.name !== "AbortError") fail(s.h ? "hls" : "err"); });
      };
      native = !s.h || (!viaHls && !!audio.canPlayType("application/vnd.apple.mpegurl"));
      if (native) {
        audio.src = s.u;
        go();
        return;
      }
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
      // Some browsers (recent Chrome) report native HLS but cannot play every stream (e.g. MPEG-TS segments):
      // try hls.js once before giving up.
      if (data[i].h && native && mse) { start(true); return; }
      fail(data[i].h ? "hls" : "err");
    });
    btn.addEventListener("click", function () { on ? stop() : start(false); });
    function move(d) { var was = on; show(i + d); was ? start(false) : stop(); }
    box.querySelector("[data-prev]").addEventListener("click", function () { move(-1); });
    box.querySelector("[data-next]").addEventListener("click", function () { move(1); });
    sel.addEventListener("change", function () { move(+sel.value - i); });
    show(i);
  }
})();
