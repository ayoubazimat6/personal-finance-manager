/** Cherche des secrets et des données privées dans les fichiers suivis, tout l'historique Git et dist/. Code de sortie 1 si trouvé. */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const RULES = [
  ['clé secrète Supabase', /sb_secret_[A-Za-z0-9_-]{16,}/],
  ['jeton Supabase personnel', /sbp_[a-f0-9]{40}/],
  ['jeton GitHub', /gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50,}/],
  ['clé AWS', /AKIA[0-9A-Z]{16}/],
  ['clé privée', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['mot de passe de base distante', /postgres(?:ql)?:\/\/[^:\s]+:[^@\s]+@(?!127\.0\.0\.1|localhost)[^\s'"]+/],
];
const FILES = /(^|\/)\.env(?!\.example$)|\.(pem|key|dump|backup|sqlite|csv)$|(^|\/)(sauvegarde|export)-/;

const findings = [];
function scan(origin, text) {
  for (const [name, re] of RULES) if (re.test(text)) findings.push(`${origin} : ${name}`);
  // Un jeton JWT n'est grave que s'il porte un rôle privilégié.
  for (const [, payload] of text.matchAll(/eyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g)) {
    if (Buffer.from(payload, 'base64url').toString().includes('service_role')) findings.push(`${origin} : clé service_role`);
  }
}
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });

const tracked = git('ls-files', '-co', '--exclude-standard').split('\n').filter((f) => f && existsSync(f));
for (const f of tracked) {
  if (FILES.test(f)) findings.push(`${f} : fichier privé suivi par Git`);
  scan(f, readFileSync(f, 'utf8'));
}
let commits = 0;
try {
  commits = Number(git('rev-list', '--all', '--count'));
  if (commits) {
    scan('historique Git', git('log', '--all', '-p', '--no-color'));
    for (const f of new Set(git('log', '--all', '--name-only', '--format=').split('\n'))) if (f && FILES.test(f)) findings.push(`${f} : présent dans l'historique`);
  }
} catch { /* dépôt sans commit */ }
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const built = existsSync('dist') ? walk('dist').filter((f) => /\.(js|html|css|json|webmanifest)$/.test(f)) : [];
for (const f of built) scan(f, readFileSync(f, 'utf8'));

console.log(`${tracked.length} fichiers, ${commits} commits et ${built.length} fichiers construits examinés.`);
if (findings.length) { console.error(`\nProblèmes :\n- ${[...new Set(findings)].join('\n- ')}`); process.exit(1); }
console.log('Aucun secret ni fichier privé trouvé.');
