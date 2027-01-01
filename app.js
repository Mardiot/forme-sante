'use strict';
/* Calculs et affichage. Les sources (sante_jour, charge_jour, activites, reglages) viennent de moteur.js. */
dash.calc('tendances', {title: 'Santé : valeurs et moyennes 7 jours', description: 'Valeur du jour et moyenne glissante sur 7 jours (au moins 3 valeurs).', inputs: ['sante_jour'], fn: (sante) => {
  const from = Date.parse(dash.params().newest) - (dash.params().period - 1) * 864e5;
  const src = {sleep: (r) => r.sleep_minutes == null ? null : r.sleep_minutes / 60, hrv: (r) => r.hrv ?? null, rhr: (r) => r.resting_hr ?? null, steps: (r) => r.steps ?? null};
  return sante.map((r, i) => {
    const o = {date: r.date};
    for (const k in src) {
      const w = sante.slice(Math.max(0, i - 6), i + 1).filter((x) => Date.parse(r.date) - Date.parse(x.date) < 7 * 864e5).map(src[k]).filter((v) => v != null);
      o[k] = src[k](r);
      o[k + '7'] = w.length >= 3 ? w.reduce((a, b) => a + b, 0) / w.length : null;
    }
    return o;
  }).filter((r) => Date.parse(r.date) >= from);
}});
dash.calc('derniers', {title: 'Santé : dernières valeurs', description: 'Dernière valeur connue de chaque mesure.', inputs: ['sante_jour'], fn: (sante) => {
  const hm = (m) => Math.floor(m / 60) + ' h ' + String(Math.round(m % 60)).padStart(2, '0');
  return [['sleep', 'sleep_minutes', hm], ['hrv', 'hrv', (v) => v + ' ms'], ['rhr', 'resting_hr', (v) => v + ' bpm'], ['steps', 'steps', (v) => v.toLocaleString('fr-FR')]].flatMap(([id, k, f]) => {
    const r = sante.filter((x) => x[k] != null).at(-1);
    return r ? [{id, valeur: r[k], affichage: f(r[k]), date: r.date === dash.params().newest ? 'Aujourd’hui' : new Date(r.date).toLocaleDateString('fr-FR', {timeZone: 'UTC', day: 'numeric', month: 'long'})}] : [];
  });
}});
dash.calc('reperes', {title: 'Mes signaux', description: 'Moyenne des 7 derniers jours contre les 90 jours précédents, et dernière valeur de forme et de progression.', inputs: ['sante_jour', 'charge_jour'], fn: (sante, charge) => {
  const end = Date.parse(dash.params().newest);
  const mean = (k, a, b) => {
    const v = sante.filter((r) => { const j = (end - Date.parse(r.date)) / 864e5; return j >= a && j < b && r[k] != null; }).map((r) => r[k]);
    return v.length >= 4 ? v.reduce((x, y) => x + y, 0) / v.length : null;
  };
  const nb = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d).replace('.', ',');
  const mots = {fc: ['normal', 'élevé'], vfc: ['normale', 'en baisse'], som: ['bon', 'trop court']};
  const row = (id, v, txt, bad) => v == null ? {id, valeur: null, affichage: '—', mot: 'pas de donnée', etat: 'Pas assez de données'} : {id, valeur: v, affichage: txt(v), mot: id === 'vfc' && v > -10 && v <= -5 ? 'un peu basse' : mots[id] ? mots[id][bad(v) ? 1 : 0] : txt(v), etat: bad(v) ? 'À surveiller' : 'Normal'};
  const f7 = mean('resting_hr', 0, 7), f90 = mean('resting_hr', 7, 97), v7 = mean('hrv', 0, 7), v90 = mean('hrv', 7, 97), c = charge.at(-1);
  return [
    row('fc', f7 == null || f90 == null ? null : +(f7 - f90).toFixed(1), (v) => nb(v, 1) + ' bpm', (v) => v >= 3),
    row('vfc', v7 == null || v90 == null ? null : Math.round((v7 / v90 - 1) * 100), (v) => nb(v, 0) + ' %', (v) => v <= -10),
    row('som', mean('sleep_minutes', 0, 7), (v) => Math.floor(Math.round(v) / 60) + ' h ' + String(Math.round(v) % 60).padStart(2, '0'), (v) => v < 420),
    row('forme', c && c.ctl ? Math.round(c.form / c.ctl * 100) : null, (v) => v < -30 ? 'très haute' : v < -10 ? 'un peu haute' : v <= 5 ? 'normale' : 'basse', (v) => v < -30),
    row('prog', c ? c.ramp_rate ?? null : null, (v) => v > 5 ? 'monte trop vite' : v > 2 ? 'en hausse' : v >= -2 ? 'stable' : 'en baisse', (v) => v > 5)
  ];
}});
dash.calc('conseils_jour', {title: 'Conseils du jour', description: 'Règles simples qui choisissent les conseils affichés d’après tes données.', inputs: ['sante_jour', 'charge_jour', 'activites', 'reglages', 'reperes'], fn: (sante, charge, activites, reglages, reperes) => {
  const end = Date.parse(dash.params().newest), age = (d) => Math.round((end - Date.parse(d.slice(0, 10))) / 864e5);
  const mean = (k, a, b) => { const v = sante.filter((r) => age(r.date) >= a && age(r.date) < b && r[k] != null).map((r) => r[k]); return v.length >= 4 ? v.reduce((x, y) => x + y, 0) / v.length : null; };
  const hm = (m) => Math.floor(Math.round(m) / 60) + ' h ' + String(Math.round(m) % 60).padStart(2, '0');
  const sig = (id) => reperes.find((r) => r.id === id) || {}, al = (id) => sig(id).etat === 'À surveiller';
  const nbAl = reperes.filter((r) => r.etat === 'À surveiller').length, c = charge.at(-1) || {};
  const nuit = sante.filter((r) => r.sleep_minutes != null && age(r.date) <= 1).at(-1), courte = !!nuit && nuit.sleep_minutes < 360;
  const v30 = mean('hrv', 0, 30), vAv = mean('hrv', 30, 180), baisse = v30 && vAv ? Math.round((1 - v30 / vAv) * 100) : 0;
  const allege = baisse >= 10 || al('vfc'), rouge = nbAl >= 2 || al('forme'), orange = !rouge && (nbAl === 1 || courte || allege);
  const courses = activites.filter((a) => /Run$/.test(a.type || '') && !(a.type === 'Run' && a.avg_speed_mps < 1.5)).map((a) => age(a.start_local));
  const jours = courses.length ? Math.min(...courses) : null, pas = mean('steps', 0, 7);
  const heures = activites.filter((a) => age(a.start_local) < 7).reduce((t, a) => t + (a.duration_minutes || 0), 0) / 60;
  const renfo = activites.some((a) => age(a.start_local) < 30 && /Weight|Climbing|Intensity|Workout|Crossfit|Pilates/.test(a.type || ''));
  const z2 = (reglages.find((r) => r.type === 'Run') || {}).facile, som = sig('som').valeur;
  const sante1 = [courte, al('som'), al('fc'), pas != null && pas < 7000 && heures < 3];
  return [
    {id: 'vert', actif: !rouge && !orange, affichage: ''}, {id: 'orange', actif: orange, affichage: z2 ? z2 + ' bpm' : 'ta zone facile'}, {id: 'rouge', actif: rouge, affichage: ''},
    {id: 'allege', actif: allege, affichage: Math.max(baisse, -(sig('vfc').valeur || 0)) + ' %'}, {id: 'hausse', actif: al('prog'), affichage: ''},
    {id: 'course', actif: jours != null && jours >= 10, affichage: jours + ' jours'}, {id: 'relance', actif: !rouge && !orange && !!c.ctl && c.form / c.ctl > 0.2, affichage: ''}, {id: 'renfo', actif: !renfo, affichage: ''},
    {id: 'nuit', actif: sante1[0], affichage: nuit ? hm(nuit.sleep_minutes) : '—'}, {id: 'sommeil', actif: sante1[1], affichage: som ? hm(som) : '—'},
    {id: 'coeur', actif: sante1[2], affichage: 'environ ' + Math.round(sig('fc').valeur || 0) + ' bpm'}, {id: 'bouger', actif: sante1[3], affichage: pas ? (Math.round(pas / 100) * 100).toLocaleString('fr-FR') : '—'},
    {id: 'ok', actif: !sante1.some(Boolean) && !allege && mean('resting_hr', 0, 7) != null && som != null, affichage: ''}
  ];
}});
dash.calc('classees', {title: 'Activités de la période', description: 'Activités de la période choisie, avec leur famille de sport.', inputs: ['activites'], fn: (activites) => {
  const from = Date.parse(dash.params().newest) - (dash.params().period - 1) * 864e5;
  return activites.filter((a) => a.type && Date.parse(a.start_local.slice(0, 10)) >= from).map((a) => ({...a, famille: a.type === 'Run' && a.avg_speed_mps != null && a.avg_speed_mps < 1.5 ? 'Arbitrage' : /Run$/.test(a.type) ? 'Course' : /Ride$|Cyclocross/.test(a.type) ? 'Vélo' : /Ski|Snowboard/.test(a.type) ? 'Ski' : 'Autre'}));
}});
dash.calc('totaux', {title: 'Totaux de la période', description: 'Somme des activités de la période choisie.', inputs: ['classees'], fn: (classees) => {
  const km = (f) => Math.round(classees.filter((a) => a.famille === f).reduce((s, a) => s + (a.distance_m || 0), 0) / 1000).toLocaleString('fr-FR') + ' km';
  return [{seances: classees.length, temps: Math.round(classees.reduce((s, a) => s + (a.duration_minutes || 0), 0) / 60) + ' h', course: km('Course'), velo: km('Vélo')}];
}});
dash.calc('semaines', {title: 'Heures par semaine et par sport', description: 'Durée des activités regroupée par semaine commençant le lundi.', inputs: ['classees'], fn: (classees) => {
  const mon = (t) => t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5;
  const end = Date.parse(dash.params().newest), out = new Map();
  for (let t = mon(end - (dash.params().period - 1) * 864e5); t <= end; t += 7 * 864e5) out.set(t, {semaine: new Date(t).toISOString().slice(0, 10), Course: 0, 'Vélo': 0, Ski: 0, Arbitrage: 0, Autre: 0});
  for (const a of classees) { const w = out.get(mon(Date.parse(a.start_local.slice(0, 10)))); if (w) w[a.famille] += (a.duration_minutes || 0) / 60; }
  return [...out.values()];
}});
dash.calc('seances', {title: 'Séances de la période', description: 'Séances mises en forme, avec signal si la FC moyenne atteint 95 % de la FC seuil pendant 45 min ou plus.', inputs: ['classees', 'reglages'], fn: (classees, reglages) => {
  const noms = {TrailRun: 'Trail', Run: 'Course', VirtualRun: 'Course', GravelRide: 'Gravel', Ride: 'Route', VirtualRide: 'Home trainer', MountainBikeRide: 'VTT', AlpineSki: 'Ski', BackcountrySki: 'Ski de rando', NordicSki: 'Ski de fond', Snowboard: 'Snowboard', Walk: 'Marche', Hike: 'Rando', Swim: 'Natation', RockClimbing: 'Escalade', WeightTraining: 'Musculation', Workout: 'Séance', HighIntensityIntervalTraining: 'HIIT'};
  return classees.map((a) => {
    const seuil = (reglages.find((r) => r.type === a.type) || reglages.find((r) => r.type === 'Other') || {}).lthr;
    const m = Math.round(a.duration_minutes || 0);
    return {id: a.id, debut: a.start_local, jour: new Date(a.start_local.slice(0, 10)).toLocaleDateString('fr-FR', {timeZone: 'UTC', day: 'numeric', month: 'short'}), nom: a.name || '—', sport: a.famille === 'Arbitrage' ? 'Arbitrage' : noms[a.type] || a.type,
      duree: m >= 60 ? Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') : m + ' min',
      distance: a.distance_m ? (a.distance_m / 1000).toFixed(1).replace('.', ',') + ' km' : '—',
      allure: a.famille === 'Course' && a.avg_pace ? a.avg_pace.replace(' /km', '/km') : a.famille === 'Vélo' && a.avg_speed_mps ? (a.avg_speed_mps * 3.6).toFixed(1).replace('.', ',') + ' km/h' : '—',
      fc: a.avg_hr == null ? '—' : String(Math.round(a.avg_hr)), charge: a.load == null ? '—' : a.source === 'MANUAL' ? a.load + ' (est.)' : String(a.load),
      famille: a.famille, signal: seuil && a.avg_hr >= 0.95 * seuil && m >= 45 ? 'Intense' : ''};
  }).sort((x, y) => x.debut < y.debut ? 1 : -1);
}});

