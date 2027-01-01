'use strict';
/* Lit Intervals.icu, garde la dernière réponse sur l'appareil et redessine la page. */
const API = 'https://intervals.icu/api/v1/';
const CLE = 'forme-sante.cle', COPIE = 'forme-sante.donnees', PERIODE = 'forme-sante.periode';
const JOURS = 180, FRAICHEUR = 60 * 60 * 1000;
const $ = (id) => document.getElementById(id);
const stock = {
  lire(k) { try { return localStorage.getItem(k); } catch { return null; } },
  ecrire(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  oter(k) { try { localStorage.removeItem(k); } catch { /* rien à retirer */ } }
};
const jourLocal = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const plage = () => { const n = new Date(); return {newest: jourLocal(n), oldest: jourLocal(new Date(n.getFullYear(), n.getMonth(), n.getDate() - JOURS + 1))}; };

const dash = (() => {
  const params = {period: [30, 90, 180].includes(+stock.lire(PERIODE)) ? +stock.lire(PERIODE) : 90, ...plage()};
  let sources = null, memo = new Map();
  const calculs = {}, dessins = {}, ecoutes = [], distants = {}, lus = new Map();
  const data = (id) => {
    if (!sources) return {status: 'loading', data: calculs[id] ? null : []};
    if (id in sources) return {status: 'ok', data: sources[id]};
    if (id in distants) return distant(id);
    if (!memo.has(id)) {
      const c = calculs[id];
      const entrees = c.inputs.map(data), bloque = entrees.find((r) => r.status !== 'ok');
      if (bloque) return {status: bloque.status, data: null};
      try { memo.set(id, {status: 'ok', data: c.fn(...entrees.map((r) => r.data))}); }
      catch (e) { console.error('Calcul ' + id, e); memo.set(id, {status: 'error', data: null}); }
    }
    return memo.get(id);
  };
  /* Données lues à la demande pour la séance choisie, gardées en mémoire seulement. */
  const distant = (id) => {
    const cle = id + ' ' + params.seance;
    if (!params.seance) return {status: 'loading', data: null};
    if (!lus.has(cle)) {
      lus.set(cle, {status: 'loading', data: null});
      const fini = (r) => { lus.set(cle, r); memo = new Map(); rendre(); };
      distants[id](params.seance).then((data) => fini({status: 'ok', data}), (e) => { console.error(e); fini({status: 'error', data: null}); });
    }
    return lus.get(cle);
  };
  const dessiner = (nom) => document.querySelectorAll('[data-draw="' + nom + '"]').forEach((el) => { if (!el.closest('[hidden]')) dessins[nom](el); });
  const rendre = () => { if ($('app').hidden) return; ecoutes.forEach((f) => f()); Object.keys(dessins).forEach(dessiner); };
  let largeur = 0;
  new ResizeObserver(() => { const l = $('app').clientWidth; if (l && l !== largeur) { largeur = l; rendre(); } }).observe($('app'));
  return {
    colors: ['var(--c0)', 'var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)'], data,
    params: () => ({...params}),
    setParams(o) { if (o.seance) for (const [k, v] of lus) if (v.status === 'error') lus.delete(k); Object.assign(params, o); if (o.period) stock.ecrire(PERIODE, o.period); memo = new Map(); rendre(); },
    calc(id, c) { calculs[id] = c; },
    draw(nom, fn) { if (fn) dessins[nom] = fn; else dessiner(nom); },
    onData(fn) { ecoutes.push(fn); },
    distant(id, fn) { distants[id] = fn; },
    charger(s, jours) { sources = s; Object.assign(params, jours); memo = new Map(); rendre(); },
    vider() { sources = null; memo = new Map(); lus.clear(); delete params.seance; }
  };
})();

/* Réponses d'Intervals -> lignes utilisées par app.js */
const convertir = ({bienetre, activites, sports}) => {
  const j = bienetre.slice().sort((a, b) => a.id < b.id ? -1 : 1), n = (v) => v ?? null;
  return {
    sante_jour: j.map((r) => ({date: r.id, sleep_minutes: r.sleepSecs ? Math.round(r.sleepSecs / 60) : null, hrv: n(r.hrv), resting_hr: n(r.restingHR), steps: n(r.steps)})),
    charge_jour: j.filter((r) => r.ctl != null && r.atl != null).map((r) => { const ctl = Math.round(r.ctl), atl = Math.round(r.atl); return {date: r.id, ctl, atl, form: ctl - atl, ramp_rate: r.rampRate == null ? null : Math.round(r.rampRate * 10) / 10}; }),
    activites: activites.filter((a) => a.start_date_local).map((a) => ({id: String(a.id), start_local: a.start_date_local, type: n(a.type), name: n(a.name), duration_minutes: a.moving_time == null ? null : Math.round(a.moving_time / 60), distance_m: n(a.distance), avg_speed_mps: n(a.average_speed), avg_hr: n(a.average_heartrate), load: n(a.icu_training_load), source: n(a.source)})),
    reglages: sports.flatMap((s) => (s.types || []).map((t) => ({type: t, lthr: n(s.lthr), max_hr: n(s.max_hr), facile: s.hr_zones ? n(s.hr_zones[1]) : null})))
  };
};
/* On ne garde sur l'appareil que les champs affichés. */
const garder = (o, cles) => Object.fromEntries(cles.filter((k) => o[k] != null).map((k) => [k, o[k]]));
const alleger = ({bienetre, activites, sports}) => ({
  bienetre: bienetre.map((r) => garder(r, ['id', 'sleepSecs', 'hrv', 'restingHR', 'steps', 'ctl', 'atl', 'rampRate'])),
  activites: activites.map((a) => garder(a, ['id', 'start_date_local', 'type', 'name', 'moving_time', 'distance', 'average_speed', 'average_heartrate', 'icu_training_load', 'source'])),
  sports: sports.map((s) => garder(s, ['types', 'lthr', 'max_hr', 'hr_zones']))
});

class Refus extends Error {}
const lire = async (cle, chemin) => {
  const r = await fetch(API + chemin, {headers: {Authorization: 'Basic ' + btoa('API_KEY:' + cle)}, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(30000)});
  if (r.status === 401 || r.status === 403) throw new Refus();
  if (!r.ok) throw new Error('Intervals a répondu ' + r.status);
  return r.json();
};
const telecharger = async (cle) => {
  const jours = plage(), q = '?oldest=' + jours.oldest + '&newest=' + jours.newest;
  const [bienetre, activites, sports] = await Promise.all([lire(cle, 'athlete/0/wellness' + q), lire(cle, 'athlete/0/activities' + q + 'T23:59:59'), lire(cle, 'athlete/0/sport-settings')]);
  if (![bienetre, activites, sports].every(Array.isArray)) throw new Error('Réponse inattendue');
  return {quand: Date.now(), jours, ...alleger({bienetre, activites, sports})};
};

/* Détail d'une séance */
const moyenne = (v) => { const b = v.filter((x) => x != null); return b.length ? b.reduce((a, x) => a + x, 0) / b.length : null; };
const lireDetail = async (id) => {
  const d = await lire(stock.lire(CLE), 'activity/' + encodeURIComponent(id) + '?intervals=true'), n = (v) => v ?? null;
  return {
    resume: {id: String(d.id), duree_min: d.moving_time == null ? null : d.moving_time / 60, distance_m: n(d.distance), vitesse: n(d.average_speed), fc_moy: n(d.average_heartrate), fc_max: n(d.max_heartrate), dplus: n(d.total_elevation_gain), calories: n(d.calories), charge: n(d.icu_training_load), description: n(d.description), enregistre: !!(d.stream_types && d.stream_types.length), zones: (d.icu_hr_zone_times || []).map((s) => s / 60)},
    tours: (d.icu_intervals || []).map((t) => ({duree_s: n(t.moving_time ?? t.elapsed_time), distance_m: n(t.distance), vitesse: n(t.average_speed), fc: n(t.average_heartrate)}))
  };
};
const lireCourbe = async (id) => {
  const f = await lire(stock.lire(CLE), 'activity/' + encodeURIComponent(id) + '/streams.json?types=time,heartrate,velocity_smooth,altitude');
  const s = Object.fromEntries(f.map((x) => [x.type, x.data])), t = s.time; if (!t || !t.length) throw new Error('Pas d’enregistrement');
  const pas = Math.max(1, Math.ceil(t.length / 300)), lignes = [];
  for (let i = 0; i < t.length; i += pas) { const m = (k) => s[k] ? moyenne(s[k].slice(i, i + pas)) : null; lignes.push({seance: String(id), temps_s: t[i], hr: m('heartrate'), speed: m('velocity_smooth'), alt: m('altitude')}); }
  return lignes;
};
const exempleDetail = async (id) => {
  const a = dash.data('activites').data.find((x) => x.id === id), m = a.duration_minutes, parts = [0.15, 0.4, 0.2, 0.15, 0.07, 0.03, 0];
  return {resume: {id, duree_min: m, distance_m: a.distance_m, vitesse: a.avg_speed_mps, fc_moy: a.avg_hr, fc_max: a.avg_hr + 21, dplus: 85, calories: m * 11, charge: a.load, description: 'Séance inventée pour l’exemple.', enregistre: true, zones: parts.map((p) => p * m)}, tours: a.avg_speed_mps ? [0.95, 1, 1.04, 0.98].map((k) => ({duree_s: m * 15, distance_m: a.distance_m / 4, vitesse: a.avg_speed_mps * k, fc: a.avg_hr * k})) : []};
};
const exempleCourbe = async (id) => { const a = dash.data('activites').data.find((x) => x.id === id); return Array.from({length: 200}, (_, i) => ({seance: id, temps_s: i * a.duration_minutes * 60 / 199, hr: a.avg_hr + 14 * Math.sin(i / 17) - 30 * Math.exp(-i / 9), speed: a.avg_speed_mps ? a.avg_speed_mps * (1 + 0.08 * Math.sin(i / 11)) : null, alt: 240 + 35 * Math.sin(i / 32)})); };
dash.distant('detail_seance', (id) => mode === 'exemple' ? exempleDetail(id) : lireDetail(id));
dash.distant('courbe', (id) => mode === 'exemple' ? exempleCourbe(id) : lireCourbe(id));

/* Données inventées, pour essayer l'app sans clé */
const exemple = () => {
  const jours = plage(), bienetre = [], activites = []; let g = 7; const h = () => (g = (g * 16807) % 2147483647) / 2147483647;
  const debut = new Date(); debut.setHours(12, 0, 0, 0); debut.setDate(debut.getDate() - JOURS + 1); let ctl = 32, atl = 30; const hist = [];
  const sortes = [['Run', 'Footing exemple', 48, 8200, 2.85, 149], ['Ride', 'Sortie vélo exemple', 95, 41000, 7.2, 138], ['Run', 'Fractionné exemple', 55, 10100, 3.1, 164], ['WeightTraining', 'Renforcement exemple', 30, null, null, 112]];
  for (let i = 0; i < JOURS; i++) {
    const d = new Date(debut); d.setDate(d.getDate() + i); const id = jourLocal(d); let charge = 0;
    if (i % 7 === 1 || i % 7 === 3 || i % 7 === 5 || i % 7 === 6) { const k = sortes[i % 4], f = 0.8 + h() * 0.5; charge = Math.round(k[2] * f); activites.push({id: 'ex' + i, start_date_local: id + 'T18:00:00', type: k[0], name: k[1], moving_time: Math.round(k[2] * f * 60), distance: k[3] && k[3] * f, average_speed: k[4], average_heartrate: k[5], icu_training_load: charge}); }
    ctl += (charge - ctl) / 42; atl += (charge - atl) / 7; hist.push(ctl);
    bienetre.push({id, sleepSecs: Math.round((6.6 + h() * 2) * 3600), hrv: Math.round(56 + h() * 14), restingHR: Math.round(48 + h() * 5), steps: Math.round(5500 + h() * 9000), ctl, atl, rampRate: i > 6 ? ctl - hist[i - 7] : 0});
  }
  return {quand: Date.now(), jours, bienetre, activites, sports: [{types: ['Run', 'Ride', 'Other'], lthr: 172, hr_zones: [145, 155]}]};
};

let mode = 'accueil', dernier = 0, occupe = false, tour = 0;
const avis = (t) => { $('avis').textContent = t || ''; $('avis').hidden = !t; };
const montrer = (app) => { $('accueil').hidden = app; $('app').hidden = !app; };
const afficher = (d) => {
  dernier = d.quand; montrer(true); dash.charger(convertir(d), d.jours);
  $('maj').textContent = mode === 'exemple' ? 'Données d’exemple' : 'Mis à jour le ' + new Date(d.quand).toLocaleString('fr-FR', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});
  $('oublier').textContent = mode === 'exemple' ? 'Quitter l’exemple' : 'Retirer ma clé';
  $('actualiser').hidden = mode === 'exemple';
};
const copie = () => { try { const d = JSON.parse(stock.lire(COPIE)); return d && d.quand && d.jours && Array.isArray(d.bienetre) && Array.isArray(d.activites) && Array.isArray(d.sports) ? d : null; } catch { return null; } };
const versAccueil = (erreur) => { tour++; fermer(); if (history.state?.seance) history.replaceState(null, ''); mode = 'accueil'; stock.oter(CLE); stock.oter(COPIE); dash.vider(); avis(); montrer(false); $('cle').value = ''; $('erreur').textContent = erreur || ''; $('erreur').hidden = !erreur; };
const REFUS = 'Intervals refuse cette clé. Vérifie-la dans tes réglages, puis colle-la à nouveau.';
const actualiser = async () => {
  const cle = stock.lire(CLE); if (!cle || occupe || mode !== 'connecte') return;
  const t = tour; occupe = true; $('actualiser').disabled = true; $('actualiser').textContent = 'Mise à jour…';
  try {
    const d = await telecharger(cle); if (t !== tour) return;
    stock.ecrire(COPIE, JSON.stringify(d)); avis(); afficher(d);
  } catch (e) {
    if (t !== tour) return;
    if (e instanceof Refus) versAccueil(REFUS);
    else avis(dernier ? 'Mise à jour impossible. Tu vois les données du ' + new Date(dernier).toLocaleString('fr-FR', {day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'}) + '.' : 'Connexion à Intervals impossible. Vérifie ton réseau, puis touche Actualiser.');
  } finally { occupe = false; $('actualiser').disabled = false; $('actualiser').textContent = 'Actualiser'; }
};

const demarrer = () => {
  $('connexion').addEventListener('submit', async (ev) => {
    ev.preventDefault(); const cle = $('cle').value.trim(); if (!cle || !/^[\x21-\x7e]+$/.test(cle)) { $('erreur').textContent = REFUS; $('erreur').hidden = false; return; }
    $('erreur').hidden = true; $('valider').disabled = true; $('valider').textContent = 'Connexion…';
    try {
      const d = await telecharger(cle); const garde = stock.ecrire(CLE, cle); stock.ecrire(COPIE, JSON.stringify(d));
      $('cle').value = ''; mode = 'connecte'; avis(garde ? '' : 'Ce navigateur n’enregistre pas ta clé : il faudra la redonner à la prochaine ouverture.'); afficher(d); scrollTo(0, 0);
    } catch (e) { $('erreur').textContent = e instanceof Refus ? REFUS : 'Connexion à Intervals impossible. Vérifie ton réseau et réessaie.'; $('erreur').hidden = false; }
    finally { $('valider').disabled = false; $('valider').textContent = 'Me connecter'; }
  });
  $('exemple').addEventListener('click', () => { mode = 'exemple'; avis('Ces données sont inventées.'); afficher(exemple()); scrollTo(0, 0); });
  $('oublier').addEventListener('click', () => { versAccueil(); scrollTo(0, 0); });
  $('actualiser').addEventListener('click', actualiser);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (Date.now() - dernier > FRAICHEUR || dash.params().newest !== plage().newest)) actualiser(); });
  addEventListener('online', actualiser);
  if (history.state?.seance) history.replaceState(null, '');
  document.addEventListener('seance-ouverte', () => history.pushState({seance: true}, ''));
  document.addEventListener('seance-fermee', () => { if (history.state?.seance) history.back(); });
  addEventListener('popstate', () => fermer());
  let invite = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; $('installer').hidden = false; });
  addEventListener('appinstalled', () => { $('installer').hidden = true; });
  $('installer').addEventListener('click', async () => { if (!invite) return; invite.prompt(); await invite.userChoice; invite = null; $('installer').hidden = true; });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.error(e));
  if (stock.lire(CLE)) { mode = 'connecte'; const d = copie(); if (d) afficher(d); else { montrer(true); dash.setParams(plage()); } if (!d || Date.now() - d.quand > FRAICHEUR || d.jours.newest !== plage().newest) actualiser(); }
  else montrer(false);
};
