// Keep the page responsive while the first halftone frame is being drawn.
(() => {
  const coast = document.querySelector(".coast");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  // A deferred script can run before the stylesheet has supplied its colors.
  const paper = document.querySelector('meta[name="theme-color"]')?.content || "#fffdf9";
  const renderer = "coast.js?v=4";
  let inView = false;
  let update;

  // On iPhone the status bar can sit outside the page, even with
  // viewport-fit=cover. Only scrolled content can show through that strip.
  function positionSky() {
    const ua = navigator.userAgent;
    const safari = ua.match(/iPhone.*Version\/(\d+).*Safari\//);
    const chrome = /iPhone.*CriOS\//.test(ua);
    if (
      !(chrome || (safari && Number(safari[1]) >= 26)) ||
      !matchMedia("(display-mode: browser) and (orientation: portrait)").matches ||
      location.hash ||
      window.scrollY !== 0 ||
      coast.offsetTop !== 0 ||
      document.body.offsetHeight < window.innerHeight
    ) {
      return;
    }

    // Give the status bar enough sky without moving the original horizon.
    const inset = 64;
    document.body.style.setProperty("--top-inset", inset + "px");
    const align = () => {
      if (window.scrollY === 0) window.scrollTo(0, inset);
    };
    // Allow the browser to restore the reading position first on reload or Back.
    if (performance.getEntriesByType("navigation")[0]?.type === "navigate") {
      align();
    } else {
      window.addEventListener("pageshow", () => requestAnimationFrame(align), { once: true });
    }
  }

  function showScene(ready) {
    coast.classList.toggle("ready", ready);
  }

  function refresh() {
    if (!update) return;
    update({
      width: Math.min(coast.clientWidth, 1500),
      height: coast.clientHeight,
      extraSky: Math.max(0, coast.firstElementChild.clientHeight - coast.clientHeight),
      visible: inView && !document.hidden,
      still: reducedMotion.matches,
    });
  }

  function drawLocally() {
    // Browsers without transferable canvases can use the same renderer.
    update = null;
    const script = document.createElement("script");
    script.src = renderer;
    script.onload = () => {
      update = createCoast(coast.children[0], coast.children[1], paper, showScene);
      refresh();
    };
    document.head.append(script);
  }

  function start() {
    if (
      !window.Worker ||
      !HTMLCanvasElement.prototype.transferControlToOffscreen ||
      location.protocol === "file:"
    ) {
      drawLocally();
      return;
    }
    let worker;
    function fallback() {
      showScene(false);
      worker?.terminate();
      // Transferred canvases cannot be drawn on again from this thread.
      for (const layer of Array.from(coast.children)) layer.replaceWith(layer.cloneNode());
      drawLocally();
    }
    try {
      worker = new Worker(renderer);
      worker.onerror = fallback;
      worker.onmessage = ({ data }) => showScene(data.ready);
      const surf = coast.children[0].transferControlToOffscreen();
      const sky = coast.children[1].transferControlToOffscreen();
      worker.postMessage({ surf, sky, paper }, [surf, sky]);
      update = (state) => worker.postMessage(state);
      refresh();
    } catch {
      fallback();
    }
  }

  const stylesheet = document.querySelector('link[rel="stylesheet"]');
  if (stylesheet.sheet) positionSky();
  else stylesheet.addEventListener("load", positionSky, { once: true });
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    refresh();
  }).observe(coast);
  const size = new ResizeObserver(refresh);
  size.observe(coast);
  size.observe(document.body, { box: "border-box" });
  document.addEventListener("visibilitychange", refresh);
  reducedMotion.addEventListener("change", refresh);
  requestAnimationFrame(() => setTimeout(start, 0));
})();
