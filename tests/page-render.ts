// A page of web/ run in Node, without a browser: its own code, with a small stand-in for preact (components, state,
// effects; no DOM). A test presses what it drew (props.onClick …) and reads what the page sent. openPage below.
import { registerHooks } from 'node:module';

// The pages import /vendor/*.mjs, as the panel's server serves them: preact and its hooks are this file, htm the package.
const here = import.meta.url;
const htm = import.meta.resolve('htm');
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '/vendor/htm.mjs') return { url: htm, shortCircuit: true };
    if (specifier.startsWith('/vendor/')) return { url: here, shortCircuit: true };
    return next(specifier, context);
  },
});

type Slot = { value?: any; deps?: unknown[]; run?: () => unknown; stop?: unknown };
/** An element as drawn: its tag, its props and what is in it (elements and text). */
export type Drawn = { type: string; props: any; children: (Drawn | string)[] };

/** Each drawn component's slots, by its place in the page. */
const mounted = new Map<string, Slot[]>();
let slots: Slot[] = [];
let at = 0;
const slot = (): Slot => (slots[at++] ??= {});
const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

export const h = (type: any, props: any, ...children: any[]) => ({ type, props: { ...props, ...(children.length ? { children: children.length > 1 ? children : children[0] } : {}) } });
export const render = () => {};
export const createContext = (value: any) => ({ value });
export const useContext = (c: any) => c.value;
export function useState(first: any) {
  const s = slot();
  if (!('value' in s)) s.value = typeof first === 'function' ? first() : first;
  return [s.value, (x: any) => void (s.value = typeof x === 'function' ? x(s.value) : x)];
}
export const useRef = (current: any) => useState(() => ({ current }))[0];
export const useCallback = (fn: any) => fn;
export function useEffect(run: () => unknown, deps?: unknown[]) {
  const s = slot();
  if (same(s.deps, deps)) return;
  s.deps = deps;
  s.run = run;
}

function draw(v: any, place: string, seen: Set<string>): (Drawn | string)[] {
  if (v === null || v === undefined || typeof v === 'boolean') return [];
  if (Array.isArray(v)) return v.flatMap((x, i) => draw(x, `${place}/${x?.props?.key ?? i}`, seen));
  if (typeof v !== 'object') return [String(v)];
  if (typeof v.type === 'function') {
    const id = `${place}:${v.type.name}`;
    seen.add(id);
    if (!mounted.has(id)) mounted.set(id, []);
    slots = mounted.get(id)!;
    at = 0;
    return draw(v.type(v.props), id, seen);
  }
  return [{ type: v.type, props: v.props, children: draw(v.props.children, `${place}<${v.type}`, seen) }];
}

const unmount = (id: string) => {
  for (const s of mounted.get(id) ?? []) if (typeof s.stop === 'function') s.stop();
  mounted.delete(id);
};

/** What an element says. */
export const textOf = (x: Drawn | string): string => (typeof x === 'string' ? x : x.children.map(textOf).join(''));
/** An element and every element in it. */
export const within = (x: Drawn | string): Drawn[] => (typeof x === 'string' ? [] : [x, ...x.children.flatMap(within)]);

/** Opens a page's component: `all` what it draws now, `find` waits for an element (its data may still be coming). */
export function openPage(component: any) {
  const all = (): Drawn[] => {
    const seen = new Set<string>();
    const tree = draw(h(component, {}), '', seen);
    for (const id of [...mounted.keys()]) if (!seen.has(id)) unmount(id);
    for (const s of [...mounted.values()].flat()) {
      if (!s.run) continue;
      if (typeof s.stop === 'function') s.stop();
      const run = s.run;
      s.run = undefined;
      s.stop = run();
    }
    return tree.flatMap(within);
  };
  return {
    all,
    async find(what: string, match: (x: Drawn) => boolean): Promise<Drawn> {
      for (const end = Date.now() + 5000; Date.now() < end; await new Promise((r) => setTimeout(r, 5))) {
        const x = all().find(match);
        if (x) return x;
      }
      throw new Error(`sayfada yok: ${what}`);
    },
    close: () => [...mounted.keys()].forEach(unmount),
  };
}
