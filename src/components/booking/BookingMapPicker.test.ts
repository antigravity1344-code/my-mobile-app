import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppText } from '../../theme/AppText';

const harness = vi.hoisted(() => {
  type Slot = { value?: unknown; deps?: readonly unknown[]; cleanup?: () => void };
  let slots: Slot[] = [], cursor = 0;
  let effects: Array<() => void> = [];
  const equal = (a: readonly unknown[] | undefined, b: readonly unknown[]) =>
    Boolean(a && a.length === b.length && a.every((value, i) => Object.is(value, b[i])));
  const createElement = (type: unknown, props: unknown, ...children: unknown[]) => ({ type, props: { ...(props as object), children } });
  return {
    api: vi.fn(),
    react: {
      default: { createElement },
      useState(initial: unknown) {
        const index = cursor++;
        if (!slots[index]) slots[index] = { value: typeof initial === 'function' ? initial() : initial };
        const slot = slots[index];
        return [slot.value, (next: unknown) => { slot.value = typeof next === 'function' ? next(slot.value) : next; }];
      },
      useMemo(factory: () => unknown) { return factory(); },
      useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
        const index = cursor++;
        const old = slots[index];
        if (equal(old?.deps, deps)) return;
        const slot: Slot = { deps, cleanup: old?.cleanup };
        slots[index] = slot;
        effects.push(() => { slot.cleanup?.(); slot.cleanup = effect() || undefined; });
      },
    },
    render<T>(factory: () => T): T {
      cursor = 0;
      const tree = factory();
      const pending = effects; effects = []; pending.forEach(run => run());
      return tree;
    },
    reset() { slots.forEach(slot => slot.cleanup?.()); slots = []; cursor = 0; effects = []; this.api.mockReset(); },
  };
});

vi.mock('react', () => harness.react);
vi.mock('react/jsx-runtime', () => ({
  Fragment: 'Fragment',
  jsx: (type: unknown, props: unknown) => ({ type, props }),
  jsxs: (type: unknown, props: unknown) => ({ type, props }),
}));
vi.mock('react-native', () => ({
  ActivityIndicator:'ActivityIndicator', Image:'Image', Linking:{openURL:vi.fn()}, Modal:'Modal',
  PanResponder:{create:(handlers: unknown)=>({panHandlers:handlers})}, Platform:{OS:'android'},
  Pressable:'Pressable', StyleSheet:{create:(style: unknown)=>style, absoluteFill:{}}, Text:'Text', View:'View',
}));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView:'SafeAreaView' }));
vi.mock('lucide-react-native', () => ({ MapPin:'MapPin' }));
vi.mock('../../api/apiClient', () => ({ API_BASE_URL:'https://paksho.example/api', apiFetch:harness.api }));

import { BookingMapPicker } from './BookingMapPicker';

type Node = { type: unknown; props: { children?: unknown; [key: string]: unknown } };
function nodes(tree: unknown): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  const node = tree as Node;
  return [node, ...nodes(node.props?.children)];
}
function button(tree: unknown, label: string) {
  const match = nodes(tree).find(node => node.type === 'Pressable' &&
    (node.props.accessibilityLabel === label || nodes(node.props.children).some(child => (child.type === AppText || child.type === 'Text') && child.props.children === label)));
  if (!match) throw new Error('Missing button: ' + label);
  return match.props;
}
function viewport(tree: unknown) {
  const match = nodes(tree).find(node => typeof node.props.onLayout === 'function' && typeof node.props.onPanResponderRelease === 'function');
  if (!match) throw new Error('Missing map viewport');
  return match.props;
}
const loadTiles = (tree: unknown) => {
  const tiles = nodes(tree).filter(node => node.type === 'Image');
  expect(tiles.length).toBeGreaterThan(0);
  tiles.forEach(tile => (tile.props.onLoad as () => void)());
};
const config = { success:true, map:{ available:true, tilePath:'/api/booking-map/tiles/{z}/{x}/{y}.png',
  attribution:'Synthetic map source', attributionUrl:'https://example.test/credits' } };
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

beforeEach(() => harness.reset());
afterEach(() => harness.reset());

