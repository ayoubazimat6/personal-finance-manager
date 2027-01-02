import { readFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { login, mailLink, nb, OWNER, seesMoney, sql, totp } from './local';

/** Parcours complet dans l'application construite, avec les en-têtes de production, contre une vraie pile Supabase locale. */
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
const problems: string[] = [];
const sheet = () => page.getByRole('dialog');
const toast = (text: string) => expect(page.getByText(text)).toBeVisible();
const kpi = (label: string) => page.getByRole('link').filter({ hasText: new RegExp(`^${label}`) });
const go = async (path: string, title: string) => { await page.goto(path); await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible(); };

test.beforeAll(async ({ browser }) => {
  sql("delete from auth.users; delete from private.owner_config; delete from private.push_config; select private.set_owner_email('owner@example.test')");
  context = await browser.newContext({ acceptDownloads: true });
  page = await context.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  // Un refus attendu du serveur n'est pas une erreur de l'application.
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) problems.push(m.text()); });
});
test.afterAll(async () => { await context.close(); });

test('inscription : refusée à un inconnu, même si elle est ouverte dans Supabase', async () => {
  await page.goto('/');
  await page.getByRole('button', { name: /créer mon compte/ }).click();
  await page.getByLabel('E-mail').fill('inconnu@example.test');
  await page.getByLabel('Mot de passe').fill(OWNER.password);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('alert')).toContainText("n'accepte que son propriétaire");
  expect(sql('select count(*) from auth.users')).toBe('0');
});

test('propriétaire : inscription, e-mail à confirmer, puis accès', async () => {
  const sent = Date.now();
  await page.getByLabel('E-mail').fill(OWNER.email);
  await page.getByLabel('Mot de passe').fill(OWNER.password);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('heading', { name: 'Regarde tes e-mails' })).toBeVisible();
  await page.getByRole('button', { name: 'Revenir à la connexion' }).click();
  await login(page);
  await expect(page.getByRole('alert')).toContainText('Confirme');
  await page.goto(await mailLink(OWNER.email, sent));
  await expect(page.getByRole('heading', { name: 'Bienvenue' })).toBeVisible();
  expect(page.url()).not.toContain('access_token');
});

test('comptes, dépense, revenu, transfert : soldes exacts', async () => {
  await page.getByRole('button', { name: 'Créer mon premier compte' }).click();
  await sheet().getByLabel('Nom').fill('Banque');
  await sheet().getByLabel('Solde de départ').fill('10 000');
  await sheet().getByRole('button', { name: 'Créer le compte' }).click();
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
  await go('/comptes', 'Comptes');
  await page.getByRole('button', { name: 'Nouveau compte' }).click();
  await sheet().getByLabel('Nom').fill('Livret');
  await sheet().getByLabel('Type').selectOption('savings');
  await sheet().getByRole('button', { name: 'Créer le compte' }).click();
  await toast('Compte créé');

  await page.getByRole('button', { name: 'Ajouter une opération' }).click();
  await sheet().getByLabel('Montant').fill('125,55');
  await sheet().getByRole('button', { name: 'Courses' }).click();
  await sheet().getByText('Dépense imprévue').click();
  await sheet().getByRole('button', { name: 'Ajouter', exact: true }).click();
  await toast('Dépense ajoutée');

  await page.getByRole('button', { name: 'Ajouter une opération' }).click();
  await sheet().getByText('Revenu', { exact: true }).click();
  await sheet().getByLabel('Montant').fill('8000');
  await sheet().getByRole('button', { name: 'Salaire' }).click();
  await sheet().getByRole('button', { name: 'Ajouter', exact: true }).click();
  await toast('Revenu ajouté');

  await page.getByRole('button', { name: 'Ajouter une opération' }).click();
  await sheet().getByText('Transfert', { exact: true }).click();
  await sheet().getByLabel('Montant').fill('2000');
  await expect(sheet().getByLabel('Vers')).toHaveValue(sql("select id from accounts where name = 'Livret'"));
  await sheet().getByRole('button', { name: 'Ajouter', exact: true }).click();
  await toast('Transfert enregistré');

  await go('/', 'Tableau de bord');
  await seesMoney(page, '15 874,45 DH'); // 10 000 − 125,55 + 8 000 − 2 000
  await expect(kpi('Dépenses')).toContainText(nb('125,55 DH'));
  await expect(kpi('Revenus')).toContainText(nb('8 000 DH'));
  await expect(kpi('Épargne')).toContainText(nb('7 874,45 DH'));
  await expect(kpi('Patrimoine net')).toContainText(nb('17 874,45 DH'));
  // Le moteur de l'application et la base calculent la même chose
  expect(sql("select string_agg(name || '=' || account_balance(id), ',' order by name) from accounts")).toBe('Banque=15874.45,Livret=2000.00');
});

