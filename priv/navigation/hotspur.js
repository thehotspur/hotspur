// SPDX-License-Identifier: Apache-2.0

// Hotspur navigation: links and forms without full page loads.
//
// Include it once, in the layout's <head>:
//
//   <script src="/__hotspur/hotspur.js" defer></script>
//
// Same-origin links and forms are then fetched in the background and the
// page's <body> is swapped, keeping browser history. A link or form with
// data-hotspur-target="name" (or inside an element that has one) replaces
// only the region marked data-hotspur-region="name". Anything the client
// cannot apply becomes an ordinary page visit, and everything still works
// with JavaScript off. data-hotspur="false" opts an element out.
//
// Requests carry `hotspur-navigate: 1`, and `hotspur-region: name` when a
// region asked. After every swap, `hotspur:load` fires on document.
(() => {
  if (window.Hotspur) return;

  const parser = new DOMParser();
  let current = null;
  let pushed = false;

  // --- progress ---------------------------------------------------------

  const bar = document.createElement('div');
  bar.setAttribute('aria-hidden', 'true');
  bar.style.cssText = 'position:fixed;top:0;left:0;height:3px;width:0;z-index:2147483647;' +
    'background:#ff6a00;transition:width .3s ease,opacity .2s ease;opacity:0;pointer-events:none';
  let barTimer = null;
  const progress = (busy) => {
    clearTimeout(barTimer);
    if (busy) {
      // Fast answers show no bar at all.
      barTimer = setTimeout(() => {
        if (!bar.isConnected) document.documentElement.append(bar);
        bar.style.opacity = '1';
        bar.style.width = '70%';
      }, 250);
    } else if (bar.isConnected) {
      bar.style.width = '100%';
      barTimer = setTimeout(() => { bar.style.opacity = '0'; bar.style.width = '0'; }, 200);
    }
  };

  // --- helpers ----------------------------------------------------------

  const enabled = (element) => !element.closest('[data-hotspur="false"]');
  const sameOrigin = (url) => url.origin === location.origin;
  const targetOf = (element) => {
    const marked = element.closest('[data-hotspur-target]');
    const name = marked && marked.getAttribute('data-hotspur-target');
    return name && name !== '_top' ? name : null;
  };
  const regionNamed = (root, name) => {
    for (const element of root.querySelectorAll('[data-hotspur-region]')) {
      if (element.getAttribute('data-hotspur-region') === name) return element;
    }
    return null;
  };
  // A file such as a PDF or a CSV download is not a page.
  const looksLikePage = (url) => {
    const last = url.pathname.split('/').pop();
    return !last.includes('.') || /\.html?$/i.test(last);
  };

  // Stylesheets and scripts in <head>: when they differ, the new page needs
  // a real load.
  const tracked = (doc) => [...doc.head.querySelectorAll('link[rel="stylesheet"], script[src]')]
    .map((element) => element.getAttribute('href') || element.getAttribute('src'))
    .sort().join('\n');

  // Scripts inserted by parsing do not run; recreate them so they do. A
  // script marked data-hotspur-once ran with the first page and keeps
  // running, so it is left alone.
  const activate = (root) => {
    for (const old of root.querySelectorAll('script')) {
      if (old.hasAttribute('data-hotspur-once')) continue;
      const fresh = document.createElement('script');
      for (const attribute of old.attributes) fresh.setAttribute(attribute.name, attribute.value);
      fresh.textContent = old.textContent;
      old.replaceWith(fresh);
    }
  };

  const focusAfter = (root, failed) => {
    const wanted = root.querySelector('[autofocus]') || (failed && root.querySelector('[aria-invalid="true"]'));
    if (wanted) wanted.focus();
  };

  const announce = (url) => document.dispatchEvent(new CustomEvent('hotspur:load', { detail: { url: url.href } }));

  // --- visits -----------------------------------------------------------

  // `history` is 'push', 'replace' or 'none'. `fallback` runs when the
  // answer cannot be applied here.
  async function visit(url, options = {}) {
    const { method = 'GET', body = null, region = null, history: mode = 'push', fallback } = options;
    const giveUp = fallback || (() => { location.href = url.href; });
    if (current) current.abort();
    const controller = new AbortController();
    current = controller;
    const headers = { 'hotspur-navigate': '1', accept: 'text/html, application/xhtml+xml' };
    if (region) headers['hotspur-region'] = region;
    progress(true);
    let response;
    try {
      response = await fetch(url.href, { method, body, headers, signal: controller.signal, credentials: 'same-origin' });
    } catch (problem) {
      if (problem.name !== 'AbortError') giveUp();
      return;
    } finally {
      if (current === controller) { current = null; progress(false); }
    }
    const landed = new URL(response.url);
    const type = response.headers.get('content-type') || '';
    // A form may answer with region operations instead of a page.
    if (type.startsWith('application/vnd.hotspur.regions+json')) {
      try { applyRegions(JSON.parse(await response.text())); } catch (_) { location.href = landed.href; }
      return;
    }
    if (!sameOrigin(landed) || !type.startsWith('text/html')) {
      location.href = landed.href;
      return;
    }
    const doc = parser.parseFromString(await response.text(), 'text/html');
    const failed = !response.ok;
    // A server error shows its whole page, so its details are not lost.
    if (region && response.status < 500) {
      const here = regionNamed(document, region);
      const there = regionNamed(doc, region);
      if (!here || !there) { location.href = landed.href; return; }
      const fresh = document.importNode(there, true);
      here.replaceWith(fresh);
      activate(fresh);
      if (mode !== 'none' && options.advance) history.pushState({ hotspur: true }, '', landed.href);
      focusAfter(fresh, failed);
      announce(landed);
      return;
    }
    if (tracked(doc) !== tracked(document)) { location.href = landed.href; return; }
    document.title = doc.title;
    const fresh = document.importNode(doc.body, true);
    // The reload script and anything else marked once stays as it is.
    for (const kept of document.body.querySelectorAll('script[data-hotspur-once]')) fresh.append(kept);
    document.body.replaceWith(fresh);
    activate(fresh);
    // A link, a GET form and a redirect after a write each lead to a new
    // address; a form answered in place (such as 422) keeps the old one.
    const moved = method === 'GET' || response.redirected;
    if (moved && mode === 'push' && landed.href !== location.href) {
      history.pushState({ hotspur: true }, '', landed.href);
      pushed = true;
    } else if (moved && mode !== 'none') {
      history.replaceState({ hotspur: true }, '', landed.href);
    }
    if (landed.hash) {
      const anchor = document.getElementById(decodeURIComponent(landed.hash.slice(1)));
      if (anchor) anchor.scrollIntoView(); else window.scrollTo(0, 0);
    } else if (mode !== 'none') {
      window.scrollTo(0, 0);
    }
    focusAfter(fresh, failed);
    announce(landed);
  }

  // --- links ------------------------------------------------------------

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || !enabled(link) || link.hasAttribute('download')) return;
    if (link.target && link.target !== '_self') return;
    const url = new URL(link.href, location.href);
    if (!sameOrigin(url) || !looksLikePage(url) || !/^https?:$/.test(url.protocol)) return;
    // An anchor on this page scrolls as usual.
    if (url.hash && url.pathname === location.pathname && url.search === location.search) return;
    event.preventDefault();
    const region = targetOf(link);
    const remembered = link.closest('[data-hotspur-history]');
    visit(url, { region, advance: !!remembered && remembered.getAttribute('data-hotspur-history') === 'advance' });
  });

  // --- forms ------------------------------------------------------------

  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (event.defaultPrevented || !enabled(form)) return;
    const submitter = event.submitter;
    if (submitter && !enabled(submitter)) return;
    const method = ((submitter && submitter.getAttribute('formmethod')) || form.getAttribute('method') || 'get').toLowerCase();
    if (method === 'dialog') return;
    const action = new URL((submitter && submitter.getAttribute('formaction')) || form.getAttribute('action') || location.href, location.href);
    if (!sameOrigin(action)) return;
    event.preventDefault();
    const data = new FormData(form, submitter || undefined);
    const region = targetOf(submitter || form);
    // If the request fails before an answer, submit the ordinary way.
    const fallback = () => {
      form.setAttribute('data-hotspur', 'false');
      form.requestSubmit(submitter || undefined);
    };
    if (submitter) submitter.disabled = true;
    const done = () => { if (submitter && submitter.isConnected) submitter.disabled = false; };
    let request;
    if (method === 'get') {
      action.search = new URLSearchParams(data).toString();
      request = visit(action, { region, fallback, advance: true });
    } else {
      const multipart = (form.getAttribute('enctype') || '').toLowerCase() === 'multipart/form-data';
      request = visit(action, { method: 'POST', body: multipart ? data : new URLSearchParams(data), region, fallback });
    }
    request.finally(done);
  });

  // --- history ----------------------------------------------------------

  history.replaceState({ hotspur: true, ...(history.state || {}) }, '', location.href);
  window.addEventListener('popstate', (event) => {
    if (!pushed && !(event.state && event.state.hotspur)) return;
    visit(new URL(location.href), { history: 'none' });
  });

  // --- behaviours --------------------------------------------------------
  //
  // Small client-side actions declared in HTML, for work that needs no
  // server: showing a panel, copying a value, counting characters.
  //
  //   <div data-behaviour="toggle">
  //     <button data-action="toggle#flip">Details</button>
  //     <div data-toggle-target="panel" hidden>…</div>
  //   </div>
  //
  // `data-action` lists `event->behaviour#method` (the event may be left
  // out: a click, a form's submit, a field's input). Behaviours connect
  // and disconnect as elements come and go, including after a swap.
  // Define one with Hotspur.behaviour(name, class { connect() {} … }).

  const definitions = new Map();
  const instances = new WeakMap();

  class Behaviour {
    constructor(element, name) { this.element = element; this.name = name; }
    targets(target) {
      return [...this.element.querySelectorAll(`[data-${this.name}-target~="${target}"]`)]
        .filter((found) => found.closest(`[data-behaviour~="${this.name}"]`) === this.element);
    }
    target(target) { return this.targets(target)[0] || null; }
    value(key, fallback = '') {
      const found = this.element.getAttribute(`data-${this.name}-${key}`);
      return found === null ? fallback : found;
    }
    dispatch(type, detail = {}) {
      this.element.dispatchEvent(new CustomEvent(`${this.name}:${type}`, { bubbles: true, detail }));
    }
  }

  const names = (element) => (element.getAttribute('data-behaviour') || '').split(/\s+/).filter(Boolean);

  const connect = (element) => {
    let own = instances.get(element);
    if (!own) { own = new Map(); instances.set(element, own); }
    for (const name of names(element)) {
      const Definition = definitions.get(name);
      if (!Definition || own.has(name)) continue;
      const instance = new Definition(element, name);
      own.set(name, instance);
      if (instance.connect) instance.connect();
    }
  };
  const disconnect = (element) => {
    const own = instances.get(element);
    if (!own) return;
    for (const instance of own.values()) if (instance.disconnect) instance.disconnect();
    instances.delete(element);
  };
  const within = (root, visit) => {
    if (root.nodeType !== 1) return;
    if (root.hasAttribute('data-behaviour')) visit(root);
    for (const element of root.querySelectorAll('[data-behaviour]')) visit(element);
  };

  new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.removedNodes) within(node, disconnect);
      for (const node of change.addedNodes) within(node, connect);
      if (change.type === 'attributes') { disconnect(change.target); connect(change.target); }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-behaviour'] });

  const defaultEvent = (element) => {
    const tag = element.tagName;
    if (tag === 'FORM') return 'submit';
    if (tag === 'SELECT') return 'change';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return element.type === 'submit' ? 'click' : 'input';
    if (tag === 'DETAILS') return 'toggle';
    return 'click';
  };

  // Delegated in the capture phase, so a behaviour that cancels a click or
  // a submit runs before navigation does.
  const dispatchAction = (event) => {
    let element = event.target instanceof Element ? event.target : null;
    while (element) {
      const actions = element.getAttribute && element.getAttribute('data-action');
      if (actions) {
        for (const descriptor of actions.split(/\s+/).filter(Boolean)) {
          const match = /^(?:([\w:-]+)->)?([\w-]+)#([\w]+)$/.exec(descriptor);
          if (!match) continue;
          const [, type, name, method] = match;
          if ((type || defaultEvent(element)) !== event.type) continue;
          const host = element.closest(`[data-behaviour~="${name}"]`);
          const instance = host && instances.get(host) && instances.get(host).get(name);
          if (instance && typeof instance[method] === 'function') instance[method](event, element);
        }
      }
      element = element.parentElement;
    }
  };
  for (const type of ['click', 'input', 'change', 'submit', 'keydown', 'focusin', 'focusout', 'toggle']) {
    document.addEventListener(type, dispatchAction, true);
  }

  const behaviour = (name, Definition) => {
    const Extended = Definition.prototype instanceof Behaviour ? Definition : class extends Behaviour {};
    if (Extended !== Definition) {
      for (const key of Object.getOwnPropertyNames(Definition.prototype)) {
        if (key !== 'constructor') Object.defineProperty(Extended.prototype, key, Object.getOwnPropertyDescriptor(Definition.prototype, key));
      }
    }
    definitions.set(name, Extended);
    for (const element of document.querySelectorAll(`[data-behaviour~="${name}"]`)) connect(element);
  };

  // Show and hide `panel` targets; the button says whether they are open.
  behaviour('toggle', class {
    flip(event, trigger) {
      const panels = this.targets('panel');
      const open = panels.some((panel) => panel.hidden);
      for (const panel of panels) panel.hidden = !open;
      if (trigger) trigger.setAttribute('aria-expanded', String(open));
    }
  });
  // Copy the `source` target's value or text; the trigger says so briefly.
  behaviour('copy', class {
    async copy(event, trigger) {
      const source = this.target('source') || this.element;
      const text = 'value' in source && source.value !== undefined ? source.value : source.textContent;
      try {
        await navigator.clipboard.writeText(text.trim());
        if (trigger) {
          const label = trigger.textContent;
          trigger.textContent = this.value('done', 'Copied');
          setTimeout(() => { trigger.textContent = label; }, 1500);
        }
      } catch (_) { /* the browser refused; nothing changes */ }
    }
  });
  // Characters typed in the `input` target, against its maxlength, in
  // the `output` target.
  behaviour('count', class {
    connect() { this.update(); }
    update() {
      const input = this.target('input');
      const output = this.target('output');
      if (!input || !output) return;
      const limit = input.getAttribute('maxlength');
      output.textContent = limit ? `${input.value.length} / ${limit}` : String(input.value.length);
    }
  });
  // Ask before a click or submit goes ahead.
  behaviour('confirm', class {
    ask(event) {
      if (!window.confirm(this.value('message', 'Are you sure?'))) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }
  });
  // Submit the form shortly after its fields change, as a filter does.
  behaviour('autosubmit', class {
    submit() {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        const form = this.element.tagName === 'FORM' ? this.element : this.element.closest('form');
        if (form) form.requestSubmit();
      }, Number(this.value('delay', '300')));
    }
    disconnect() { clearTimeout(this.timer); }
  });
  // Remove the element, such as a notice someone has read.
  behaviour('dismiss', class {
    close() { this.element.remove(); }
  });

  within(document.documentElement, connect);

  // --- region operations ----------------------------------------------
  //
  // Operations change regions marked data-hotspur-region="name": replace,
  // update (the content), append, prepend and remove. They arrive as a
  // form's answer or on a stream an element names with
  // data-hotspur-stream="/path".

  const fragment = (html) => {
    const template = document.createElement('template');
    template.innerHTML = html;
    return template.content;
  };
  // An element whose id is already in the region is replaced, not repeated.
  const withoutDuplicates = (region, content) => {
    for (const element of content.children) {
      if (!element.id) continue;
      const existing = document.getElementById(element.id);
      if (existing && region.contains(existing)) existing.remove();
    }
    return content;
  };
  const applyRegions = (ops) => {
    if (!Array.isArray(ops)) return;
    for (const op of ops) {
      if (!op || typeof op.region !== 'string') continue;
      const targets = [...document.querySelectorAll('[data-hotspur-region]')]
        .filter((element) => element.getAttribute('data-hotspur-region') === op.region);
      for (const region of targets) {
        const html = typeof op.html === 'string' ? op.html : '';
        switch (op.action) {
          case 'replace': {
            const content = fragment(html);
            const inserted = [...content.children];
            region.replaceWith(content);
            for (const element of inserted) activate(element);
            break;
          }
          case 'update':
            region.replaceChildren(fragment(html));
            activate(region);
            break;
          case 'append':
            region.append(withoutDuplicates(region, fragment(html)));
            activate(region);
            break;
          case 'prepend':
            region.prepend(withoutDuplicates(region, fragment(html)));
            activate(region);
            break;
          case 'remove':
            region.remove();
            break;
          default:
            break;
        }
      }
    }
    document.dispatchEvent(new CustomEvent('hotspur:regions', { detail: { ops } }));
  };

  // One EventSource per stream address, closed when no element names it.
  const streams = new Map();
  const streamConnect = (element) => {
    const path = element.getAttribute('data-hotspur-stream');
    if (!path) return;
    const url = new URL(path, location.href).href;
    const entry = streams.get(url);
    if (entry) { entry.users.add(element); return; }
    const source = new EventSource(url);
    source.addEventListener('hotspur:regions', (event) => {
      try { applyRegions(JSON.parse(event.data)); } catch (_) { /* a malformed message changes nothing */ }
    });
    source.addEventListener('megaphone:ready', () => element.setAttribute('data-stream-state', 'connected'));
    source.onerror = () => element.setAttribute('data-stream-state', 'reconnecting');
    streams.set(url, { source, users: new Set([element]) });
  };
  const streamDisconnect = (element) => {
    for (const [url, entry] of streams) {
      if (!entry.users.delete(element)) continue;
      if (entry.users.size === 0) { entry.source.close(); streams.delete(url); }
    }
  };
  const streamWithin = (node, visit) => {
    if (node.nodeType !== 1) return;
    if (node.hasAttribute('data-hotspur-stream')) visit(node);
    for (const element of node.querySelectorAll('[data-hotspur-stream]')) visit(element);
  };
  new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.removedNodes) streamWithin(node, streamDisconnect);
      for (const node of change.addedNodes) streamWithin(node, streamConnect);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  streamWithin(document.documentElement, streamConnect);

  // --- live views -------------------------------------------------------
  //
  // An element with data-hotspur-live="/path/live" holds a live view: its
  // HTML comes from a server process over a WebSocket. Events go back as
  // JSON. When the socket is not open, links and forms act as usual.

  const sockets = new WeakMap();
  // Forms just sent: their fields take the server's values on the next
  // render, where any other focused field keeps what is being typed.
  const sent = new WeakSet();

  const livePatch = (root, html) => {
    const active = document.activeElement;
    // Someone typing keeps what they typed, unless they just sent it.
    const textual = active && root.contains(active) && active.id && 'value' in active &&
      !['checkbox', 'radio', 'submit', 'button', 'file'].includes(active.type);
    const typing = textual && !(active.form && sent.has(active.form))
      ? { id: active.id, value: active.value, start: active.selectionStart, end: active.selectionEnd }
      : null;
    const focusedId = active && root.contains(active) ? active.id : '';
    root.innerHTML = html;
    if (typing) {
      const again = document.getElementById(typing.id);
      if (again) {
        again.value = typing.value;
        again.focus();
        try { again.setSelectionRange(typing.start, typing.end); } catch (_) { /* not a text field */ }
      }
    } else if (focusedId) {
      const again = document.getElementById(focusedId);
      if (again) again.focus();
    }
    document.dispatchEvent(new CustomEvent('hotspur:live', { detail: { root } }));
  };

  const liveConnect = (root) => {
    if (sockets.has(root)) return;
    const link = { closed: false, delay: 500, socket: null };
    sockets.set(root, link);
    const open = () => {
      if (link.closed || !root.isConnected) return;
      const url = new URL(root.getAttribute('data-hotspur-live'), location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(url.href);
      link.socket = socket;
      root.setAttribute('data-live-state', 'connecting');
      socket.onopen = () => { link.delay = 500; root.setAttribute('data-live-state', 'connected'); };
      socket.onmessage = (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch (_) { return; }
        if (typeof message.html === 'string') livePatch(root, message.html);
        else if (typeof message.reload === 'string') { link.closed = true; location.reload(); }
        else if (message.error) console.warn('Hotspur live view:', message.error);
      };
      socket.onclose = () => {
        root.setAttribute('data-live-state', 'disconnected');
        if (link.closed) return;
        // Back off up to 8 seconds; a new socket mounts fresh state.
        setTimeout(open, link.delay);
        link.delay = Math.min(link.delay * 2, 8000);
      };
    };
    open();
  };

  const liveDisconnect = (root) => {
    const link = sockets.get(root);
    if (!link) return;
    link.closed = true;
    if (link.socket) link.socket.close();
    sockets.delete(root);
  };

  const liveWithin = (node, visit) => {
    if (node.nodeType !== 1) return;
    if (node.hasAttribute('data-hotspur-live')) visit(node);
    for (const element of node.querySelectorAll('[data-hotspur-live]')) visit(element);
  };
  new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.removedNodes) liveWithin(node, liveDisconnect);
      for (const node of change.addedNodes) liveWithin(node, liveConnect);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  const liveSend = (root, name, values) => {
    const link = sockets.get(root);
    if (!link || !link.socket || link.socket.readyState !== WebSocket.OPEN) return false;
    link.socket.send(JSON.stringify({ event: name, values }));
    return true;
  };
  const attributeValues = (element) => {
    const values = {};
    for (const attribute of element.attributes) {
      if (attribute.name.startsWith('data-live-value-')) values[attribute.name.slice(16)] = attribute.value;
    }
    return values;
  };
  const formValues = (form, submitter) => {
    const values = {};
    for (const [key, value] of new FormData(form, submitter || undefined)) {
      if (typeof value === 'string') values[key] = value;
    }
    return values;
  };

  // Captured, so a live event wins over navigation and behaviours.
  document.addEventListener('click', (event) => {
    const trigger = event.target instanceof Element && event.target.closest('[data-live-click]');
    const root = trigger && trigger.closest('[data-hotspur-live]');
    if (!root) return;
    if (liveSend(root, trigger.getAttribute('data-live-click'), attributeValues(trigger))) event.preventDefault();
  }, true);
  document.addEventListener('submit', (event) => {
    const form = event.target;
    const root = form.matches('form[data-live-submit]') && form.closest('[data-hotspur-live]');
    if (!root) return;
    if (liveSend(root, form.getAttribute('data-live-submit'), formValues(form, event.submitter))) {
      sent.add(form);
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  const changing = new WeakMap();
  for (const type of ['input', 'change']) {
    document.addEventListener(type, (event) => {
      const form = event.target instanceof Element && event.target.closest('form[data-live-change]');
      const root = form && form.closest('[data-hotspur-live]');
      if (!root) return;
      clearTimeout(changing.get(form));
      changing.set(form, setTimeout(() => liveSend(root, form.getAttribute('data-live-change'), formValues(form)), 150));
    }, true);
  }

  liveWithin(document.documentElement, liveConnect);

  window.Hotspur = { visit: (href, options = {}) => visit(new URL(href, location.href), options), behaviour, regions: applyRegions };
  announce(new URL(location.href));
})();
