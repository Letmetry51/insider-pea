// Contrôle du tableau de bord comme un lecteur sur téléphone, chaque soir après le calcul : toutes les fiches ouvertes,
// panneaux dépliés ; textes illisibles (null, NaN, undefined…), débordements de l'écran, erreurs JavaScript, fiches vides ;
// onglets ; échantillon de fiches du catalogue. N'arrête jamais le calcul : écrit data/diagnostics/ui-check.json et .txt.
//
//   node euro_signal/ui_check.mjs            (après euro_signal/build.mjs ; Playwright et Chromium nécessaires)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'diagnostics');
const W = 390,
  H = 844,
  PAGES = 4;
const BAD = /\bNaN\b|\bundefined\b|\[object Object\]|\bInfinity\b|\bnull\b/;
const report = {
  date: new Date().toISOString().slice(0, 10),
  at: new Date().toISOString(),
  fiches: 0,
  catalogue: 0,
  views: 0,
  problems: [],
  jsErrors: [],
};

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch (e) {
  try {
    ({ chromium } = await import('/opt/node-tools/node_modules/playwright/index.mjs'));
  } catch (e2) {
    finish('Playwright indisponible : contrôle des fiches non fait');
  }
}

// petit serveur de fichiers (la page lit ses données en relatif)
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0].split('#')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const URL0 = 'http://localhost:' + server.address().port + '/euro-signal.html';

const main = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'euro-signal.json'), 'utf8'));
const isins = Object.keys(main.inst || {});
// Chrome déjà installé sur les machines de GitHub (ES_CHROME_CHANNEL=chrome) : pas de téléchargement de Chromium chaque soir
let browser;
try {
  browser = await chromium.launch(process.env.ES_CHROME_CHANNEL ? { channel: process.env.ES_CHROME_CHANNEL } : {});
} catch (e) {
  try {
    browser = await chromium.launch();
  } catch (e2) {
    finish('navigateur indisponible : contrôle des fiches non fait (' + String(e2.message || e2).split('\n')[0] + ')');
  }
}
const problem = (kind, where, detail) => {
  if (report.problems.length < 400) report.problems.push({ kind, where, detail: String(detail || '').slice(0, 160) });
};
const jsErr = (where, m) => {
  if (report.jsErrors.length < 100) report.jsErrors.push({ where, message: String(m).slice(0, 200) });
};

// page prête : données chargées, plus de message d'attente (au lieu d'attentes fixes : environ 1 min 30 de moins chaque soir)
const ready = (p) =>
  p
    .waitForFunction(
      () => window.__ES_STATE && window.__ES_STATE.mode !== 'chargement' && !window.__ES_STATE.busy,
      null,
      {
        timeout: 20000,
      }
    )
    .catch(() => {});
async function newPage() {
  const p = await browser.newPage({ viewport: { width: W, height: H } });
  p.on('pageerror', (e) => jsErr(p.__where || 'page', e.message));
  p.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon|sw\.js|service worker/i.test(m.text()))
      jsErr(p.__where || 'page', m.text());
  });
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await p.goto(URL0);
  await ready(p);
  return p;
}
async function inspect(p, where) {
  return p.evaluate(() => {
    document.querySelectorAll('details').forEach((d) => {
      d.open = true;
    });
    // texte de la page, sans le rapport du contrôle précédent (il cite les textes fautifs : sinon il se relirait chaque soir)
    // ni les descriptions d'activité Yahoo en anglais (lang="en"), où ces mots sont parfois des noms de produits (« Elekta Infinity »)
    let t = document.body.innerText;
    document.querySelectorAll('[data-nocheck], [lang="en"]').forEach((e) => {
      const x = e.innerText;
      if (x) t = t.split(x).join(' ');
    });
    // chaque graphique de cours doit montrer au moins un support et une résistance (pas les barres de volume de la page
    // société : le 05/11/2026, elles ont été comptées comme 68 graphiques sans niveaux)
    const noLevels = [...document.querySelectorAll('svg.chart:not(.vbars)')].filter((g) => {
      const tx = [...g.querySelectorAll('text')].map((x) => x.textContent).join(' ');
      return (
        !(g.querySelector('.lv-sup') || /support/i.test(tx)) || !(g.querySelector('.lv-res') || /résistance/i.test(tx))
      );
    }).length;
    return {
      t,
      sw: document.documentElement.scrollWidth,
      title: (document.querySelector('.fhead h2') || {}).textContent || '',
      noLevels,
      recent: /Cotation trop récente/.test(t),
    };
  });
}
function judge(r, where, needTitle) {
  const m = r.t.match(BAD);
  if (m) problem('texte illisible', where, r.t.slice(Math.max(0, m.index - 70), m.index + 30).replace(/\s+/g, ' '));
  if (r.sw > W + 2) problem("débordement de l'écran", where, r.sw + ' px pour ' + W);
  if (needTitle && !r.title) problem('fiche vide', where, '');
  if (r.noLevels && !r.recent) problem('graphique sans support ou résistance', where, r.noLevels + ' graphique(s)');
  if (/Fiche indisponible|HTTP \d{3}/.test(r.t))
    problem('fiche indisponible', where, (r.t.match(/[^\n]*(Fiche indisponible|HTTP \d{3})[^\n]*/) || [''])[0]);
}