test('modification et suppression d’une opération', async () => {
  await go('/operations', 'Opérations');
  await page.getByRole('button', { name: /Courses/ }).click();
  await sheet().getByLabel('Montant').fill('100');
  await sheet().getByRole('button', { name: 'Enregistrer' }).click();
  await toast('Modification enregistrée');
  expect(sql("select amount from transactions where type = 'expense'")).toBe('100.00');
  await page.getByLabel('Rechercher une opération').fill('salaire');
  await expect(page.getByRole('button', { name: /Courses/ })).toHaveCount(0);
});

test('une date future planifie, sans toucher au solde', async () => {
  const future = sql("select ((now() at time zone 'Africa/Casablanca')::date + 5)::text");
  await page.getByRole('button', { name: 'Ajouter une opération' }).click();
  await sheet().getByLabel('Montant').fill('300');
  await sheet().getByLabel('Date').fill(future);
  await sheet().getByRole('button', { name: 'Planifier' }).click();
  await toast('Opération planifiée');
  expect(sql('select count(*) from transactions where amount = 300')).toBe('0');
  expect(sql("select frequency || amount from recurring_transactions")).toBe('once300.00');
});

test('budget : seuils et reste à dépenser', async () => {
  await go('/budgets', 'Budgets');
  await page.getByRole('button', { name: 'Définir mon budget' }).click();
  await sheet().getByLabel('Montant par mois').fill('110');
  await sheet().getByRole('button', { name: 'Enregistrer le budget' }).click();
  await toast('Budget enregistré');
  await seesMoney(page, '10 DH');
  await expect(page.getByText(/Bientôt atteint, 90,9/)).toBeVisible();
  await page.getByRole('button', { name: /Toutes mes dépenses/ }).click();
  await sheet().getByLabel('Montant par mois').fill('80');
  await sheet().getByRole('button', { name: 'Enregistrer le budget' }).click();
  await expect(page.getByText(/Dépassé, 125/)).toBeVisible();
});

test('objectif : verser avec transfert, réservé une seule fois', async () => {
  await go('/objectifs', 'Objectifs');
  await page.getByRole('button', { name: 'Créer un objectif' }).click();
  await sheet().getByRole('button', { name: 'Voiture' }).click();
  await sheet().getByLabel('Montant à atteindre').fill('12000');
  await sheet().getByRole('button', { name: '1 an' }).click();
  await sheet().getByRole('button', { name: "Créer l'objectif" }).click();
  await toast('Objectif créé');
  await page.getByRole('link', { name: /Voiture/ }).click();
  await page.getByRole('button', { name: 'Verser ou libérer' }).click();
  await sheet().getByLabel('Montant').fill('1500');
  await sheet().getByRole('button', { name: 'Verser', exact: true }).click();
  await expect(page.getByText(nb('sur 12 000 DH, soit 12,5 %'))).toBeVisible();
  await go('/', 'Tableau de bord');
  await seesMoney(page, '14 400 DH'); // 15 900 − 1 500 : le transfert, pas une seconde déduction
  await expect(kpi('Patrimoine net')).toContainText(nb('17 900 DH'));
  await expect(kpi('Dépenses')).toContainText(nb('100 DH'));
});

