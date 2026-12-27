// Keep the page responsive while the first halftone frame is being drawn.
(() => {
  const coast = document.querySelector(".coast");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const paper = getComputedStyle(document.body).getPropertyValue("--paper").trim();
  let inView = false;
  let update;

  function refresh() {
    if (!update) return;
    update({
      width: Math.min(coast.clientWidth, 1500),
      height: coast.clientHeight,
      visible: inView && !document.hidden,
      still: reducedMotion.matches,
    });
  }

  function drawLocally() {
    // Browsers without transferable canvases can use the same renderer.
    update = null;
    const script = document.createElement("script");
    script.src = "coast.js";
    script.onload = () => {
      update = createCoast(coast.children[0], coast.children[1], paper);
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
      worker?.terminate();
      // Transferred canvases cannot be drawn on again from this thread.
      for (const layer of Array.from(coast.children)) layer.replaceWith(layer.cloneNode());
      drawLocally();
    }
    try {
      worker = new Worker("coast.js");
      worker.onerror = fallback;
      const surf = coast.children[0].transferControlToOffscreen();
      const sky = coast.children[1].transferControlToOffscreen();
      worker.postMessage({ surf, sky, paper }, [surf, sky]);
      update = (state) => worker.postMessage(state);
      refresh();
    } catch {
      fallback();
    }
  }

  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    refresh();
  }).observe(coast);
  new ResizeObserver(refresh).observe(coast);
  document.addEventListener("visibilitychange", refresh);
  reducedMotion.addEventListener("change", refresh);
  requestAnimationFrame(() => setTimeout(start, 0));
})();