// 1. toutes les fiches, sur plusieurs onglets de navigateur en parallèle
process.on('unhandledRejection', (e) => {
  problem('contrôle interrompu', 'script', e && e.message);
  finish('Contrôle interrompu : ' + ((e && e.message) || e));
});
const queue = isins.slice();
await Promise.all(
  Array.from({ length: PAGES }, async () => {
    const p = await newPage();
    while (queue.length) {
      const i = queue.shift();
      p.__where = i;
      await p.evaluate((i) => {
        location.hash = '#' + i;
      }, i);
      try {
        // fiche demandée affichée (et non la précédente, encore à l'écran juste après le changement d'adresse) et chargée
        await p.waitForFunction(
          (i) =>
            window.__ES_STATE &&
            window.__ES_STATE.sel === i &&
            document.querySelector('.fhead') &&
            !/Chargement (des cours|de la fiche)/.test(document.body.innerText),
          i,
          { timeout: 6000 }
        );
      } catch (e) {
        /* jugé quand même */
      }
      judge(await inspect(p, i), i + ' ' + ((main.inst[i] || {}).name || ''), true);
      report.fiches++;
    }
    await p.close();
  })
);

// 2. onglets et quelques fiches du catalogue (par la recherche, comme un lecteur)
{
  const p = await newPage();
  // chaque onglet doit montrer son contenu (une erreur rattrapée par la page laisserait sinon un onglet vide sans bruit)
  const EXPECT = {
    semaine: '#semaine',
    classement: 'tr.rowlink',
    alertes: 'h2',
    aide: '#logique',
  };
  for (const v of ['semaine', 'classement', 'alertes', 'aide']) {
    p.__where = 'onglet ' + v;
    await p.goto(URL0);
    await ready(p);
    try {
      const b = p.locator(`nav [data-v="${v}"]`).first();
      if (await b.count()) {
        await b.click({ timeout: 5000 });
        await p.waitForSelector(EXPECT[v], { timeout: 8000 }).catch(() => {});
      }
      if (!(await p.locator(EXPECT[v]).count()))
        problem('onglet sans contenu', v, 'élément attendu absent : ' + EXPECT[v]);
      judge(await inspect(p, 'onglet ' + v), 'onglet ' + v, false);
      report.views++;
      // polices un peu plus larges (celles du téléphone, chargées depuis Google, varient selon les appareils) : pas de débordement
      await p.addStyleTag({ content: '*{letter-spacing:.05em !important}' });
      await p.waitForTimeout(200);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth);
      if (sw > W + 2) problem('débordement avec une police plus large', 'onglet ' + v, sw + ' px pour ' + W);
    } catch (e) {
      problem('onglet impossible à ouvrir', v, e.message.split('\n')[0]);
    }
  }
  // fiches ouvertes depuis le classement tendance + comptes (l'ancien classement « dirigeants » a été retiré de l'écran le 17/10/2026)
  const rk = (main.rank && main.rank.rows) || [];
  if (main.rank && !rk.filter((r) => !r.out.length).length)
    problem('classement vide', 'classement tendance + comptes', 'aucune société classée');
  for (const r of rk.filter((x) => !x.out.length).slice(0, 30)) {
    p.__where = 'classement ' + r.key;
    try {
      await p.evaluate(
        (h) => {
          location.hash = h;
        },
        r.isin ? '#' + r.isin : '#co=' + encodeURIComponent(r.sym)
      );
      try {
        await p.waitForFunction(
          () => document.querySelector('.fhead') && !/Chargement( de la fiche)?…/.test(document.body.innerText),
          null,
          { timeout: 6000 }
        );
      } catch (e) {}
      const res = await inspect(p, 'classement ' + r.key);
      judge(res, 'classement ' + r.key + ' ' + (r.name || ''), true);
      if (!(await p.locator('.rcard').count()))
        problem('fiche sans note du classement', r.key + ' ' + (r.name || ''), '');
      report.ranked = (report.ranked || 0) + 1;
    } catch (e) {
      problem('classement : fiche impossible à ouvrir', r.key, e.message.split('\n')[0]);
    }
  }
  await p.evaluate(() => {
    location.hash = '';
  });
  let rows = [];
  try {
    rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'societes-index.json'), 'utf8')).rows || [];
  } catch (e) {
    problem('catalogue illisible', 'societes-index.json', e.message);
  }
  const sample = rows.filter((_, k) => k % Math.max(1, Math.floor(rows.length / 40)) === 0).slice(0, 40);
  await p.goto(URL0);
  await ready(p);
  for (const r of sample) {
    p.__where = 'catalogue ' + r[0];
    try {
      // recherche du Classement (l'onglet Secteurs et sa recherche sont retirés depuis le 15/12/2026) : la société sort comme
      // ligne du classement ou comme société du catalogue ; une société suivie (dossier Euro Signal) a sa fiche, vérifiée plus haut,
      // et sa page du catalogue est alors ouverte par l'adresse
      await p.locator('nav [data-v="classement"]').first().click({ timeout: 5000 });
      await p.waitForSelector('#r-q', { state: 'attached', timeout: 8000 });
      // la recherche est dans le pli « Toutes les sociétés » : ouvert comme le ferait un lecteur
      await p.evaluate(() => {
        for (let n = document.querySelector('#r-q'); n; n = n.parentElement) if (n.tagName === 'DETAILS') n.open = true;
      });
      await p.fill('#r-q', r[0], { timeout: 5000 });
      await p
        .waitForSelector(`[data-a="secCo"][data-v="${r[0]}"], tr.rowlink[data-a="open"]`, { timeout: 4000 })
        .catch(() => {});
      const btn = p.locator(`[data-a="secCo"][data-v="${r[0]}"]`).first();
      if (await btn.count()) await btn.click({ timeout: 5000 });
      else if (await p.locator('tr.rowlink[data-a="open"]').count())
        await p.evaluate(
          (h) => {
            location.hash = h;
          },
          '#co=' + encodeURIComponent(r[0])
        );
      else {
        problem('catalogue : société introuvable par la recherche', r[0], r[1]);
        continue;
      }
      try {
        await p.waitForFunction(() => !/Chargement de la fiche/.test(document.body.innerText), null, { timeout: 6000 });
      } catch (e) {}
      judge(await inspect(p, 'catalogue ' + r[0]), 'catalogue ' + r[0] + ' ' + (r[1] || ''), false);
      report.catalogue++;
    } catch (e) {
      problem('catalogue : fiche impossible à ouvrir', r[0] + ' ' + (r[1] || ''), e.message.split('\n')[0]);
      if (report.problems.filter((x) => x.kind === 'catalogue : fiche impossible à ouvrir').length >= 5) break;
    }
  }
  await p.close();
}
// 📲 bouton « Installer l'application » de l'email du lundi (euro-signal.html?installer=1) : aide visible, dans l'écran, adresse
// rendue propre (le raccourci de l'écran d'accueil ouvre la page simple)
{
  const p = await browser.newPage({ viewport: { width: W, height: H } });
  p.__where = 'installation';
  p.on('pageerror', (e) => jsErr('installation', e.message));
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  try {
    await p.goto(URL0.split('#')[0] + (URL0.indexOf('?') < 0 ? '?' : '&') + 'installer=1');
    await p.waitForSelector('#install:not([hidden])', { timeout: 15000 });
    const box = await p.locator('#install').boundingBox();
    if (!box || box.x < 0 || box.x + box.width > W + 1)
      problem("aide à l'installation hors de l'écran", 'installation', JSON.stringify(box));
    if (/installer=1/.test(p.url()))
      problem("adresse non nettoyée après l'aide à l'installation", 'installation', p.url());
    report.install = (await p.textContent('#install')).trim().slice(0, 60);
  } catch (e) {
    problem("aide à l'installation absente (bouton de l'email du lundi)", 'installation', e.message.split('\n')[0]);
  }
  await p.close();
}
await browser.close();
server.close();
finish();