/* Textes */
const text = (name, src, pick, after) => dash.draw(name, (el) => {
  const s = dash.data(src), r = s.status === 'ok' && s.data ? pick(s.data) : null;
  el.textContent = r == null || r === '' ? '—' : String(r);
  if (after) after(el, r);
});
for (const id of ['orange', 'allege', 'course', 'nuit', 'sommeil', 'coeur', 'bouger']) text('a-' + id, 'conseils_jour', (d) => d.find((r) => r.id === id)?.affichage);
dash.onData(() => {
  const s = dash.data('conseils_jour'), on = s.status === 'ok' && s.data ? s.data.filter((r) => r.actif).map((r) => r.id) : [];
  document.querySelectorAll('.fs [data-r]').forEach((e) => { e.hidden = !on.includes(e.dataset.r); });
  document.querySelectorAll('.fs-wait').forEach((e) => { e.hidden = on.length > 0; });
  document.querySelectorAll('.fs-hero').forEach((e) => { e.className = 'fs-hero ' + (['vert', 'orange', 'rouge'].find((v) => on.includes(v)) || ''); });
  const g = dash.data('reperes');
  document.querySelectorAll('.fs-dot').forEach((e) => { const r = g.status === 'ok' && g.data ? g.data.find((x) => x.id === e.dataset.sig) : null; e.className = 'fs-dot' + (!r ? '' : r.etat === 'À surveiller' ? ' al' : r.etat === 'Normal' ? ' ok' : ''); });
});
for (const id of ['fc', 'vfc', 'som', 'forme', 'prog']) text('v-' + id, 'reperes', (d) => d.find((r) => r.id === id)?.mot);
for (const id of ['sleep', 'hrv', 'rhr', 'steps']) {
  text('d-' + id, 'derniers', (d) => d.find((r) => r.id === id)?.affichage);
  text('q-' + id, 'derniers', (d) => d.find((r) => r.id === id)?.date);
}
text('t-nb', 'totaux', (d) => d[0]?.seances); text('t-h', 'totaux', (d) => d[0]?.temps);
text('t-run', 'totaux', (d) => d[0]?.course); text('t-velo', 'totaux', (d) => d[0]?.velo);