test('dette : emprunter n’est pas gagner, seul l’intérêt coûte', async () => {
  await go('/dettes', 'Dettes et prêts');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).first().click();
  await sheet().getByLabel('Nom').fill('Crédit test');
  await sheet().getByLabel('À qui ?').fill('Banque X');
  await sheet().getByLabel('Montant', { exact: true }).fill('5000');
  await sheet().getByLabel('Compte concerné').selectOption({ label: 'Banque' });
  await sheet().getByRole('button', { name: 'Enregistrer' }).click();
  await toast('Dette enregistrée');
  await page.getByRole('link', { name: /Crédit test/ }).click();
  await page.getByRole('button', { name: 'Rembourser' }).click();
  await sheet().getByLabel('Capital').fill('900');
  await sheet().getByLabel('Intérêts').fill('50');
  await sheet().getByLabel('Payé depuis').selectOption({ label: 'Banque' });
  await sheet().getByRole('button', { name: /Rembourser/ }).click();
  await toast('Remboursement enregistré');
  await seesMoney(page, '4 100 DH');
  await go('/', 'Tableau de bord');
  await expect(kpi('Revenus')).toContainText(nb('8 000 DH'));
  await expect(kpi('Dépenses')).toContainText(nb('150 DH'));
  await expect(kpi('Patrimoine net')).toContainText(nb('17 850 DH'));
  await expect(kpi('Je dois')).toContainText(nb('4 100 DH'));
});

test('prêter n’est pas dépenser', async () => {
  await go('/dettes', 'Dettes et prêts');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).nth(1).click();
  await sheet().getByLabel('Nom').fill('Prêt à Karim');
  await sheet().getByLabel('Qui te doit cet argent ?').fill('Karim');
  await sheet().getByLabel('Montant', { exact: true }).fill('700');
  await sheet().getByRole('button', { name: 'Enregistrer' }).click();
  await toast('Prêt enregistré');
  await go('/', 'Tableau de bord');
  await expect(kpi('On me doit')).toContainText(nb('700 DH'));
  await expect(kpi('Dépenses')).toContainText(nb('150 DH'));
  await expect(kpi('Patrimoine net')).toContainText(nb('17 850 DH'));
});

test('échéance planifiée : confirmée une seule fois, à la demande', async () => {
  await go('/calendrier', 'Calendrier');
  await page.getByRole('button', { name: 'Planifier' }).click();
  await sheet().getByLabel('Montant').fill('250');
  await sheet().getByLabel('Nom').fill('Internet');
  await sheet().getByRole('button', { name: 'Planifier' }).click();
  await toast('Opération planifiée');
  const before = sql('select count(*) from transactions');
  await page.getByRole('button', { name: /Internet.*Prévu/ }).click();
  await sheet().getByRole('button', { name: "Oui, c'est fait" }).click();
  await toast('Opération enregistrée');
  await expect(page.getByRole('button', { name: /Internet.*Fait/ })).toBeVisible();
  expect(Number(sql('select count(*) from transactions'))).toBe(Number(before) + 1);
});

test('daret : cotiser, recevoir la cagnotte, continuer à cotiser', async () => {
  const balance = Number(sql("select account_balance(id) from accounts where name = 'Banque'"));
  await go('/darets', 'Darets');
  await page.getByRole('button', { name: 'Ajouter ma daret' }).click();
  await sheet().getByLabel('Nom', { exact: true }).fill('Daret du travail');
  await sheet().getByLabel('Ma cotisation à chaque tour').fill('1000');
  await expect(sheet().getByText(nb('Cagnotte : 10 000 DH à chaque tour.'))).toBeVisible();
  await sheet().getByLabel('Mon tour de recevoir').selectOption('1');
  await sheet().getByRole('button', { name: 'Créer la daret' }).click();
  await toast('Daret créée');
  expect(Number(sql("select account_balance(id) from accounts where name = 'Banque'"))).toBe(balance);
  await page.getByRole('link', { name: /Daret du travail/ }).click();
  await page.getByRole('button', { name: "J'ai payé le tour 1" }).click();
  await sheet().getByLabel('Compte').selectOption({ label: 'Banque' });
  await sheet().getByRole('button', { name: "Oui, c'est fait" }).click();
  await toast('Opération enregistrée');
  await expect(page.getByText('Le groupe te doit')).toBeVisible();
  await page.getByRole('button', { name: "J'ai reçu la cagnotte" }).click();
  await sheet().getByLabel('Compte').selectOption({ label: 'Banque' });
  await sheet().getByRole('button', { name: "Oui, je l'ai reçu" }).click();
  await expect(page.getByText('Tu dois encore cotiser', { exact: true })).toBeVisible();
  await seesMoney(page, '9 000 DH');
  expect(Number(sql("select account_balance(id) from accounts where name = 'Banque'"))).toBe(balance + 9000);
  await go('/', 'Tableau de bord');
  await expect(kpi('Revenus')).toContainText(nb('8 000 DH'));
  await expect(kpi('Je dois')).toContainText(nb('Dont darets : 9 000 DH'));
  await expect(kpi('Patrimoine net')).toContainText(nb('17 600 DH')); // 17 850 − 250 d'internet : la daret ne change rien
  // Une seconde daret, déjà commencée
  await go('/darets', 'Darets');
  await page.getByRole('button', { name: 'Nouvelle daret' }).click();
  await sheet().getByLabel('Nom', { exact: true }).fill('Daret famille');
  await sheet().getByLabel('Ma cotisation à chaque tour').fill('500');
  await sheet().getByLabel('Nombre de personnes').fill('4');
  await sheet().getByText('Cette daret a déjà commencé').click();
  await sheet().getByLabel('Nombre de tours déjà payés').fill('2');
  await sheet().getByRole('button', { name: 'Créer la daret' }).click();
  await toast('Daret créée');
  await expect(page.getByText('2 tours payés sur 4')).toBeVisible();
  await expect(page.getByText('1 tour payé sur 10')).toBeVisible();
});