function finish(note) {
  if (note) report.note = note;
  const by = {};
  report.problems.forEach((x) => {
    by[x.kind] = (by[x.kind] || 0) + 1;
  });
  report.summary = by;
  const L = [
    'Contrôle du tableau de bord du ' + report.date + ' (téléphone ' + W + ' px, panneaux dépliés)',
    '',
    (note ? note + '\n' : '') +
      report.fiches +
      ' fiches, ' +
      (report.ranked || 0) +
      ' fiches du classement, ' +
      report.catalogue +
      ' fiches du catalogue, ' +
      report.views +
      ' onglets ouverts',
    report.problems.length + " problème(s) d'affichage, " + report.jsErrors.length + ' erreur(s) JavaScript',
    '',
  ];
  Object.entries(by).forEach(([k, n]) => L.push('  ' + k + ' : ' + n));
  report.problems
    .slice(0, 60)
    .forEach((x) => L.push('- ' + x.kind + ' · ' + x.where + (x.detail ? ' · ' + x.detail : '')));
  report.jsErrors.slice(0, 20).forEach((x) => L.push('- erreur JavaScript · ' + x.where + ' · ' + x.message));
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'ui-check.json'), JSON.stringify(report));
  fs.writeFileSync(path.join(OUT, 'ui-check.txt'), L.join('\n') + '\n');
  console.log(L.slice(0, 30).join('\n'));
  process.exit(0);
}
