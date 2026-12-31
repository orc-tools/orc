// What Orc puts at the top of every page a model wrote: a vault's, or a
// project's (page_frame.py's framed()). `orcPage` stands for the name the page
// knows it by, orcPage or orcProject, which page_frame.py's bridge() fills in.
(function () {
  // The page's frame cannot open a window or go anywhere, so its links are
  // taken over: one to another site is handed to Orc, which opens it once the
  // user agrees, and one to a place in the page scrolls there (the page has
  // no address of its own for the browser to move within). A #address the page
  // does not hold may be one of Orc's, so Orc hears that too. An SVG link's
  // href is an object, so the address is read from the attribute.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a');
    var h = a && (a.getAttribute('href') || a.getAttribute('xlink:href'));
    if (!h) return;
    e.preventDefault();
    if (h.charAt(0) === '#') {
      var t = document.getElementById(h.slice(1)) || document.getElementsByName(h.slice(1))[0];
      if (t) { t.scrollIntoView(); return; }
    }
    try { top.postMessage({ orcPageLink: new URL(h, document.baseURI).href }, '*'); } catch (x) {}
  }, true);

  // The page's frame has no origin, so the browser gives it no storage and
  // touching localStorage throws. A page written for a browser still saves
  // what it likes there (a ticked box, a section left open), so Orc stands in:
  // what the page saved last time is in the document, and each change goes to
  // Orc at once (a page left a moment later has no window to speak from),
  // which keeps it for the next visit. sessionStorage lasts as long as
  // the page is open.
  var saved = {};
  var tag = document.getElementById('orc-page-state');
  if (tag) {
    try { saved = JSON.parse(tag.textContent) || {}; } catch (x) {}
    tag.remove();
  }
  // What Orc keeps current for the page (orcPage.live), as it stood when the
  // page opened, so the page paints with it.
  var live = null;
  var liveTag = document.getElementById('orc-page-live');
  if (liveTag) {
    try { live = JSON.parse(liveTag.textContent); } catch (x) {}
    liveTag.remove();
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
    try { top.postMessage({ orcPageStore: changes }, '*'); } catch (x) {}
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

  // A page that holds its own box talks to Orc through window.orcPage:
  // ask(text) builds as Orc's box would, straight after a click or key of the
  // user's in the page, or waits to build next while one runs, and resolves
  // with whether Orc took it; unqueue(id) takes one of a vault's waiting
  // messages back and answers as ask does; stop() ends a build; onState(fn) hears whether it is
  // building and the conversation so far, at once and after each change.
  // Only Orc, the window at the top, is heard.
  //
  // Orc's mode, light or dark, is data-orc-mode on <html>: the frame's
  // address sets it before the page paints, and Orc sends each switch.
  // orcPage.mode reads it and onMode(fn) hears it, at once and on a switch.
  //
  // orcPage.live is the data Orc keeps current for this page, or null, and
  // onLive(fn) hears it, at once and after each change. The page only reads it.
  // compose(id) asks Orc to open New conversation filled in for one of its
  // items, straight after a click or key of the user's, and answers as ask does.
  var hearLive = [];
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
  // How much of the page's foot Orc's chat lies over. A page that scrolls gets
  // that much more to scroll, so its last lines come out from under the chat;
  // one that fits is left as it is.
  var covered = 0;
  var makeRoom = function () {
    var at = scrollY;
    root.style.removeProperty('padding-bottom');
    if (covered && root.scrollHeight > innerHeight) root.style.setProperty('padding-bottom', covered + 'px');
    // Measured without the room, a page at its end was moved up.
    if (scrollY !== at) scrollTo({ top: at, behavior: 'instant' });
  };
  addEventListener('load', function () {
    makeRoom();
    // A page often draws its rows once it has heard from Orc.
    if (window.ResizeObserver && document.body) new ResizeObserver(makeRoom).observe(document.body);
  });
  addEventListener('resize', makeRoom);
  document.addEventListener('input', function (e) {
    var box = e.target;
    if (box && (box.tagName === 'TEXTAREA' || box.tagName === 'INPUT')) typedIn = box;
  }, true);
  var waiting = {};
  var asks = 0;
  // Sends `message` with an id of its own and resolves with Orc's answer to it.
  var sayAndHear = function (message) {
    return new Promise(function (resolve) {
      message.orcPageAskId = ++asks;
      waiting[asks] = resolve;
      say(message);
    });
  };
  window.orcPage = {
    // Resolves with {ok: true} once Orc takes the ask, or {ok: false, error}.
    ask: function (text) {
      var box = typedIn;
      var typed = box ? box.value : '';
      return sayAndHear({ orcPageAsk: String(text == null ? '' : text) }).then(function (answer) {
        if (!answer.ok && box && typed && !box.value) {
          box.value = typed;
          box.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return answer;
      });
    },
    compose: function (item) { return sayAndHear({ orcPageCompose: String(item == null ? '' : item) }); },
    unqueue: function (id) { return sayAndHear({ orcPageUnqueue: String(id == null ? '' : id) }); },
    get live() { return live; },
    onLive: function (fn) {
      if (typeof fn !== 'function') return;
      hearLive.push(fn);
      if (live) try { fn(live); } catch (x) {}
    },
    stop: function () { say({ orcPageStop: true }); },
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
    var answer = data.orcPageAnswer;
    if (answer && typeof answer === 'object') {
      var done = waiting[answer.id];
      delete waiting[answer.id];
      if (done) done({ ok: answer.ok === true, error: String(answer.error || '') });
      return;
    }
    if (data.orcPageMode === 'light' || data.orcPageMode === 'dark') {
      if (data.orcPageMode === mode()) return;
      root.setAttribute('data-orc-mode', data.orcPageMode);
      for (var j = 0; j < hearMode.length; j++) try { hearMode[j](data.orcPageMode); } catch (x) {}
      return;
    }
    if ('orcPageLive' in data) {
      // Orc sends it again when the page says it is ready or a stream reopens.
      if (JSON.stringify(data.orcPageLive) === JSON.stringify(live)) return;
      live = data.orcPageLive;
      for (var k = 0; k < hearLive.length; k++) try { hearLive[k](live); } catch (x) {}
      return;
    }
    if (typeof data.orcPageCovered === 'number') {
      if (data.orcPageCovered === covered) return;
      covered = data.orcPageCovered;
      makeRoom();
      return;
    }
    if (!data.orcPageState) return;
    last = data.orcPageState;
    for (var i = 0; i < hear.length; i++) try { hear[i](last); } catch (x) {}
  });
  say({ orcPageReady: true });
})();