test('rappels : charge fixe en un toucher, appareil inscrit, délai enregistré', async () => {
  // Chromium sans interface n'a pas de service de notifications : on simule seulement la réponse du navigateur.
  await page.addInitScript(() => {
    let active = false;
    const key = (n: number, c: string) => c.repeat(n);
    const fake = { endpoint: 'https://push.example.test/appareil', toJSON: () => ({ endpoint: 'https://push.example.test/appareil', keys: { p256dh: key(87, 'A'), auth: key(22, 'B') } }), unsubscribe: async () => { active = false; return true; } };
    Object.defineProperty(Notification, 'permission', { get: () => (active ? 'granted' : 'default') });
    Notification.requestPermission = async () => 'granted';
    PushManager.prototype.getSubscription = async () => (active ? (fake as unknown as PushSubscription) : null);
    PushManager.prototype.subscribe = async () => { active = true; return fake as unknown as PushSubscription; };
  });
  await go('/calendrier', 'Calendrier');
  await page.getByRole('button', { name: 'Activer les rappels' }).click();
  await expect(page.getByRole('alert')).toContainText('pas encore configurés');
  sql("insert into private.push_config (function_url, app_url, request_key, vapid_public) values ('https://example.test', 'https://example.test', 'x', 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM')");
  await page.getByRole('button', { name: 'Activer les rappels' }).click();
  await toast('Rappels activés sur cet appareil');
  expect(sql('select count(*) from push_subscriptions')).toBe('1');
  await page.getByRole('button', { name: 'Planifier' }).click();
  await sheet().getByRole('button', { name: 'Salle de sport' }).click();
  await sheet().getByLabel('Montant').fill('250');
  await sheet().getByLabel('Me rappeler').selectOption('3');
  await sheet().getByRole('button', { name: 'Planifier' }).click();
  await toast('Opération planifiée');
  expect(sql("select r.reminder_days || c.name from recurring_transactions r join categories c on c.id = r.category_id where r.name = 'Salle de sport'")).toBe('3Sport');
  await go('/reglages', 'Réglages');
  await expect(page.getByText('Notifications sur cet appareil')).toBeVisible();
});

