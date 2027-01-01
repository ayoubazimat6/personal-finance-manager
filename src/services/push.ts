import * as api from './api';

/** État des notifications sur CET appareil. Chaque téléphone s'active séparément. */
export type PushState = 'unsupported' | 'install-first' | 'blocked' | 'off' | 'on';

const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export async function pushState(): Promise<PushState> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return isApple() && !isInstalled() ? 'install-first' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const registration = await navigator.serviceWorker.getRegistration();
  return Notification.permission === 'granted' && (await registration?.pushManager.getSubscription()) ? 'on' : 'off';
}

const decode = (key: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

async function store(subscription: PushSubscription): Promise<void> {
  const { endpoint, keys } = subscription.toJSON();
  await api.saveSubscription({ endpoint: endpoint!, p256dh: keys!.p256dh!, auth: keys!.auth! });
}

/** À appeler depuis un geste de l'utilisateur : le navigateur l'exige pour demander l'autorisation. */
export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  const key = await api.pushPublicKey();
  if (!key) throw Object.assign(new Error("Les rappels ne sont pas encore configurés sur ce projet."), { code: 'P0001' });
  const registration = await navigator.serviceWorker.ready;
  // Une ancienne inscription peut dépendre d'une clé remplacée depuis.
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  await store(await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decode(key) }));
  return 'on';
}

export async function disablePush(): Promise<PushState> {
  const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (subscription) {
    await api.removeSubscription(subscription.endpoint);
    await subscription.unsubscribe();
  }
  return 'off';
}

/** Le navigateur peut renouveler une inscription sans prévenir : on la réenregistre à l'ouverture. */
export async function syncPush(): Promise<void> {
  try {
    if (!('serviceWorker' in navigator) || !('Notification' in window) || Notification.permission !== 'granted') return;
    const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (subscription) await store(subscription);
  } catch { /* réessayé à la prochaine ouverture */ }
}
