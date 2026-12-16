// 三垣 website: the only script. Everything on the page works without it.
// 1) 四個分頁: on wide screens the phone on the right shows the screen of the step being read.
// 2) 點一宮看看: tapping a palace shows its text, like tapping a palace in the app.
// 3) The Sona Orbit app carousel shows a different three apps on each visit.
(function () {
  var story = document.querySelector("[data-story]");
  if (story && "IntersectionObserver" in window) {
    var steps = story.querySelectorAll(".step");
    var phone = story.querySelector(".stage-phone");
    var img = phone && phone.querySelector("img");
    var cap = story.querySelector(".story-stage figcaption");
    var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var current = steps[0];
    function show(step) {
      if (!img || step === current) return;
      current = step;
      steps.forEach(function (s) { s.classList.toggle("on", s === step); });
      var go = function () {
        img.src = step.getAttribute("data-shot");
        cap.textContent = step.getAttribute("data-cap");
        phone.classList.remove("swap");
      };
      if (still) { go(); return; }
      phone.classList.add("swap");
      setTimeout(go, 180);
    }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) show(e.target); });
    }, { rootMargin: "-45% 0px -45% 0px" });
    steps.forEach(function (s) {
      io.observe(s);
      var pre = new Image(); pre.src = s.getAttribute("data-shot");
    });
  }

  document.querySelectorAll("[data-plate]").forEach(function (box) {
    var cells = box.querySelectorAll(".pc");
    var panels = box.querySelectorAll(".pp");
    cells.forEach(function (c) {
      c.addEventListener("click", function () {
        var name = c.getAttribute("data-p");
        cells.forEach(function (o) { var on = o === c; o.classList.toggle("on", on); o.setAttribute("aria-pressed", on ? "true" : "false"); });
        panels.forEach(function (p) { p.hidden = p.getAttribute("data-for") !== name; });
      });
    });
  });

  document.querySelectorAll("[data-promo] ul").forEach(function (ul) {
    var items = Array.prototype.slice.call(ul.children);
    for (var i = items.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)); var t = items[i]; items[i] = items[j]; items[j] = t;
    }
    items.forEach(function (li) { ul.appendChild(li); });
  });
})();
