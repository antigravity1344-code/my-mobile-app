import { View, StyleSheet } from 'react-native';
import { NativeWorkerPortal } from './NativeWorkerPortal';
import { useWorkerOrders } from './useWorkerOrders';
import { mapWorkerOrder } from './workerOrderMapper';
import { MAP_PILOT_WORKER_ID } from './previewRuntime';

const worker = { id: MAP_PILOT_WORKER_ID, phone: '', avatar: '', name: 'متخصص آزمایشی نقشه', role: 'WORKER', status: 'ACTIVE' };
/** Actual specialist order UI + fetch/mapping hooks, using only the explicit memory fixture. */
export function MapWorkerPilot({ onReturn }: { onReturn: () => void }) {
  const orders = useWorkerOrders(worker.id, mapWorkerOrder);
  return <View style={styles.container}>
    <NativeWorkerPortal user={worker} orders={orders} onSwitchToCustomer={onReturn} />
  </View>;
}
const styles = StyleSheet.create({ container: { flex: 1 } });