describe('persistent manual location picker', () => {
  it('stays open across config and tile loading, then saves only the explicitly confirmed moved point', async () => {
    harness.api.mockResolvedValue(config);
    const props = { initial:{latitude:35.1,longitude:51.2}, onClose:vi.fn(), onConfirm:vi.fn() };
    const render = () => harness.render(() => BookingMapPicker(props));
    let tree = render();
    expect(nodes(tree).find(n=>n.type==='Modal')?.props.visible).toBe(true);
    expect(button(tree,'تأیید موقعیت').disabled).toBe(true);
    await flush();
    tree = render();
    (viewport(tree).onLayout as (event:unknown)=>void)({nativeEvent:{layout:{width:360,height:480}}});
    tree = render();
    loadTiles(tree);
    tree = render();
    expect(button(tree,'تأیید موقعیت').disabled).toBe(false);
    (viewport(tree).onPanResponderRelease as (event:unknown,gesture:unknown)=>void)({nativeEvent:{locationX:180,locationY:240}},{dx:100,dy:-60});
    tree = render();
    expect(button(tree,'تأیید موقعیت').disabled).toBe(true);
    expect(props.onConfirm).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
    loadTiles(tree);
    tree = render();
    expect(nodes(tree).find(n=>n.type==='Modal')?.props.visible).toBe(true);
    (button(tree,'تأیید موقعیت').onPress as ()=>void)();
    expect(props.onConfirm).toHaveBeenCalledOnce();
    expect(props.onConfirm.mock.calls[0][0]).not.toEqual(props.initial);
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('never treats an unselected default center or failed tile as a confirmed location', async () => {
    harness.api.mockResolvedValue(config);
    const props = { initial:{latitude:0,longitude:0}, onClose:vi.fn(), onConfirm:vi.fn() };
    const render = () => harness.render(() => BookingMapPicker(props));
    render(); await flush();
    let tree = render();
    (viewport(tree).onLayout as (event:unknown)=>void)({nativeEvent:{layout:{width:360,height:480}}});
    for (let i=0;i<3;i++) {
      tree = render();
      (button(tree,'بزرگ‌نمایی نقشه').onPress as ()=>void)();
    }
    tree = render();
    loadTiles(tree);
    tree = render();
    expect(button(tree,'تأیید موقعیت').disabled).toBe(true);
    (viewport(tree).onPanResponderRelease as (event:unknown,gesture:unknown)=>void)({nativeEvent:{locationX:220,locationY:240}},{dx:0,dy:0});
    tree = render();
    nodes(tree).filter(n=>n.type==='Image').forEach(n=>(n.props.onError as ()=>void)());
    tree = render();
    expect(button(tree,'تأیید موقعیت').disabled).toBe(true);
    (button(tree,'انصراف').onPress as ()=>void)();
    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it.each([false, true])('returns from unavailable detailed tiles without moving the selected point (readOnly=%s)', async (readOnly) => {
    harness.api.mockResolvedValue(config);
    const point = {latitude:35.75,longitude:51.45};
    const confirm = vi.fn();
    const props = { initial:point, onClose:vi.fn(), onConfirm:readOnly ? undefined : confirm };
    const render = () => harness.render(() => BookingMapPicker(props));
    const images = (tree:unknown) => nodes(tree).filter(n=>n.type==='Image');
    const urls = (tree:unknown) => images(tree).map(n=>(n.props.source as {uri:string}).uri);
    render(); await flush();
    let tree = render();
    (viewport(tree).onLayout as (event:unknown)=>void)({nativeEvent:{layout:{width:360,height:480}}});
    tree = render();
    const original = urls(tree);
    expect(original.length).toBeGreaterThan(0);
    expect(original.every(uri=>uri.includes('/16/'))).toBe(true);
    loadTiles(tree);
    tree = render();
    (button(tree,'بزرگ‌نمایی نقشه').onPress as ()=>void)();
    tree = render();
    expect(urls(tree).every(uri=>uri.includes('/17/'))).toBe(true);
    images(tree).forEach(n=>(n.props.onError as ()=>void)());
    tree = render();
    if (!readOnly) expect(button(tree,'تأیید موقعیت').disabled).toBe(true);
    (button(tree,'نمایش نقشه با جزئیات کمتر').onPress as ()=>void)();
    tree = render();
    expect(urls(tree)).toEqual(original);
    if (!readOnly) expect(button(tree,'تأیید موقعیت').disabled).toBe(true);
    loadTiles(tree);
    tree = render();
    if (!readOnly) {
      expect(button(tree,'تأیید موقعیت').disabled).toBe(false);
      (button(tree,'تأیید موقعیت').onPress as ()=>void)();
      expect(confirm).toHaveBeenCalledExactlyOnceWith(point);
    } else {
      expect(confirm).not.toHaveBeenCalled();
    }
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('offers lower detail after a partial tile failure at zoom 16 without changing the point', async () => {
    harness.api.mockResolvedValue(config);
    const point = { latitude:35.725, longitude:51.385 };
    const props = { initial:point, onClose:vi.fn(), onConfirm:vi.fn() };
    const render = () => harness.render(() => BookingMapPicker(props));
    render(); await flush();
    let tree = render();
    (viewport(tree).onLayout as (event:unknown)=>void)({nativeEvent:{layout:{width:360,height:480}}});
    tree = render();
    const images = nodes(tree).filter(n=>n.type==='Image');
    expect(images.length).toBeGreaterThan(1);
    images.forEach(n=>(n.props.onLoad as ()=>void)());
    (images[0].props.onError as ()=>void)();
    tree = render();
    expect(nodes(tree).some(n=>(n.type===AppText || n.type==='Text') && n.props.children==='بارگیری نقشه کامل نشد.')).toBe(true);
    (button(tree,'نمایش نقشه با جزئیات کمتر').onPress as ()=>void)();
    tree = render();
    expect(nodes(tree).filter(n=>n.type==='Image').every(n=>(n.props.source as {uri:string}).uri.includes('/15/'))).toBe(true);
    loadTiles(tree);
    tree = render();
    expect(button(tree,'تأیید موقعیت').disabled).toBe(false);
    (button(tree,'تأیید موقعیت').onPress as ()=>void)();
    expect(props.onConfirm).toHaveBeenCalledExactlyOnceWith(point);
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('recovers an unavailable initial point without silently confirming the default Tehran center', async () => {
    harness.api.mockResolvedValue(config);
    const props = { initial:{latitude:36.4,longitude:52}, onClose:vi.fn(), onConfirm:vi.fn() };
    const render = () => harness.render(() => BookingMapPicker(props));
    render(); await flush();
    let tree = render();
    (viewport(tree).onLayout as (event:unknown)=>void)({nativeEvent:{layout:{width:360,height:480}}});
    tree = render();
    nodes(tree).filter(n=>n.type==='Image').forEach(n=>(n.props.onError as ()=>void)());
    tree = render();
    (button(tree,'انتخاب دوباره از مرکز تهران').onPress as ()=>void)();
    tree = render();
    loadTiles(tree);
    tree = render();
    expect(button(tree,'تأیید موقعیت').disabled).toBe(true);
    expect(props.onConfirm).not.toHaveBeenCalled();
    (viewport(tree).onPanResponderRelease as (event:unknown,gesture:unknown)=>void)({nativeEvent:{locationX:180,locationY:240}},{dx:0,dy:0});
    tree = render();
    loadTiles(tree);
    tree = render();
    expect(button(tree,'تأیید موقعیت').disabled).toBe(false);
    (button(tree,'تأیید موقعیت').onPress as ()=>void)();
    expect(props.onConfirm).toHaveBeenCalledOnce();
    expect(props.onConfirm.mock.calls[0][0].latitude).toBeCloseTo(35.6892,5);
    expect(props.onConfirm.mock.calls[0][0].longitude).toBeCloseTo(51.389,5);
  });

  it('never offers to replace an assigned specialist’s read-only location', async () => {
    harness.api.mockResolvedValue(config);
    const props = { initial:{latitude:36.4,longitude:52}, onClose:vi.fn() };
    const render = () => harness.render(() => BookingMapPicker(props));
    render(); await flush();
    let tree = render();
    (viewport(tree).onLayout as (event:unknown)=>void)({nativeEvent:{layout:{width:360,height:480}}});
    tree = render();
    nodes(tree).filter(n=>n.type==='Image').forEach(n=>(n.props.onError as ()=>void)());
    tree = render();
    expect(nodes(tree).some(n=>(n.type===AppText || n.type==='Text') && n.props.children==='انتخاب دوباره از مرکز تهران')).toBe(false);
  });

  it('keeps an unavailable map open with a clear fallback until the user cancels', async () => {
    harness.api.mockResolvedValue({success:true,map:{available:false}});
    const props = { initial:{latitude:0,longitude:0}, onClose:vi.fn(), onConfirm:vi.fn() };
    const render = () => harness.render(() => BookingMapPicker(props));
    render(); await flush();
    const tree = render();
    expect(nodes(tree).find(n=>n.type==='Modal')?.props.visible).toBe(true);
    expect(nodes(tree).some(n=>(n.type===AppText || n.type==='Text') && String([n.props.children].flat(Infinity).join('')).includes('نقشه در این سرور در دسترس نیست'))).toBe(true);
    expect(button(tree,'تأیید موقعیت').disabled).toBe(true);
    expect(props.onClose).not.toHaveBeenCalled();
    (button(tree,'انصراف').onPress as ()=>void)();
    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onConfirm).not.toHaveBeenCalled();
  });
});
