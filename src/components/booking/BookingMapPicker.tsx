import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Linking, Modal, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MapPin } from 'lucide-react-native';
import { API_BASE_URL, apiFetch } from '../../api/apiClient';
import type { AddressCoordinates } from '../../types/booking';
import { canConfirmMapSelection, DEFAULT_MAP_CENTER, mapViewportTiles, MAX_MAP_ZOOM, MIN_MAP_ZOOM,
  moveMapCenter, normalizeSelectedLocation, readBookingMapConfig, tileImageUrl, TILE_SIZE, MIN_CONFIRM_ZOOM,
  type BookingMapConfig } from '../../services/bookingMapModel';
import { AppText as Text } from '../../theme/AppText';

type Props = {
  initial: AddressCoordinates;
  onClose: () => void;
  onConfirm?: (point: AddressCoordinates) => void;
};

// Mount only when explicitly opened. Neither a GPS response nor loading a tile closes it.
export function BookingMapPicker({ initial, onClose, onConfirm }: Props) {
  const initialPoint = normalizeSelectedLocation(initial);
  const readOnly = !onConfirm;
  const [center, setCenter] = useState(initialPoint ?? DEFAULT_MAP_CENTER);
  // A selected point may be outside the provider's highest-detail coverage.
  const [zoom, setZoom] = useState(initialPoint ? 16 : 12);
  const [selected, setSelected] = useState(Boolean(initialPoint));
  const [config, setConfig] = useState<BookingMapConfig | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [revision, setRevision] = useState(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState<Record<string, 'ready' | 'error'>>({});
  const [drag, setDrag] = useState({ x: 0, y: 0 });

  useEffect(() => {
    let mounted = true;
    void apiFetch('/booking-map').then(response => {
      if (mounted) setConfig(readBookingMapConfig(API_BASE_URL, response));
    }).catch(() => { if (mounted) setConfig(null); });
    return () => { mounted = false; };
  }, [attempt]);

  const tiles = useMemo(() => mapViewportTiles(center, zoom, size.width, size.height), [center, zoom, size.width, size.height]);
  const centerTile = tiles.find(tile => tile.center);
  const centerLoaded = Boolean(centerTile && loaded[revision + ':' + centerTile.id] === 'ready');
  const hasTileError = tiles.some(tile => loaded[revision + ':' + tile.id] === 'error');
  const refreshTiles = () => {
    setLoaded({});
    setRevision(value => value + 1);
  };
  const zoomBy = (amount: number) => {
    const next = Math.max(MIN_MAP_ZOOM, Math.min(MAX_MAP_ZOOM, zoom + amount));
    if (next === zoom) return;
    setZoom(next);
    refreshTiles();
  };

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => Boolean(config && !readOnly && size.width && size.height),
    onMoveShouldSetPanResponder: () => Boolean(config && !readOnly),
    onPanResponderMove: (_, gesture) => {
      if (gesture.numberActiveTouches === 1) setDrag({ x: gesture.dx, y: gesture.dy });
    },
    onPanResponderRelease: (event, gesture) => {
      setDrag({ x: 0, y: 0 });
      const tapped = Math.abs(gesture.dx) < 6 && Math.abs(gesture.dy) < 6;
      const dx = tapped ? event.nativeEvent.locationX - size.width / 2 : -gesture.dx;
      const dy = tapped ? event.nativeEvent.locationY - size.height / 2 : -gesture.dy;
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
      setCenter(moveMapCenter(center, zoom, dx, dy));
      setSelected(true);
      setLoaded({});
      setRevision(value => value + 1);
    },
    onPanResponderTerminate: () => setDrag({ x: 0, y: 0 }),
  }), [center, config, readOnly, size.height, size.width, zoom]);

  const confirmEnabled = Boolean(config && canConfirmMapSelection(selected, centerLoaded, zoom, center));
  const retry = () => {
    if (!config) {
      setConfig(undefined);
      setAttempt(value => value + 1);
    }
    refreshTiles();
  };

  return (
    <Modal visible animationType="none" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <Pressable onPress={onClose} accessibilityRole="button" style={styles.secondary}>
            <Text style={styles.secondaryText} typographyRole="preserve">{readOnly ? 'بستن' : 'انصراف'}</Text>
          </Pressable>
          <Text style={styles.heading} typographyRole="heading">{readOnly ? 'محل خدمات' : 'انتخاب محل خدمات روی نقشه'}</Text>
        </View>
        {config === undefined ? (
          <View style={styles.notice}><ActivityIndicator color="#087e75" /><Text style={styles.text} typographyRole="paragraph">در حال آماده‌سازی نقشه…</Text></View>
        ) : config === null ? (
          <View style={styles.notice}>
            <Text style={styles.text} typographyRole="paragraph">نقشه در این سرور در دسترس نیست. {readOnly ? 'نشانی متنی سفارش را بررسی کنید.' : 'می‌توانید برگردید و نشانی را دستی وارد کنید.'}</Text>
            <Pressable accessibilityRole="button" onPress={retry} style={styles.secondary}><Text style={styles.secondaryText} typographyRole="preserve">تلاش دوباره</Text></Pressable>
          </View>
        ) : (
          <>
            <Text style={styles.text} typographyRole="paragraph">{readOnly ? 'نشانگر محل تأییدشدهٔ مشتری را نشان می‌دهد.' : 'نقشه را جابه‌جا کنید یا روی محل دلخواه بزنید؛ سپس نقطهٔ زیر نشانگر را تأیید کنید.'}</Text>
            <View style={styles.map} onLayout={event => {
              const { width, height } = event.nativeEvent.layout;
              setSize(old => old.width === width && old.height === height ? old : { width, height });
            }} {...pan.panHandlers}>
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform:[{ translateX:drag.x }, { translateY:drag.y }] }]}>
                {tiles.map(tile => {
                  const key = revision + ':' + tile.id;
                  return <Image key={key} accessibilityIgnoresInvertColors
                    source={{ uri: tileImageUrl(config, zoom, tile.x, tile.y), cache:'default' }}
                    style={[styles.tile, { start:tile.left, top:tile.top }]}
                    onLoad={() => setLoaded(old => ({ ...old, [key]:'ready' }))}
                    onError={() => setLoaded(old => ({ ...old, [key]:'error' }))} />;
                })}
              </View>
              <View pointerEvents="none" style={styles.pin}><MapPin size={42} color="#b91c1c" fill="#ffffff" /></View>
              {(!centerLoaded || hasTileError) && <View pointerEvents="none" style={styles.mapMessage}><Text style={styles.text} typographyRole="paragraph">{hasTileError ? 'بارگیری نقشه کامل نشد.' : 'در حال بارگیری نقشه…'}</Text></View>}
            </View>
            <View style={styles.controls}>
              <Text style={styles.text} accessibilityLiveRegion="polite" typographyRole="paragraph">{`بزرگ‌نمایی: ${zoom}`}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="بزرگ‌نمایی نقشه" disabled={zoom >= MAX_MAP_ZOOM} onPress={() => zoomBy(1)} style={styles.secondary}><Text style={styles.zoom} typographyRole="preserve">+</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="کوچک‌نمایی نقشه" disabled={zoom <= MIN_MAP_ZOOM} onPress={() => zoomBy(-1)} style={styles.secondary}><Text style={styles.zoom} typographyRole="preserve">−</Text></Pressable>
              {hasTileError && <Pressable accessibilityRole="button" onPress={retry} style={styles.secondary}><Text style={styles.secondaryText} typographyRole="preserve">بارگیری دوباره</Text></Pressable>}
            </View>
            {hasTileError && zoom > MIN_CONFIRM_ZOOM && <Pressable accessibilityRole="button" onPress={() => zoomBy((zoom > 16 ? 16 : MIN_CONFIRM_ZOOM) - zoom)} style={styles.secondary}>
              <Text style={styles.secondaryText} typographyRole="preserve">نمایش نقشه با جزئیات کمتر</Text>
            </Pressable>}
            {!readOnly && hasTileError && !centerLoaded && <Pressable accessibilityRole="button" onPress={() => {
              setCenter(DEFAULT_MAP_CENTER);
              setZoom(MIN_CONFIRM_ZOOM);
              setSelected(false);
              setDrag({ x: 0, y: 0 });
              refreshTiles();
            }} style={styles.secondary}>
              <Text style={styles.secondaryText} typographyRole="preserve">انتخاب دوباره از مرکز تهران</Text>
            </Pressable>}
            <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(config.attributionUrl).catch(() => {}); }}>
              <Text style={styles.credits} typographyRole="preserve">{config.attribution}</Text>
            </Pressable>
            {!readOnly && <Text style={styles.text} typographyRole="paragraph">{confirmEnabled ? 'موقعیت نشانگر آمادهٔ تأیید است.' : 'برای انتخاب دقیق، نزدیک شوید و محل را روی نقشه مشخص کنید.'}</Text>}
          </>
        )}
        {!readOnly && <Pressable accessibilityRole="button" accessibilityState={{ disabled:!confirmEnabled }} disabled={!confirmEnabled}
          onPress={() => { if (confirmEnabled) onConfirm?.(center); }} style={[styles.primary, !confirmEnabled && styles.disabled]}>
          <Text style={styles.primaryText} typographyRole="preserve">تأیید موقعیت</Text>
        </Pressable>}
      </SafeAreaView>
    </Modal>
  );
}

