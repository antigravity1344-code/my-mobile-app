import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppText } from '../../theme/AppText';

const harness = vi.hoisted(() => {
  let slots: unknown[] = [];
  let cursor = 0;
  return {
    active: true,
    useState(initial: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [slots[index], (next: unknown) => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }];
    },
    render<T>(factory: () => T): T { cursor = 0; return factory(); },
    reset() { slots = []; cursor = 0; this.active = true; },
  };
});
vi.mock('react', () => ({ useState: harness.useState }));
vi.mock('react/jsx-runtime', () => ({
  jsx: (type: unknown, props: unknown) => ({ type, props }),
  jsxs: (type: unknown, props: unknown) => ({ type, props }),
}));
vi.mock('react-native', () => ({
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock('../../theme/customerHome', () => ({ colors: {}, shadowSm: {} }));
vi.mock('./previewRuntime', () => ({
  previewActive: () => harness.active,
  previewScenario: () => 'PENDING',
  setPreviewScenario: vi.fn(), beginMapWorkerPilot: vi.fn(() => true), endMapWorkerPilot: vi.fn(),
}));
vi.mock('../booking/BookingMapPicker', () => ({ BookingMapPicker: 'MapPicker' }));
vi.mock('./MapWorkerPilot', () => ({ MapWorkerPilot: 'WorkerPilot' }));

import { RealUiPreview } from './RealUiPreview';
import { beginMapWorkerPilot, endMapWorkerPilot } from './previewRuntime';
import { DEFAULT_MAP_CENTER } from '../../services/bookingMapModel';
import type { AddressCoordinates } from '../../types/booking';

type Node = { type: unknown; props: Record<string, unknown> };
function nodes(tree: unknown): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  const node = tree as Node;
  return [node, ...nodes(node.props?.children)];
}
const text = (tree: unknown) => nodes(tree).filter(n => (n.type === AppText || n.type === 'Text'))
  .map(n => [n.props.children].flat(Infinity).filter(v => typeof v === 'string').join('')).join(' ');
const render = (role: 'customer' | 'worker' = 'customer') =>
  harness.render(() => RealUiPreview({ role, onExit: vi.fn(), renderApp: () => null }));
const picker = (tree: unknown) => nodes(tree).find(n => n.type === 'MapPicker');
const shortcut = (tree: unknown) => nodes(tree).find(n => n.type === 'Pressable' && text(n).includes('آزمون مستقیم نقشه تهران'));
function open() {
  const button = shortcut(render());
  expect(button).toBeDefined();
  (button!.props.onPress as () => void)();
  return picker(render())!;
}
beforeEach(() => {
  harness.reset();
  vi.stubGlobal('__DEV__', true);
  vi.stubEnv('EXPO_PUBLIC_PAKSHO_MAP_FIXTURE', 'tehran');
  vi.stubEnv('EXPO_PUBLIC_API_URL', 'http://127.0.0.1:8091/api');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('local map pilot confirmation', () => {
  it('confirms even an unchanged point and reopens the exact last confirmed point', () => {
    let map = open();
    expect(map.props.initial).toEqual(DEFAULT_MAP_CENTER);
    (map.props.onConfirm as (point: AddressCoordinates) => void)(DEFAULT_MAP_CENTER);
    expect(picker(render())).toBeUndefined();
    expect(text(render())).toContain('نقطه آزمایشی تأیید شد.');
    expect(text(render())).toContain('نقطه اولیه بدون تغییر است.');
    map = open();
    const moved = { latitude: 35.68987654321, longitude: 51.38876543219 };
    (map.props.onConfirm as (point: AddressCoordinates) => void)(moved);
    expect(picker(render())).toBeUndefined();
    expect(text(render())).toContain('نقطه جدید انتخاب شد.');
    expect(text(render())).toContain(moved.latitude.toFixed(7));
    expect(text(render())).toContain(moved.longitude.toFixed(7));
    map = open();
    expect(map.props.initial).toEqual(moved);
    (map.props.onClose as () => void)();
    expect(picker(render())).toBeUndefined();
    expect(text(render())).toContain('نقطه آزمایشی تأیید شد.');
    expect(open().props.initial).toEqual(moved);
  });
  it('does not confirm invalid coordinates or change the prior point on cancel', () => {
    const map = open();
    (map.props.onConfirm as (point: AddressCoordinates) => void)({latitude:0,longitude:0});
    expect(picker(render())).toBeDefined();
    expect(text(render())).not.toContain('نقطه آزمایشی تأیید شد.');
    (map.props.onClose as () => void)();
    expect(open().props.initial).toEqual(DEFAULT_MAP_CENTER);
  });

  it('passes the confirmed point and test address into the real worker pane and returns to the same point', () => {
    const moved = { latitude: 35.68987654321, longitude: 51.38876543219 };
    const map = open();
    (map.props.onConfirm as (point: AddressCoordinates) => void)(moved);
    const input = nodes(render()).find(n => n.type === 'TextInput')!;
    (input.props.onChangeText as (value: string) => void)('نشانی آزمایشی');
    const button = nodes(render()).find(n => n.type === 'Pressable' && text(n).includes('آزمون پنل متخصص با همین نقطه'))!;
    (button.props.onPress as () => void)();
    expect(beginMapWorkerPilot).toHaveBeenLastCalledWith(moved, 'نشانی آزمایشی');
    const pane = nodes(render()).find(n => n.type === 'WorkerPilot')!;
    expect(pane).toBeDefined();
    expect(shortcut(render())).toBeUndefined();
    (pane.props.onReturn as () => void)();
    expect(endMapWorkerPilot).toHaveBeenCalled();
    expect(open().props.initial).toEqual(moved);
  });


  it('shows specialist entry before any confirmation and starts with the newly confirmed point', () => {
    vi.mocked(beginMapWorkerPilot).mockClear();
    const start = () => nodes(render()).find(n => n.props.testID === 'map-worker-pilot-start')!;
    expect(start()).toBeDefined();
    (start().props.onPress as () => void)();
    let map = picker(render())!;
    expect(map.props.initial).toEqual(DEFAULT_MAP_CENTER);
    (map.props.onClose as () => void)();
    expect(beginMapWorkerPilot).not.toHaveBeenCalled();
    (start().props.onPress as () => void)();
    map = picker(render())!;
    const point = { latitude: 35.68987654321, longitude: 51.38876543219 };
    (map.props.onConfirm as (point: AddressCoordinates) => void)(point);
    expect(beginMapWorkerPilot).toHaveBeenLastCalledWith(point, '');
    expect(nodes(render()).find(n => n.type === 'WorkerPilot')).toBeDefined();
  });
  it('keeps the shortcut absent in release, worker, inactive or nonlocal mode', () => {
    expect(shortcut(render('worker'))).toBeUndefined();
    harness.active = false;
    expect(shortcut(render())).toBeUndefined();
    harness.active = true;
    vi.stubGlobal('__DEV__', false);
    expect(shortcut(render())).toBeUndefined();
    vi.stubGlobal('__DEV__', true);
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://example.test/api');
    expect(shortcut(render())).toBeUndefined();
  });
});
