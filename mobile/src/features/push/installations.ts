import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { apiClient, unwrap, type SessionRequestConfig } from '@/lib/api-client';
import { useSession } from '@/features/auth/session-store';

export const pushChannel = 'ghar-safar-updates';
const channels = {
  updates: 'Account and service updates',
  properties: 'Property listings',
  projects: 'Projects',
  requirements: 'Buyer requirements',
  advertisements: 'Advertisements',
  care: 'Property Care',
};
const storageKey = 'ghar-safar.push-installation';

interface InstallationProof {
  installationId: string;
  revision: number;
  secret: string;
}

interface Binding {
  accountId: string;
  proof: InstallationProof;
  revoked?: boolean;
}

let queue = Promise.resolve();
let permissionRequested = false;

export function pushAvailable() {
  return Platform.OS === 'android' &&
    Constants.executionEnvironment !== ExecutionEnvironment.StoreClient &&
    Constants.expoConfig?.extra?.nativePushEnabled === true;
}

function save(binding: Binding) {
  return SecureStore.setItemAsync(storageKey, JSON.stringify(binding));
}

async function readBinding(): Promise<Binding | undefined> {
  const raw = await SecureStore.getItemAsync(storageKey);
  return raw ? JSON.parse(raw) as Binding : undefined;
}

async function syncInstallation(generation: number, askPermission: boolean) {
  const session = useSession.getState();
  if (session.sessionGeneration !== generation || session.status === 'restoring') return;
  const current = () => useSession.getState().sessionGeneration === generation;
  const user = session.status === 'signedIn' ? session.user : null;
  let binding = await readBinding();
  if (!current()) return;

  const notifications = await import('expo-notifications');
  const revoke = async () => {
    if (!binding) return;
    if (!binding.revoked) {
      const proof = { ...binding.proof, revision: binding.proof.revision + 1 };
      await save({ ...binding, proof });
      await apiClient.post('/notifications/installations/revoke', proof, { timeout: 5000 });
      binding = { ...binding, proof, revoked: true };
      await save(binding);
    }
  };

  if (!user || (binding && binding.accountId !== user.id)) {
    await notifications.dismissAllNotificationsAsync().catch(() => undefined);
    await revoke();
  }
  if (!user || !current()) return;
  await Promise.all(Object.entries(channels).map(([category, name]) =>
    notifications.setNotificationChannelAsync(`ghar-safar-${category}`, {
      name, importance: notifications.AndroidImportance.DEFAULT, sound: 'default',
      lockscreenVisibility: notifications.AndroidNotificationVisibility.PRIVATE,
    }),
  ));
  let permission = await notifications.getPermissionsAsync();
  if (askPermission && !permissionRequested && permission.status === 'undetermined' && permission.canAskAgain && current()) {
    permissionRequested = true;
    permission = await notifications.requestPermissionsAsync();
  }
  if (!permission.granted) {
    await revoke();
    return;
  }
  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (typeof projectId !== 'string' || !projectId || !current()) return;
  const { data: token } = await notifications.getExpoPushTokenAsync({ projectId });
  if (!current()) return;

  const config: SessionRequestConfig = { sessionGeneration: generation, timeout: 8000 };
  if (!binding) {
    const proof = await unwrap<InstallationProof>(apiClient.post('/notifications/installations', { token }, config));
    binding = { accountId: user.id, proof, revoked: true };
    await save(binding);
  }
  if (!current()) return;
  const proof = { ...binding.proof, revision: binding.proof.revision + 1 };
  await save({ ...binding, proof, revoked: false });
  const registered = await unwrap<InstallationProof>(apiClient.post('/notifications/installations', { token, proof }, config));
  await save({ accountId: user.id, proof: registered });
}

export function queueInstallationSync(generation: number, askPermission = false) {
  if (!pushAvailable()) return;
  queue = queue.then(() => syncInstallation(generation, askPermission)).catch(() => {
    // Delivery setup is optional. Session transitions and inbox access stay available.
  });
}
