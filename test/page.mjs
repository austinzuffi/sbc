// Just enough of a browser to run the plain pages' scripts (public/) against the in-memory club:
// elements appear when they're asked for, and do nothing but remember what was set on them.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const FIELDS = ['username', 'password', 'phone', 'code', 'body', 'current'];

function element() {
  const parts = {};
  const on = {};
  const el = {
    hidden: true, disabled: false, textContent: '', value: '', className: '', dataset: {}, style: {}, children: [],
    querySelector: (s) => (parts[s] ||= element()),
    querySelectorAll: (s) => [el.querySelector(s)],
    addEventListener: (type, fn) => { on[type] = fn; },
    fire: (type) => on[type] && on[type]({ preventDefault() {}, target: el }),
    append: (...kids) => el.children.push(...kids),
    appendChild: (kid) => el.children.push(kid),
    replaceChildren: (...kids) => { el.children = kids; },
    set innerHTML(html) { el.children = []; },
    get parentElement() { return (parts.parent ||= element()); },
    reset: () => FIELDS.forEach((f) => { if (parts[f]) parts[f].value = ''; }),
    classList: { add() {}, remove() {} },
    setAttribute() {}, focus() {}, remove() {}, scrollIntoView() {},
  };
  // form.phone and the like
  for (const f of FIELDS) Object.defineProperty(el, f, { get: () => (parts[f] ||= element()) });
  return el;
}

// scripts: files under public/. visitor: whose cookie it is. wire(send): a test may hold or lose replies.
export async function page(visitor, address, scripts, wire = (send) => send()) {
  const document = Object.assign(element(), { documentElement: element(), head: element(), createElement: element });
  const went = [];
  const at = new URL(address);
  const location = {
    hostname: at.hostname, search: at.search, hash: at.hash,
    replace: (to) => went.push(to), set href(to) { went.push(to); },
  };
  class FormData {
    constructor(form) { this.form = form; }
    get(name) { return FIELDS.includes(name) && !this.form[name].disabled ? this.form[name].value : null; }
  }
  const asked = [];
  const context = vm.createContext({
    document, location, FormData, URLSearchParams, crypto, console, addEventListener() {}, setTimeout: () => 0,
    Date,   // the test's own clock
    turnstile: { render: () => 1, getResponse: () => 'human', reset() {} },
    fetch: (path, init) => {
      const post = !!init.body;
      if (post) asked.push([path, JSON.parse(init.body)]);
      return wire(() => visitor.go(path, { ...init, headers: { ...init.headers, origin: 'https://softboys.club' } }), post);
    },
  });
  context.window = context;
  for (const file of scripts) vm.runInContext(readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8'), context);
  const settle = () => new Promise((r) => { setTimeout(r, 40); });   // a password check takes a few ms
  await settle();
  return { $: document.querySelector, went, asked, settle, loaded: () => context.onTurnstileLoad && context.onTurnstileLoad() };
}
