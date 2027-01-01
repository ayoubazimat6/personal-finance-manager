/**
 * Envoi des rappels (Web Push). Appelée uniquement par la base, avec un secret partagé (x-reminder-key) :
 * toutes les heures s'il y a quelque chose à envoyer, et pour la notification d'essai.
 * La réponse ne contient que des compteurs. Rien n'est écrit dans les journaux à part le type d'erreur.
 */
import { timingSafeEqual } from 'node:crypto';
import postgres from 'npm:postgres@3.4.7';
import webpush from 'npm:web-push@3.6.7';

interface Config { app_url: string; request_key: string; vapid_public: string | null; vapid_private: string | null }
interface Reminder { recurring_id: string; due_date: string; sent_on: string; title: string; body: string }
interface Device { id: string; endpoint: string; p256dh: string; auth: string }

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 1, idle_timeout: 20, onnotice: () => {} });
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const same = (a: string, b: string) => { const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Les clés d'envoi naissent ici et restent en base : elles ne passent ni par Git, ni par un écran. */
async function vapid(config: Config): Promise<{ publicKey: string; privateKey: string }> {
  if (config.vapid_public && config.vapid_private) return { publicKey: config.vapid_public, privateKey: config.vapid_private };
  const keys = webpush.generateVAPIDKeys();
  await sql`update private.push_config set vapid_public = ${keys.publicKey}, vapid_private = ${keys.privateKey} where vapid_public is null`;
  const [saved] = await sql<Config[]>`select * from private.push_config`;
  return { publicKey: saved.vapid_public!, privateKey: saved.vapid_private! };
}

Deno.serve(async (request) => {
  try {
    if (request.method !== 'POST') return reply(405, {});
    const [config] = await sql<Config[]>`select * from private.push_config`;
    if (!config || !same(request.headers.get('x-reminder-key') ?? '', config.request_key)) return reply(401, {});
    const input = await request.json().catch(() => ({})) as { init?: boolean; test?: boolean };
    const keys = await vapid(config);
    if (input.init) return reply(200, { ready: true });

    const devices = await sql<Device[]>`select s.id, s.endpoint, s.p256dh, s.auth from public.push_subscriptions s join private.app_owner o on o.user_id = s.user_id`;
    if (devices.length === 0) return reply(200, { devices: 0, sent: 0 });
    const reminders: (Reminder | { title: string; body: string })[] = input.test
      ? [{ title: 'Mes finances', body: 'Les rappels fonctionnent sur cet appareil.' }]
      : await sql<Reminder[]>`select recurring_id, due_date::text, sent_on::text, title, body from private.claim_reminders()`;

    let sent = 0;
    for (const reminder of reminders) {
      const tag = 'recurring_id' in reminder ? `${reminder.recurring_id}-${reminder.due_date}` : 'essai';
      const payload = JSON.stringify({ title: reminder.title, body: reminder.body, tag });
      const results = await Promise.all(devices.map(async (device) => {
        try {
          await webpush.sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, payload,
            { vapidDetails: { subject: config.app_url, ...keys }, TTL: 12 * 3600, urgency: 'high', timeout: 10_000 });
          return true;
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          // L'appareil n'existe plus : notifications coupées ou application désinstallée
          if (status === 404 || status === 410) await sql`delete from public.push_subscriptions where id = ${device.id}`;
          else console.error('Envoi refusé', status ?? (error as Error).name);
          return false;
        }
      }));
      if (results.some(Boolean)) sent++;
      // Aucun appareil joint : le rappel sera retenté à l'heure suivante
      else if ('recurring_id' in reminder) await sql`delete from private.reminder_log where recurring_id = ${reminder.recurring_id} and due_date = ${reminder.due_date} and sent_on = ${reminder.sent_on}`;
    }
    return reply(200, { devices: devices.length, sent });
  } catch (error) {
    console.error('Erreur', (error as Error).name);
    return reply(500, {});
  }
});