/* Graphiques */
const jm = (t, o) => new Date(t).toLocaleDateString('fr-FR', {timeZone: 'UTC', day: 'numeric', month: 'short', ...o});
const ready = (el, src) => {
  const s = dash.data(src);
  if (s.status !== 'loading') el.classList.remove('dash-skeleton');
  el.replaceChildren();
  if (s.status === 'ok' && s.data && s.data.length) return s.data;
  if (s.status === 'ok' || s.status === 'error') { const p = document.createElement('p'); p.className = 'fs-note'; p.textContent = s.status === 'error' ? 'Ces données n’ont pas pu être chargées.' : 'Aucune donnée sur cette période.'; el.append(p); }
  return null;
};
const frame = (el, H, lo, hi, fmt, n, label) => {
  const W = Math.max(el.clientWidth, 200), svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', label);
  const y = d3.scaleLinear([lo, hi], [H - 24, 10]).nice(n), all = y.ticks(n), tk = all.length > 4 ? all.filter((_, i) => i % 2 === (all.length - 1) % 2) : all;
  const probe = svg.append('text').style('visibility', 'hidden'); let L = 0;
  for (const t of tk) { probe.text(fmt(t)); L = Math.max(L, probe.node().getComputedTextLength()); }
  probe.remove(); L = Math.ceil(L) + 8;
  const g = svg.append('g');
  for (const t of tk) {
    g.append('text').attr('x', L - 8).attr('y', y(t) + 4).attr('text-anchor', 'end').text(fmt(t));
  }
  return {W, H, L, svg, y};
};
const hover = (el, f, xs, tell) => {
  const tip = document.createElement('div'); tip.className = 'fs-tip'; el.append(tip);
  const rule = f.svg.append('line').attr('y1', 10).attr('y2', f.H - 24).style('stroke', 'var(--cds-chart-reference)').style('visibility', 'hidden');
  const hide = () => { tip.style.visibility = 'hidden'; rule.style('visibility', 'hidden'); };
  const show = (e) => {
    const mx = e.clientX - f.svg.node().getBoundingClientRect().left;
    let i = 0; xs.forEach((x, j) => { if (Math.abs(x - mx) < Math.abs(xs[i] - mx)) i = j; });
    tip.replaceChildren(...tell(i).map((t) => { const p = document.createElement('p'); p.textContent = t; return p; }));
    const w = tip.offsetWidth; tip.style.left = Math.max(0, Math.min(f.W - w, xs[i] > f.W / 2 ? xs[i] - w - 10 : xs[i] + 10)) + 'px';
    tip.style.visibility = 'visible'; rule.attr('x1', xs[i]).attr('x2', xs[i]).style('visibility', 'visible');
  };
  f.svg.on('pointermove', show).on('pointerdown', show).on('pointerleave', hide);
};
const axis = (f, ts, x) => {
  const n = Math.max(2, Math.min(5, Math.floor((f.W - f.L) / 110))), k = Math.max(1, Math.round((ts.length - 1) / (n - 1)));
  for (let i = ts.length - 1; i >= 0; i -= k) {
    const px = x(ts[i]), a = px > f.W - 24 ? 'end' : px < f.L + 20 ? 'start' : 'middle';
    f.svg.append('text').attr('x', px).attr('y', f.H - 6).attr('text-anchor', a).text(jm(ts[i]));
  }
};
const cut = (rows) => { const from = Date.parse(dash.params().newest) - (dash.params().period - 1) * 864e5; return rows.filter((r) => Date.parse(r.date) >= from); };
let uid = 0;
const lines = (el, rows, H, series, dot, fmt, tick, label, zero) => {
  const keys = [...series.map((s) => s[0]), ...(dot ? [dot] : [])], vals = rows.flatMap((r) => keys.map((k) => r[k])).filter((v) => v != null);
  if (!vals.length) return;
  const f = frame(el, H, zero ? 0 : d3.min(vals), d3.max(vals), tick, 4, label), ts = rows.map((r) => Date.parse(r.date));
  const x = d3.scaleLinear([ts[0], ts.at(-1)], [f.L + 4, f.W - 6]);
  {
    const [k, , c] = series[0], id = 'fs-g' + uid++, base = f.H - 24;
    const lg = f.svg.append('defs').append('linearGradient').attr('id', id).attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
    lg.append('stop').attr('offset', '0%').style('stop-color', dash.colors[c]).style('stop-opacity', 0.32);
    lg.append('stop').attr('offset', '100%').style('stop-color', dash.colors[c]).style('stop-opacity', 0);
    f.svg.append('path').attr('fill', 'url(#' + id + ')').attr('d', d3.area().defined((r) => r[k] != null).x((r) => x(Date.parse(r.date))).y0(base).y1((r) => f.y(r[k]))(rows));
  }
  if (dot) f.svg.append('g').selectAll('circle').data(rows.filter((r) => r[dot] != null)).join('circle').attr('cx', (r) => x(Date.parse(r.date))).attr('cy', (r) => f.y(r[dot])).attr('r', rows.length > 100 ? 1.8 : 2.6).style('fill', dash.colors[series[0][2]]).style('opacity', 0.28);
  for (const [k, , c] of series) f.svg.append('path').attr('fill', 'none').attr('stroke-width', 3).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round').style('stroke', dash.colors[c]).attr('d', d3.line().defined((r) => r[k] != null).x((r) => x(Date.parse(r.date))).y((r) => f.y(r[k]))(rows));
  axis(f, ts, x);
  hover(el, f, ts.map(x), (i) => [jm(ts[i], {weekday: 'short'}), ...(dot ? ['Jour : ' + (rows[i][dot] == null ? 'non mesuré' : fmt(rows[i][dot]))] : []), ...series.map(([k, n]) => n + ' : ' + (rows[i][k] == null ? '—' : fmt(rows[i][k])))]);
};
const hm = (h) => { const m = Math.round(h * 60); return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0'); };
const r0 = (v) => String(Math.round(v));
dash.draw('c-charge', (el) => { const d = ready(el, 'charge_jour'); if (d) lines(el, cut(d), 220, [['ctl', 'Forme', 0], ['atl', 'Fatigue', 1]], null, r0, String, 'Forme et fatigue par jour', true); });
const sante = (id, c, fmt, tick, label, zero) => dash.draw('c-' + id, (el) => { const d = ready(el, 'tendances'); if (d) lines(el, d, 150, [[id + '7', 'Tendance', c]], id, fmt, tick, label, zero); });
sante('sleep', 3, hm, (t) => t + ' h', 'Durée de sommeil par nuit');
sante('hrv', 2, (v) => r0(v) + ' ms', String, 'Récupération nocturne par jour');
sante('rhr', 1, (v) => r0(v) + ' bpm', String, 'Cœur au repos par jour');
sante('steps', 0, (v) => Math.round(v).toLocaleString('fr-FR'), (t) => t.toLocaleString('fr-FR'), 'Nombre de pas par jour', true);
dash.draw('c-vol', (el) => {
  const d = ready(el, 'semaines'); if (!d) return;
  const fam = ['Course', 'Vélo', 'Ski', 'Arbitrage', 'Autre'], tot = (w) => d3.sum(fam, (k) => w[k]);
  const f = frame(el, 220, 0, Math.max(1, d3.max(d, tot)), (t) => t + ' h', 4, 'Heures d’activité par semaine et par sport'), ts = d.map((w) => Date.parse(w.semaine));
  const x = d3.scaleBand(ts, [f.L + 2, f.W]).padding(0.25), mid = (t) => x(t) + x.bandwidth() / 2;
  d.forEach((w, i) => { let a = 0; fam.forEach((k, c) => { if (!w[k]) return; f.svg.append('rect').attr('x', x(ts[i])).attr('width', x.bandwidth()).attr('y', f.y(a + w[k])).attr('height', Math.max(0, f.y(a) - f.y(a + w[k]) - 2)).attr('rx', Math.min(5, x.bandwidth() / 3)).style('fill', dash.colors[c]); a += w[k]; }); });
  axis(f, ts, mid);
  hover(el, f, ts.map(mid), (i) => ['Semaine du ' + jm(ts[i]), 'Total : ' + hm(tot(d[i])), ...fam.filter((k) => d[i][k]).map((k) => k + ' : ' + hm(d[i][k]))]);
});

/* Séances */
const icones = {Course: 'M3 17v-7l4 1 3-4 3 4 6 3c1.500.700 2 1.700 2 3zM3 20h18', 'Vélo': 'M5.500 20a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM18.500 20a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM5.500 16.500L9 8h6l3.500 8.500M9 8l4 8.500h-7.500M15 8l-2 8.500M15 8l-1-3h3', Ski: 'M3 20L10 6l4 7 2-3 5 10zM8 10l2 2 2-2', Arbitrage: 'M9 20a5.500 5.500 0 1 0 0-11h12v4h-6.500M9 5V3M5 6L4 4', Autre: 'M3 12h4l3-7 4 14 3-7h4'};
const rang = {Course: 0, 'Vélo': 1, Ski: 2, Arbitrage: 3, Autre: 4};
const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
let all = false;
dash.draw('rows', (el) => {
  const s = dash.data('seances'); el.replaceChildren();
  if (s.status === 'error' || (s.status === 'ok' && !s.data.length)) { el.append(mk('p', 'm', s.status === 'error' ? 'Les séances n’ont pas pu être chargées.' : 'Aucune séance sur cette période.')); return; }
  if (s.status !== 'ok') return;
  for (const r of all ? s.data : s.data.slice(0, 8)) {
    const row = mk('div', 'fs-row'), av = mk('div', 'fs-av'), mid = mk('div'), n = mk('div', 'n'), m = mk('div', 'm'), d = mk('div', 'd');
    const val = (tag, k) => mk(tag, '', r[k]);
    av.style.setProperty('--k', dash.colors[rang[r.famille]]);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); p.setAttribute('d', icones[r.famille]); svg.append(p); av.append(svg);
    n.append(val('span', 'nom')); if (r.signal) n.append(mk('span', 'fs-tag', r.signal));
    m.append(val('span', 'jour'), ' · ', val('span', 'sport')); if (r.fc !== '—') m.append(' · ', val('span', 'fc'), ' bpm');
    d.append(val('b', 'duree')); if (r.distance !== '—') { const x = val('span', 'distance'); x.className = 'm'; d.append(x); }
    mid.append(n, m); row.append(av, mid, d); el.append(row);
  }
});
document.querySelectorAll('.fs-more').forEach((b) => b.addEventListener('click', () => { all = true; b.hidden = true; dash.draw('rows'); }));
document.querySelectorAll('.fs-leg i').forEach((i) => { i.style.background = dash.colors[+i.dataset.c]; });
document.querySelectorAll('.fs-ic').forEach((i) => { i.style.setProperty('--k', i.dataset.k === 'bad' ? 'var(--color-bad)' : dash.colors[+i.dataset.k]); });
document.querySelectorAll('.fs-seg button').forEach((b) => b.addEventListener('click', () => dash.setParams({period: +b.dataset.p})));
dash.onData(() => document.querySelectorAll('.fs-seg button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.p === dash.params().period))));

demarrer();
