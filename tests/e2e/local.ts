import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

const DB = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(DB)) throw new Error('Les tests refusent toute base qui ne tourne pas en local.');

/** Accès administrateur, uniquement pour préparer et vérifier la base locale. */
export const sql = (query: string): string => execFileSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-qtA', '-c', query], { encoding: 'utf8' }).trim();
export const sqlFile = (path: string) => execFileSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-q', '-f', path], { encoding: 'utf8' });

export const OWNER = { email: 'owner@example.test', password: 'phrase de test tres longue' };

/** Dernier lien reçu : boîte Mailpit de « supabase start », ou dossier de fichiers .eml. */
export async function mailLink(email: string, after: number): Promise<string> {
  for (let i = 0; i < 40; i++) {
    let text = '';
    const dir = process.env.TEST_MAIL_DIR;
    if (dir) {
      const file = readdirSync(dir).filter((f) => Number(f.replace('.eml', '')) / 1e6 > after).sort().at(-1);
      if (file) text = readFileSync(`${dir}/${file}`, 'utf8').replace(/=\r?\n/g, '').replace(/=3D/g, '=');
    } else {
      const box = process.env.TEST_MAILPIT_URL ?? 'http://127.0.0.1:54324';
      const list = await (await fetch(`${box}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json() as { messages: { ID: string; Created: string }[] };
      const last = list.messages.find((m) => Date.parse(m.Created) >= after - 1000);
      if (last) text = ((await (await fetch(`${box}/api/v1/message/${last.ID}`)).json()) as { HTML: string }).HTML;
    }
    const link = /https?:\/\/[^\s"<>]+verify\?[^\s"<>]+/.exec(text)?.[0].replaceAll('&amp;', '&');
    if (link) return link;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Aucun e-mail reçu');
}

export function totp(secret: string, time = Date.now()): string {
  const bits = [...secret.replace(/=+$/, '')].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30_000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  const offset = hash.at(-1)! & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export async function login(page: Page, password = OWNER.password) {
  await page.goto('/');
  await page.getByLabel('E-mail').fill(OWNER.email);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

export const nb = (s: string) => s.replaceAll(' ', '\u00a0');
export const seesMoney = (page: Page, text: string) => expect(page.getByText(nb(text), { exact: true }).first()).toBeVisible();
