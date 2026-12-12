import { registerRootComponent } from 'expo';
import CustomerApp from './App.customer';
import WorkerApp from './App.worker';

const role = process.env.EXPO_PUBLIC_APP_FLAVOR;
if (role !== 'customer' && role !== 'worker') throw new Error('Invalid isolated OTA app role');
if (process.env.EXPO_PUBLIC_PAKSHO_ISOLATED_TEST !== '1' || process.env.EXPO_PUBLIC_API_URL !== 'http://127.0.0.1:4000/api') throw new Error('Invalid isolated OTA environment');
registerRootComponent(role === 'worker' ? WorkerApp : CustomerApp);