test('relevé : période au choix, fourchette du quotidien, PDF conforme à l’aperçu', async () => {
  sql("update transactions set description = 'قفة السوق' where id = (select id from transactions where type = 'expense' and account_id is not null order by id limit 1)");
  await go('/', 'Tableau de bord');
  await page.getByRole('link', { name: 'Relevé en PDF' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Relevés' })).toBeVisible();
  const total = nb(`${Number(sql("select sum(account_balance(id)) from accounts where archived_at is null")).toLocaleString('fr-FR').replace(/\s/g, ' ')} DH`);
  await expect(page.locator('dl').first()).toContainText(total);
  await expect(page.getByText('Total à récupérer')).toBeVisible();
  await page.getByRole('button', { name: 'Indiquer ma fourchette habituelle' }).click();
  await sheet().getByLabel('Entre').fill('3000');
  await sheet().getByLabel('Et', { exact: true }).fill('1000');
  await expect(sheet().getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await sheet().getByLabel('Et', { exact: true }).fill('4000');
  await sheet().getByRole('button', { name: 'Enregistrer' }).click();
  await toast('Fourchette enregistrée');
  await expect(page.getByText(nb('Fourchette habituelle : 3 000 DH à 4 000 DH par mois.'))).toBeVisible();
  expect(sql("select daily_min || ' ' || daily_max from app_settings")).toBe('3000.00 4000.00');

  await page.getByText('Année', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^Année \d{4}$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Aperçu du PDF' }).click();
  await expect(page.getByText(/^Page 1 sur \d+$/)).toBeVisible();
  await expect(page.locator('svg text', { hasText: total }).first()).toBeVisible();
  await expect(page.locator('svg text', { hasText: 'قفة السوق' })).toBeVisible();
  const pages = await page.locator('svg[aria-label^="Page "]').count();
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le PDF' }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(/^releve-\d{4}\.pdf$/);
  const pdf = readFileSync(await file.path(), 'latin1');
  expect(pdf.startsWith('%PDF-')).toBe(true);
  expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(pages);
  await page.getByText('Joindre la liste des opérations').click();
  await expect(page.locator('svg text', { hasText: /^Les opérations/ })).toHaveCount(0);
});

test('catégories : créer, modifier, archiver', async () => {
  await go('/categories', 'Catégories');
  await page.getByRole('button', { name: 'Ajouter une sous-catégorie à Alimentation' }).click();
  await sheet().getByLabel('Nom').fill('Boulangerie');
  await sheet().getByRole('button', { name: 'Enregistrer' }).click();
  await toast('Catégorie enregistrée');
  await page.getByRole('button', { name: 'Boulangerie' }).click();
  await sheet().getByRole('button', { name: 'Supprimer' }).click();
  await sheet().getByRole('button', { name: 'Supprimer' }).click();
  await toast('Catégorie supprimée');
  await page.getByRole('button', { name: 'Courses' }).click();
  await expect(sheet().getByRole('button', { name: 'Supprimer' })).toHaveCount(0); // utilisée : archivage seulement
  await sheet().getByText('Archivée', { exact: true }).click();
  await sheet().getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('heading', { name: 'Archivées' })).toBeVisible();
});

test('tous les écrans s’ouvrent sans erreur ni débordement', async () => {
  for (const [path, title] of [['/', 'Tableau de bord'], ['/revenus', 'Revenus'], ['/plus', 'Plus'], ['/releves', 'Relevés'], ['/releves?type=annee&vue=pdf', 'Relevés'], ['/analyses', 'Analyses'], ['/analyses?vue=epargne', 'Analyses'], ['/analyses?vue=patrimoine', 'Analyses'], ['/analyses?vue=previsions', 'Analyses'], ['/analyses?vue=sante', 'Analyses'], ['/reglages', 'Réglages'], ['/comptes', 'Comptes'], ['/darets', 'Darets'], ['/calendrier', 'Calendrier']] as const) {
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await go(path, title);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} à ${width}px`).toBeLessThanOrEqual(0);
    }
  }
  await page.setViewportSize({ width: 412, height: 839 });
  expect(problems).toEqual([]);
});

test('export CSV et sauvegarde : effacer puis restaurer à l’identique', async () => {
  const fingerprint = () => sql("select md5(string_agg(x, '|')) from (select t::text x from (select id, type, amount, date, account_id, category_id, loan_id, daret_id, recurring_id, is_unexpected from transactions order by id) t union all select p::text from (select id, principal, interest from loan_payments order by id) p union all select o::text from (select id, status, transaction_id from recurring_occurrences order by id) o union all select d::text from (select id, name, contribution, members, my_turn, opening_rounds from darets order by id) d union all select r::text from (select id, name, daret_id, reminder_days from recurring_transactions order by id) r union all select b::text from (select category_id, month, amount from budgets order by month) b) s");
  const original = fingerprint();
  await go('/reglages', 'Réglages');
  const csv = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter les opérations/ }).click();
  expect(readFileSync(await (await csv).path(), 'utf8')).toContain('Dépense;100,00;MAD;Banque;;Alimentation;Courses');
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger une sauvegarde' }).click();
  const file = await (await saved).path();
  await page.getByRole('button', { name: 'Effacer toutes mes données' }).click();
  await sheet().getByLabel(/Écris EFFACER/).fill('EFFACER');
  await sheet().getByRole('button', { name: 'Tout effacer' }).click();
  await toast('Données effacées');
  expect(sql('select count(*) from transactions')).toBe('0');
  await page.getByLabel('Fichier de sauvegarde').setInputFiles({ name: 'sauvegarde.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await sheet().getByLabel(/Écris RESTAURER/).fill('RESTAURER');
  await sheet().getByRole('button', { name: 'Remplacer mes données' }).click();
  await toast('Sauvegarde restaurée');
  expect(fingerprint()).toBe(original);
});

test('aucune donnée financière dans le navigateur, même avec le mode application installée', async () => {
  await go('/', 'Tableau de bord');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const stored = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const key of await caches.keys()) for (const r of await (await caches.open(key)).keys()) urls.push(r.url);
    return { urls, local: Object.keys(localStorage), session: Object.keys(sessionStorage), databases: (await indexedDB.databases()).length };
  });
  expect(stored.urls.length).toBeGreaterThan(10);
  expect(stored.urls.every((u) => u.startsWith('http://127.0.0.1:4173/'))).toBe(true);
  expect(stored.local.every((k) => k.startsWith('sb-') || k === 'pfm-theme')).toBe(true);
  expect(stored).toMatchObject({ session: [], databases: 0 });
});

test('hors connexion : l’application prévient et n’enregistre rien', async () => {
  await context.setOffline(true);
  await expect(page.getByText('Hors connexion')).toBeVisible();
  await page.getByRole('button', { name: 'Ajouter une opération' }).click();
  await sheet().getByLabel('Montant').fill('1');
  await sheet().getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Rien n’a été enregistré');
  await context.setOffline(false);
  await page.keyboard.press('Escape');
});

test('double authentification : exigée à la connexion et par la base', async () => {
  await go('/reglages', 'Réglages');
  await page.getByRole('button', { name: 'Activer', exact: true }).click();
  const secret = (await sheet().locator('code').textContent())!;
  await sheet().getByLabel('Code à 6 chiffres').fill(totp(secret));
  await sheet().getByRole('button', { name: 'Vérifier et activer' }).click();
  await toast('Double authentification activée');
  await go('/plus', 'Plus');
  await page.getByRole('button', { name: 'Se déconnecter' }).last().click();
  await login(page);
  await expect(page.getByRole('heading', { name: 'Code de vérification' })).toBeVisible();
  // Mot de passe valide mais code non saisi : l'API elle-même ne renvoie rien.
  const rows = await page.evaluate(async () => {
    const session = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('sb-'))!)!) as { access_token: string };
    const r = await fetch('http://127.0.0.1:54321/rest/v1/transactions?select=id', { headers: { apikey: 'x', Authorization: `Bearer ${session.access_token}` } });
    return (await r.json()) as unknown[];
  });
  expect(rows).toEqual([]);
  await page.getByLabel('Code à 6 chiffres').fill(totp(secret, Date.now() + 30_000));
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
  await go('/reglages', 'Réglages');
  await page.getByRole('button', { name: 'Désactiver', exact: true }).click();
  await sheet().getByRole('button', { name: 'Désactiver' }).click();
  await toast('Double authentification désactivée');
});

test('mot de passe oublié : le lien mène à un nouveau mot de passe', async () => {
  await go('/plus', 'Plus');
  await page.getByRole('button', { name: 'Se déconnecter' }).last().click();
  await page.getByRole('button', { name: 'Mot de passe oublié' }).click();
  await page.getByLabel('E-mail').fill(OWNER.email);
  const sent = Date.now();
  await page.getByRole('button', { name: 'Envoyer le lien' }).click();
  await expect(page.getByRole('heading', { name: 'Regarde tes e-mails' })).toBeVisible();
  await page.goto(await mailLink(OWNER.email, sent));
  await page.getByLabel('Nouveau mot de passe').fill('une autre phrase bien longue');
  await page.getByRole('button', { name: /Enregistrer et ouvrir/ }).click();
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
  await go('/plus', 'Plus');
  await page.getByRole('button', { name: 'Se déconnecter' }).last().click();
  await login(page);
  await expect(page.getByRole('alert')).toContainText('incorrect');
  await login(page, 'une autre phrase bien longue');
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
});

test('suppression du compte : plus rien ne reste', async () => {
  await go('/reglages', 'Réglages');
  await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
  await sheet().getByLabel(/Écris SUPPRIMER/).fill('SUPPRIMER');
  await sheet().getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
  expect(sql('select (select count(*) from auth.users) + (select count(*) from transactions) + (select count(*) from accounts)')).toBe('0');
  expect(problems).toEqual([]);
});