/** Only mounted by an active, assigned specialist card with a server-confirmed point. */
export function OrderLocationButton({ point }: { point: AddressCoordinates }) {
  const [open, setOpen] = useState(false);
  return <>
    <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={styles.secondary}>
      <Text style={styles.secondaryText} typographyRole="preserve">نمایش محل خدمات روی نقشه</Text>
    </Pressable>
    {open && <BookingMapPicker initial={point} onClose={() => setOpen(false)} />}
  </>;
}

const styles = StyleSheet.create({
  screen:{flex:1,padding:16,backgroundColor:'#fff',gap:12},
  header:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10},
  heading:{flex:1,textAlign:'center',fontSize:18,fontWeight:'bold',color:'#17343b'},
  text:{fontSize:14,lineHeight:22,color:'#334155',textAlign:'right'},
  map:{flex:1,minHeight:180,overflow:'hidden',backgroundColor:'#e2e8f0',borderRadius:12,...(Platform.OS === 'web' ? { writingDirection:'ltr' as const } : { direction:'ltr' as const })},
  tile:{position:'absolute',width:TILE_SIZE,height:TILE_SIZE},
  pin:{position:'absolute',top:0,bottom:0,start:0,end:0,alignItems:'center',justifyContent:'center',transform:[{translateY:-20}]},
  mapMessage:{position:'absolute',top:8,start:8,end:8,padding:8,backgroundColor:'#ffffffee',borderRadius:8},
  notice:{flex:1,justifyContent:'center',gap:16},
  controls:{flexDirection:'row',gap:8,justifyContent:'center',alignItems:'center'},
  secondary:{minHeight:44,paddingHorizontal:14,paddingVertical:10,alignItems:'center',justifyContent:'center',backgroundColor:'#e6f4f2',borderRadius:10},
  secondaryText:{color:'#075e54',fontSize:14,fontWeight:'bold',textAlign:'center'},
  zoom:{color:'#075e54',fontSize:24,fontWeight:'bold'},
  credits:{color:'#475569',textDecorationLine:'underline',fontSize:11,textAlign:'left'},
  primary:{backgroundColor:'#087e75',borderRadius:12,minHeight:48,justifyContent:'center',alignItems:'center'},
  primaryText:{color:'#fff',fontSize:16,fontWeight:'bold'},
  disabled:{opacity:0.4},
});
