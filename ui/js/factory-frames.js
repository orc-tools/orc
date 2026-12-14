// The Factory tab and the website demo share the floor's clock. Draw returns
// the next deadline in performance seconds, 0 for motion, Infinity for rest.
// A new input always takes precedence over a pending deadline.
export function factoryFrames(draw) {
  let frame = 0;
  let timer = 0;
  function cancel() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = timer = 0;
  }
  function request() {
    if (frame || document.hidden) return;
    clearTimeout(timer);
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (document.hidden) return;
      const now = performance.now() / 1000;
      const next = draw(now);
      if (frame || next === Infinity) return;
      if (next > now) timer = setTimeout(request, next * 1000 - performance.now());
      else request();
    });
  }
  return { request, cancel };
}
