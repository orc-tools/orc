// What Orc puts at the top of every vault page (backend.py's framed()).
(function () {
  // The page's frame cannot open a window or go anywhere, so its links are
  // taken over: one to another site is handed to Orc, which opens it once the
  // user agrees, and one to a place in the page scrolls there (the page has
  // no address of its own for the browser to move within). An SVG link's
  // href is an object, so the address is read from the attribute.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a');
    var h = a && (a.getAttribute('href') || a.getAttribute('xlink:href'));
    if (!h) return;
    e.preventDefault();
    if (h.charAt(0) === '#') {
      var t = document.getElementById(h.slice(1)) || document.getElementsByName(h.slice(1))[0];
      if (t) t.scrollIntoView();
      return;
    }
    try { top.postMessage({ orcVaultLink: new URL(h, document.baseURI).href }, '*'); } catch (x) {}
  }, true);

  // The page's frame has no origin, so the browser gives it no storage and
  // touching localStorage throws. A page written for a browser still saves
  // what it likes there (a ticked box, a section left open), so Orc stands in:
  // what the page saved last time is in the document, and each change goes to
  // Orc at once (a page left a moment later has no window to speak from),
  // which keeps it for the next visit. sessionStorage lasts as long as
  // the page is open.
  var saved = {};
  var tag = document.getElementById('orc-vault-state');
  if (tag) {
    try { saved = JSON.parse(tag.textContent) || {}; } catch (x) {}
    tag.remove();
  }
  var storage = function (values, onChange) {
    var names = function () { return Object.keys(values); };
    return {
      get length() { return names().length; },
      key: function (i) { var n = names(); return i >= 0 && i < n.length ? n[i] : null; },
      getItem: function (k) { k = String(k); return Object.prototype.hasOwnProperty.call(values, k) ? values[k] : null; },
      setItem: function (k, v) { k = String(k); v = String(v); values[k] = v; onChange(k, v); },
      removeItem: function (k) { k = String(k); if (k in values) { delete values[k]; onChange(k, null); } },
      clear: function () { names().forEach(function (k) { delete values[k]; onChange(k, null); }); },
    };
  };
  var unsent = {};
  var timer = 0;
  var flush = function () {
    clearTimeout(timer);
    timer = 0;
    if (!Object.keys(unsent).length) return;
    var changes = unsent;
    unsent = {};
    try { top.postMessage({ orcVaultStore: changes }, '*'); } catch (x) {}
  };
  var local = storage(Object.assign({}, saved), function (k, v) {
    unsent[k] = v;
    if (!timer) timer = setTimeout(flush, 0);
  });
  var session = storage({}, function () {});
  var stand = function (name, value) {
    try { Object.defineProperty(window, name, { configurable: true, get: function () { return value; } }); } catch (x) {}
  };
  stand('localStorage', local);
  stand('sessionStorage', session);
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(); });

  // A page that holds its own box talks to Orc through window.orcVault:
  // ask(text) builds as Orc's box would, straight after a click or key of the
  // user's in the page, or waits to build next while one runs, and resolves
  // with whether Orc took it; stop() ends a build; onState(fn) hears whether it is
  // building and the conversation so far, at once and after each change.
  // Only Orc, the window at the top, is heard.
  //
  // Orc's mode, light or dark, is data-orc-mode on <html>: the frame's
  // address sets it before the page paints, and Orc sends each switch.
  // orcVault.mode reads it and onMode(fn) hears it, at once and on a switch.
  var hear = [];
  var last = null;
  var hearMode = [];
  var root = document.documentElement;
  var mode = function () {
    var value = root.getAttribute('data-orc-mode');
    return value === 'light' || value === 'dark' ? value : null;
  };
  var say = function (message) { try { top.postMessage(message, '*'); } catch (x) {} };
  // Pages built before ask answered clear their box as soon as they call it,
  // so when Orc turns an ask down the words go back in the box they came from
  // if it is still empty. That box is the one the user last typed in.
  var typedIn = null;
  document.addEventListener('input', function (e) {
    var box = e.target;
    if (box && (box.tagName === 'TEXTAREA' || box.tagName === 'INPUT')) typedIn = box;
  }, true);
  var waiting = {};
  var asks = 0;
  window.orcVault = {
    // Resolves with {ok: true} once Orc takes the ask, or {ok: false, error}.
    ask: function (text) {
      var id = ++asks;
      var box = typedIn;
      var typed = box ? box.value : '';
      return new Promise(function (resolve) {
        waiting[id] = function (answer) {
          if (!answer.ok && box && typed && !box.value) {
            box.value = typed;
            box.dispatchEvent(new Event('input', { bubbles: true }));
          }
          resolve(answer);
        };
        say({ orcVaultAsk: String(text == null ? '' : text), orcVaultAskId: id });
      });
    },
    stop: function () { say({ orcVaultStop: true }); },
    onState: function (fn) {
      if (typeof fn !== 'function') return;
      hear.push(fn);
      if (last) try { fn(last); } catch (x) {}
    },
    get mode() { return mode(); },
    onMode: function (fn) {
      if (typeof fn !== 'function') return;
      hearMode.push(fn);
      if (mode()) try { fn(mode()); } catch (x) {}
    },
  };
  addEventListener('message', function (e) {
    var data = e.data;
    if (e.source !== top || !data || typeof data !== 'object') return;
    var answer = data.orcVaultAnswer;
    if (answer && typeof answer === 'object') {
      var done = waiting[answer.id];
      delete waiting[answer.id];
      if (done) done({ ok: answer.ok === true, error: String(answer.error || '') });
      return;
    }
    if (data.orcVaultMode === 'light' || data.orcVaultMode === 'dark') {
      if (data.orcVaultMode === mode()) return;
      root.setAttribute('data-orc-mode', data.orcVaultMode);
      for (var j = 0; j < hearMode.length; j++) try { hearMode[j](data.orcVaultMode); } catch (x) {}
      return;
    }
    if (!data.orcVaultState) return;
    last = data.orcVaultState;
    for (var i = 0; i < hear.length; i++) try { hear[i](last); } catch (x) {}
  });
  say({ orcVaultReady: true });
})();
