'use strict';
{
  /* ---------- base : affichage sûr, nombres, dates ---------- */
  const root = document.documentElement;
  try {
    const m = localStorage.getItem('atelier-mode');
    if (m === 'light' || m === 'dark') root.dataset.mode = m;
  } catch {}
  const darkMedia = matchMedia('(prefers-color-scheme:dark)');
  const isDark = () => {
    const s = getComputedStyle(root).colorScheme.trim();
    return s === 'dark' || (s.includes('light dark') && darkMedia.matches);
  };
  const $ = i => document.getElementById(i);

  /* Seul le code de l'application peut produire du HTML : toute donnée est échappée. */
  class Raw {
    constructor(s) {
      this.s = s;
    }
  }
  const raw = s => new Raw(s);
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const out = v => {
    if (v == null || v === false) return '';
    if (v instanceof Raw) return v.s;
    if (Array.isArray(v)) return v.map(out).join('');
    return String(v).replace(/[&<>"']/g, c => ESC[c]);
  };
  const h = (s, ...v) => raw(s.reduce((a, x, i) => a + x + (i < v.length ? out(v[i]) : ''), ''));

  const STEPS = ['Reçu', 'Diagnostic', 'Attente pièce', 'En réparation', 'Prêt', 'Rendu'];
  const SHORT = ['Reçu', 'Diag.', 'Pièce', 'Répar.', 'Prêt', 'Rendu'];
  const TYPES = [
    'Enceinte',
    'Caisson de basse',
    'Amplificateur',
    'Console de mixage',
    'Micro ou HF',
    'Platine ou contrôleur DJ',
    'Processeur audio',
    'Projecteur LED',
    'Lyre ou projecteur motorisé',
    'Contrôleur DMX',
    'Gradateur',
    'Laser',
    'Machine à effets',
    'Câblage ou alimentation',
    'Autre'
  ];
  const VIEWS = [
    ['bord', 'Tableau de bord', 'Accueil'],
    ['atelier', 'Atelier', 'Atelier'],
    ['pieces', 'Pièces détachées', 'Pièces'],
    ['clients', 'Clients', 'Clients'],
    ['equipe', 'Techniciens', 'Techs'],
    ['factures', 'Devis et factures', 'Factures'],
    ['reglages', 'Réglages', 'Réglages']
  ];
  const isView = v => VIEWS.some(x => x[0] === v);
  const KIND = { facture: 'Facture', devis: 'Devis', avoir: 'Avoir' };
  const DEF = {
    company: '',
    address: '',
    phone: '',
    email: '',
    taxId: '',
    currency: 'MAD',
    vat: 20,
    rate: 0,
    days: 30,
    footer: '',
    bank: '',
    warranty: 0,
    depot: 3,
    clause:
      'Tout appareil doit être récupéré dans un délai de {mois} mois à compter de la date de dépôt, soit avant le {date}. Passé ce délai, l’atelier n’est plus responsable de l’appareil ni de ses accessoires.',
    clauseAr:
      'يجب استلام الجهاز خلال {mois} أشهر من تاريخ الإيداع، أي قبل {date}. بعد هذا الأجل، لا يتحمل المحل أي مسؤولية عن الجهاز ولا عن ملحقاته.'
  };
  /* limites acceptées dans les réglages */
  const LIMITS = { vat: [0, 100], rate: [0, 1e6], days: [0, 365], warranty: [0, 120], depot: [0, 60] };

  const PAGE = 60;
  let S = { view: 'bord', q: '', mode: 'flux', tech: '', step: '', kind: '', max: PAGE, all: false, edit: null };
  let CFG = { ...DEF },
    LOGO = null,
    cfgDraft = null;
  let bulk = false,
    cfgSeen = false,
    cfgFresh = false,
    dirty = false,
    busy = false,
    pk = '';
  let db = null,
    dl = null,
    ph = null;
  const seen = {},
    fresh = {};

  const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

  /* nombres */
  const num = v => {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    let t = String(v ?? '').replace(/\s/g, '');
    if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '') : t.replace(/,/g, '');
    const n = parseFloat(t.replace(',', '.'));
    return isFinite(n) ? n : 0;
  };
  /* vide, ou un nombre écrit à la française ou à l'anglaise */
  const isNum = v => typeof v === 'number' || /^(|[+-]?\d[\d.,]*)$/.test(String(v ?? '').replace(/\s/g, ''));
  const MONEY = {};
  const money = c =>
    (MONEY[c] ??= (() => {
      let f;
      try {
        f = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: c });
      } catch {
        f = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'MAD' });
      }
      return { f, p: 10 ** f.resolvedOptions().maximumFractionDigits };
    })());
  const rd = (n, c = CFG.currency) => {
    const { p } = money(c);
    return Math.round((n + Math.sign(n) * 1e-9) * p) / p + 0;
  };
  const eur = (n, c = CFG.currency) =>
    money(c)
      .f.format(n || 0)
      .replace(/\s/g, '\u00a0')
      .replace('MAD', 'DH');
  const NF = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }),
    NC = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
  const short = n => (Math.abs(n) >= 1e4 ? NC : NF).format(n);

  /* dates, toujours écrites AAAA-MM-JJ à l'heure du lieu */
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const today = (add = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + add);
    return iso(d);
  };
  const thisMonth = () => today().slice(0, 7);
  const fd = s => (s ? String(s).split('-').reverse().join('/') : '');
  const hm = t => {
    const d = new Date(t);
    return isNaN(d) ? '' : fd(iso(d)) + ' à ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };
  const addM = (s, m) => {
    const [y, a, b] = s.split('-').map(Number),
      last = new Date(y, a - 1 + m + 1, 0);
    last.setDate(Math.min(b, last.getDate()));
    return iso(last);
  };

  /* textes : recherche et tri sans tenir compte des accents */
  const fold = s =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const cmp = new Intl.Collator('fr', { numeric: true }).compare;

  /* Met la page à jour en ne touchant que ce qui change : la saisie, le focus et les listes ouvertes restent en place. */
  const keyOf = n => (n.nodeType === 1 && (n.id || n.dataset.k)) || '';
  const alike = (a, b) => a.nodeName === b.nodeName && keyOf(a) === keyOf(b);
  function patch(o, n) {
    if (o.nodeType !== 1) {
      if (o.data !== n.data) o.data = n.data;
      return;
    }
    if (o.dataset.armed || (o.nodeName === 'SELECT' && o === document.activeElement)) return;
    const keep = o.hasAttribute('data-keep'),
      was =
        o.nodeName === 'SELECT'
          ? [...o.options].find(x => x.defaultSelected)?.value
          : o.type === 'checkbox'
            ? o.defaultChecked
            : o.defaultValue;
    for (const { name } of [...o.attributes]) if (!n.hasAttribute(name) && !(name === 'src' && o.dataset.ph)) o.removeAttribute(name);
    for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
    if (o.id === 'ch') return;
    if (o.nodeName === 'TEXTAREA') {
      if (o.value !== n.value) o.value = n.value;
      return;
    }
    const val = n.value,
      def = o.nodeName === 'SELECT' ? [...n.options].find(x => x.defaultSelected)?.value : '';
    morph(o, n);
    if (o.nodeName === 'SELECT') {
      if ((!keep || was !== def) && o.value !== val) o.value = val;
    } else if (o.nodeName === 'INPUT' && o.type !== 'file') {
      if (o.type === 'checkbox') {
        if (!keep || was !== n.defaultChecked) o.checked = n.defaultChecked;
      } else if ((!keep || was !== n.defaultValue) && o.value !== n.defaultValue) o.value = n.defaultValue;
    }
  }
  function morph(old, neu) {
    const L = [...neu.childNodes],
      keys = new Set(L.map(keyOf));
    let o = old.firstChild;
    const skip = () => {
      const x = o.nextSibling;
      o.remove();
      o = x;
    };
    for (const n of L) {
      while (o && keyOf(o) && !keys.has(keyOf(o))) skip();
      if (o && alike(o, n)) {
        patch(o, n);
        o = o.nextSibling;
        continue;
      }
      let m = null;
      if (keyOf(n)) for (let x = o; x && !m; x = x.nextSibling) if (alike(x, n)) m = x;
      if (m) patch(m, n);
      old.insertBefore(m || n, o);
    }
    while (o) skip();
  }
  function render(el, tpl, neuf) {
    const t = document.createElement('template');
    t.innerHTML = out(tpl);
    deco(t.content);
    if (neuf) el.replaceChildren(t.content);
    else morph(el, t.content);
  }
  /* ---------- données : lecture sûre, index et calculs ---------- */
  const D = { clients: [], repairs: [], parts: [], invoices: [] },
    COL = Object.keys(D);
  D.techs = [];
  let MB = [],
    mbSeen = false;

  /* Une fiche incomplète ou abîmée est complétée à la lecture : elle ne peut plus bloquer une page. */
  const str = v => (v == null || typeof v === 'object' ? '' : String(v));
  const day = v => (/^\d{4}-\d\d-\d\d$/.test(v) ? v : '');
  const list = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
  const lineN = l => ({ ...l, name: str(l.name), qty: num(l.qty), price: num(l.price) });
  const TEXT = {
    clients: ['name', 'phone', 'email', 'address', 'taxId', 'notes'],
    repairs: ['no', 'clientId', 'type', 'brand', 'model', 'serial', 'accessories', 'fault', 'diag', 'tech', 'techId'],
    parts: ['name', 'ref', 'supplier', 'place', 'notes'],
    invoices: ['no', 'clientId', 'ref', 'repairId', 'notes', 'state'],
    techs: ['name', 'poste', 'phone'],
    membres: ['nom', 'poste', 'email', 'etat', 'role']
  };
  const NORM = {
    clients: d => (d.name ||= 'Sans nom'),
    repairs: d => {
      d.status = Math.min(5, Math.max(0, Math.round(num(d.status))));
      d.received = day(d.received);
      d.promised = day(d.promised);
      if (d.returned != null) d.returned = day(d.returned);
      d.parts = list(d.parts).map(lineN);
      d.history = list(d.history);
      if (d.photos != null) d.photos = list(d.photos);
    },
    parts: d => {
      d.name ||= 'Pièce sans nom';
      for (const k of ['in', 'min', 'buy', 'sell']) d[k] = num(d[k]);
      if (d.photos != null) d.photos = list(d.photos);
    },
    invoices: d => {
      if (!Object.hasOwn(KIND, d.kind)) d.kind = 'facture';
      d.date = day(d.date);
      if (d.due != null) d.due = day(d.due);
      d.lines = list(d.lines).map(lineN);
      d.payments = list(d.payments);
    },
    techs: d => (d.name ||= 'Sans nom'),
    membres: d => (d.nom ||= d.email || 'Sans nom')
  };
  const norm = (c, d) => {
    /* un document émis ne reçoit pas de champ en plus : les règles d'accès le refuseraient */
    for (const k of TEXT[c]) if (k in d || (c !== 'invoices' && c !== 'parts') || ['no', 'name', 'clientId'].includes(k)) d[k] = str(d[k]);
    NORM[c](d);
    return d;
  };
  const docs = (c, s) => s.docs.map(x => ({ ...norm(c, clone(x.data()) || {}), id: x.id }));
  const cfgN = v => {
    const c = {};
    for (const k in DEF) {
      c[k] = typeof DEF[k] === 'number' ? (v?.[k] == null ? DEF[k] : num(v[k])) : v?.[k] == null ? DEF[k] : str(v[k]);
      if (LIMITS[k]) c[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], c[k]));
    }
    if (!/^[A-Z]{3}$/.test(c.currency)) c.currency = DEF.currency;
    return c;
  };

  /* Chaque calcul est fait une fois, puis gardé jusqu'au prochain changement des données. */
  let KEPT = {};
  const touch = () => {
    KEPT = {};
    if (!CL()) MB = D.techs.map(t => ({ id: t.id, nom: t.name, poste: t.poste, phone: t.phone, etat: 'actif' }));
  };
  const once = (k, f) => (k in KEPT ? KEPT[k] : (KEPT[k] = f()));
  const add = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
  const setD = (c, L) => {
    D[c] = L;
    touch();
  };
  const putD = (c, x) => setD(c, D[c].some(y => y.id === x.id) ? D[c].map(y => (y.id === x.id ? x : y)) : [...D[c], x]);

  const by = (c, id) => once('by' + c, () => new Map(D[c].map(x => [x.id, x]))).get(id);
  const cname = id => by('clients', id)?.name || 'Sans client';
  const gear = r =>
    [r.brand, r.model]
      .map(x => str(x).trim())
      .filter(Boolean)
      .join(' ') ||
    str(r.type).trim() ||
    'Appareil';

  /* personnes : compte connecté, équipe, signatures */
  const CL = () => !!window.NUAGE;
  const ME = () => (CL() ? NUAGE.nom || NUAGE.email.split('@')[0] : 'Patron');
  const ADM = () => !CL() || NUAGE.admin;
  const CAN = k => ADM() || !!NUAGE[k];
  const member = id => once('mb', () => new Map(MB.map(m => [m.id, m]))).get(id);
  const actifs = () => once('actifs', () => MB.filter(m => m.etat === 'actif').sort((a, b) => cmp(a.nom, b.nom)));
  const waiting = () => (ADM() ? MB.filter(m => m.etat === 'attente').sort((a, b) => num(a.at) - num(b.at)) : []);
  /* le nom affiché suit la personne si elle change de nom ; les anciennes fiches n'ont que le nom */
  const tname = r => (r.techId && member(r.techId)?.nom) || r.tech;
  const has = (r, m) => !!m && (r.techId ? r.techId === m.id : !!r.tech && r.tech === m.nom);
  const okT = r => !S.tech || (S.tech === '-' ? !tname(r) : has(r, member(S.tech)));
  const workOf = m => {
    const L = D.repairs.filter(r => has(r, m));
    return {
      now: L.filter(r => r.status < 5),
      done: L.filter(r => r.status === 5 && r.returned?.startsWith(thisMonth())).length
    };
  };

  /* factures : un document émis garde sa devise d'origine */
  const curOf = d => (d.no && d.kind !== 'devis' && d.from?.currency) || CFG.currency;
  const sign = d => (d.kind === 'avoir' ? -1 : 1);
  const calc = d => {
    const c = curOf(d),
      ht = rd(
        (d.lines || []).reduce((a, l) => a + rd(num(l.qty) * num(l.price), c), 0),
        c
      ),
      tva = rd((ht * num(d.vat)) / 100, c);
    return { ht, tva, ttc: rd(ht + tva, c) };
  };
  const tot = d => {
    if (!d.id || by('invoices', d.id) !== d) return calc(d);
    const m = once('tot', () => new Map());
    if (!m.has(d)) m.set(d, calc(d));
    return m.get(d);
  };
  const paid = d =>
    rd(
      (d.payments || []).reduce((a, p) => a + num(p.amount), 0),
      curOf(d)
    );
  const credits = id =>
    once('credits', () => {
      const m = new Map();
      for (const x of D.invoices) if (x.kind === 'avoir' && x.no && x.ref) add(m, x.ref, tot(x).ttc);
      for (const [k, v] of m) m.set(k, rd(v));
      return m;
    }).get(id) || 0;
  const due = d => rd(tot(d).ttc - paid(d) - credits(d.id), curOf(d));
  const issued = () => once('issued', () => D.invoices.filter(d => d.kind === 'facture' && d.no));
  const isLate = d => d.kind === 'facture' && !!d.no && !!d.due && d.due < today() && due(d) > 0;
  const lateInv = () =>
    once('lateInv', () =>
      issued()
        .filter(isLate)
        .sort((a, b) => cmp(a.due, b.due))
    );
  const owed = () =>
    once('owed', () => {
      const m = new Map();
      for (const d of issued()) if (curOf(d) === CFG.currency) add(m, d.clientId, Math.max(0, due(d)));
      return m;
    });
  const owing = () => rd([...owed().values()].reduce((a, n) => a + n, 0));
  const voided = d => credits(d.id) > 0 && credits(d.id) >= tot(d).ttc;
  const state = d => {
    if (!d.no) return ['Brouillon', ''];
    if (d.kind === 'devis') return [d.state || 'Envoyé', d.state === 'Accepté' ? 'ok' : d.state === 'Refusé' ? 'red' : ''];
    if (d.kind === 'avoir') return ['Émis', ''];
    const x = due(d);
    if (x < 0) return ['À rembourser', 'red'];
    if (x === 0) return [voided(d) && !paid(d) ? 'Annulée' : 'Payée', 'ok'];
    if (isLate(d)) return ['En retard', 'red'];
    return [paid(d) ? 'Payée en partie' : 'À payer', ''];
  };
  /* document lié à une réparation ; une facture entièrement annulée par un avoir n'empêche plus d'en refaire une */
  const linked = (id, k) => {
    const L = D.invoices.filter(d => d.repairId === id && d.kind === k && !(k === 'facture' && d.no && voided(d)));
    return L.find(d => d.no) || L[0];
  };
  const nextNo = (L, pre) => {
    const y = pre + '-' + today().slice(0, 4) + '-';
    return y + String(L.reduce((m, x) => (x.no.startsWith(y) ? Math.max(m, +x.no.slice(y.length) || 0) : m), 0) + 1).padStart(4, '0');
  };

  /* stock : ce qui est entré moins ce qui est utilisé */
  const inRepairs = () =>
    once('inRepairs', () => {
      const m = new Map();
      for (const r of D.repairs) for (const l of r.parts) if (l.partId) add(m, l.partId, l.qty);
      return m;
    });
  const inSales = () =>
    once('inSales', () => {
      const m = new Map();
      for (const d of D.invoices) if (d.no && d.kind !== 'devis') for (const l of d.lines) if (l.partId) add(m, l.partId, l.qty * sign(d));
      return m;
    });
  const sold = id => inSales().get(id) || 0;
  const used = id => (inRepairs().get(id) || 0) + (CAN('fact') ? sold(id) : num(by('parts', id)?.vente));
  const stock = p => Math.round((num(p.in) - used(p.id)) * 100) / 100;
  const low = p => stock(p) <= num(p.min);
  const lows = () => once('lows', () => D.parts.filter(low).sort((a, b) => cmp(a.name, b.name)));
  const pcost = L => (L || []).reduce((a, l) => a + (l.partId ? num(l.qty) * num(by('parts', l.partId)?.buy) : 0), 0);

  /* réparations */
  const late = r => r.status < 4 && !!r.promised && r.promised < today();
  const lates = () => once('lates', () => D.repairs.filter(late).sort((a, b) => cmp(a.promised, b.promised)));
  const counts = () =>
    once('counts', () =>
      D.repairs.reduce(
        (a, r) => (a[r.status]++, a),
        STEPS.map(() => 0)
      )
    );
  const perClient = () =>
    once('perClient', () => {
      const m = new Map();
      for (const r of D.repairs) add(m, r.clientId, 1);
      return m;
    });
  const lastOut = (a, b) => cmp(b.returned || '', a.returned || '') || cmp(b.no, a.no);
  const warr = r => (r.status === 5 && r.returned && num(r.warranty) > 0 ? addM(r.returned, Math.round(num(r.warranty))) : '');
  const limit = r => (num(CFG.depot) > 0 && r.received ? addM(r.received, Math.round(num(CFG.depot))) : '');

  /* chiffre d'affaires d'un mois ; les pièces d'une réparation ne comptent que pour sa facture valable */
  const month = m => {
    let ca = 0,
      co = 0,
      enc = 0;
    for (const d of D.invoices) {
      if (curOf(d) !== CFG.currency) continue;
      for (const p of d.payments) if (str(p.date).startsWith(m)) enc += num(p.amount);
      if (!d.no || d.kind === 'devis' || !d.date.startsWith(m)) continue;
      ca += tot(d).ht * sign(d);
      co += pcost(d.lines) * sign(d);
      if (d.kind === 'facture' && d.repairId && !voided(d)) co += pcost(by('repairs', d.repairId)?.parts);
    }
    return { ca: rd(ca), co: rd(co), enc: rd(enc) };
  };

  /* recherche : tous les mots, dans n'importe quel ordre, sans accents */
  const find = (c, L, f) => {
    const q = fold(S.q).split(/\s+/).filter(Boolean);
    if (!q.length) return L.slice();
    const m = once('hay' + c, () => new Map());
    return L.filter(x => {
      if (!m.has(x)) m.set(x, fold(f(x).filter(Boolean).join(' ')));
      const t = m.get(x);
      return q.every(w => t.includes(w));
    });
  };
  const ready = () => COL.every(c => seen[c]) && cfgSeen;
  /* ---------- icônes ---------- */
  const IC = {
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    plusieurs: '<circle cx="5" cy="12" r="1.500"/><circle cx="12" cy="12" r="1.500"/><circle cx="19" cy="12" r="1.500"/>',
    bord: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    atelier:
      '<path d="M14.700 6.300a1 1 0 0 0 0 1.400l1.600 1.600a1 1 0 0 0 1.400 0l3.770-3.770a6 6 0 0 1-7.940 7.940l-6.910 6.910a2.120 2.120 0 0 1-3-3l6.910-6.910a6 6 0 0 1 7.940-7.940l-3.760 3.760z"/>',
    pieces: '<path d="M12 2.500l8.500 4.700v9.600L12 21.500l-8.500-4.700V7.200zM3.500 7.200L12 12l8.500-4.800M12 12v9.500"/>',
    clients:
      '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M22 21v-2a4 4 0 0 0-3-3.870M16 3.130a4 4 0 0 1 0 7.750"/>',
    factures: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5"/>',
    equipe: '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M16 11l2 2 4-4"/>',
    main: '<path d="M9 11V5a1.500 1.500 0 0 1 3 0v5M12 10V4a1.500 1.500 0 0 1 3 0v6M15 10.500V6a1.500 1.500 0 0 1 3 0v8a7 7 0 0 1-7 7c-3 0-4.500-1.500-6-4l-2-3.500a1.500 1.500 0 0 1 2.600-1.500L9 14V8"/>',
    reglages: '<path d="M21 5h-7M10 5H3M21 12h-9M8 12H3M21 19h-5M12 19H3M14 3v4M8 10v4M16 17v4"/>',
    date: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>',
    argent: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.500"/><path d="M6 12h.01M18 12h.01"/>',
    panier: '<circle cx="9" cy="20" r="1.300"/><circle cx="18" cy="20" r="1.300"/><path d="M2 3h2.500l2.600 12h11.400L21 7H5.400"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    ok: '<path d="M20 6L9 17l-5-5"/>',
    fermer: '<path d="M18 6L6 18M6 6l12 12"/>',
    suite: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    dl: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
    ul: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
    photo:
      '<path d="M14.500 4h-5L7.500 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.500z"/><circle cx="12" cy="13" r="3.500"/>',
    poubelle: '<path d="M3 6h18M19 6l-1 15H6L5 6M9 6V3h6v3M10 11v6M14 11v6"/>',
    copie: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H3V5a2 2 0 0 1 2-2h10v2"/>',
    sortir: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    liste:
      '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1.200"/><circle cx="4" cy="12" r="1.200"/><circle cx="4" cy="18" r="1.200"/>',
    colonnes:
      '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="11" rx="1"/><rect x="17" y="4" width="4" height="7" rx="1"/>',
    soleil:
      '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>',
    lune: '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/>',
    hp: '<rect x="5" y="2" width="14" height="20" rx="2"/><circle cx="12" cy="14.500" r="4"/><circle cx="12" cy="6.500" r="1.200"/>',
    amp: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="8" cy="12" r="2.500"/><path d="M14 10h4M14 14h4"/>',
    mix: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 7v10M12 7v10M16 7v10M6.500 14h3M10.500 10h3M14.500 13h3"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8.500 22h7"/>',
    disque: '<circle cx="12" cy="12" r="9.500"/><circle cx="12" cy="12" r="2.500"/><path d="M6 12a6 6 0 0 1 6-6"/>',
    lum: '<path d="M8.500 3h7l2 8h-11zM12 14v7M7.500 14L5 20M16.500 14L19 20"/>',
    prise: '<path d="M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0zM12 17v5"/>',
    puce: '<rect x="6" y="6" width="12" height="12" rx="1.500"/><path d="M9.500 6V2.500M14.500 6V2.500M9.500 21.500V18M14.500 21.500V18M6 9.500H2.500M6 14.500H2.500M21.500 9.500H18M21.500 14.500H18"/>'
  };
  const ic = n => raw('<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (IC[n] || IC.puce) + '</svg>');
  const TI = {
    Enceinte: 'hp',
    'Caisson de basse': 'hp',
    Amplificateur: 'amp',
    'Processeur audio': 'amp',
    Gradateur: 'amp',
    'Console de mixage': 'mix',
    'Contrôleur DMX': 'mix',
    'Platine ou contrôleur DJ': 'disque',
    'Micro ou HF': 'mic',
    'Projecteur LED': 'lum',
    'Lyre ou projecteur motorisé': 'lum',
    Laser: 'lum',
    'Câblage ou alimentation': 'prise'
  };
  /* type écrit librement : l'icône se déduit des mots */
  const TW = [
    [/ampli|process|gradat/, 'amp'],
    [/micro|\bhf\b/, 'mic'],
    [/platine|\bdj\b|\bcdj/, 'disque'],
    [/console|mix|table|dmx/, 'mix'],
    [/enceinte|caisson|baffle|haut.?parleur|\bhp\b|\bsub/, 'hp'],
    [/proj|lyre|laser|\bled\b|\bpar\b|lumi|strob|beam/, 'lum'],
    [/cabl|aliment/, 'prise']
  ];
  const tyIc = t => {
    const s = fold(t);
    return (Object.hasOwn(TI, t) && TI[t]) || TW.find(([x]) => x.test(s))?.[1] || 'puce';
  };
  /* icône de chaque action, posée après l'affichage */
  const BI = {
    save: 'ok',
    issue: 'ok',
    pdf: 'dl',
    depot: 'dl',
    avoir: 'factures',
    tofac: 'factures',
    fromrep: 'factures',
    relance: 'copie',
    sms: 'copie',
    order: 'copie',
    del: 'poubelle',
    rmlogo: 'poubelle',
    rmpay: 'poubelle',
    close: 'fermer',
    unzoom: 'fermer',
    addph: 'photo',
    logo: 'photo',
    add: 'plus',
    new: 'plus',
    pay: 'argent',
    imp: 'ul',
    doimp: 'ul',
    rest: 'ul',
    bak: 'dl',
    csv: 'dl',
    model: 'dl',
    cfg: 'ok',
    mbok: 'ok',
    mbno: 'fermer',
    mbsus: 'fermer',
    mbre: 'ok',
    mbdel: 'poubelle',
    take: 'main'
  };
  const deco = el =>
    el.querySelectorAll('button[data-a]').forEach(b => {
      const n = BI[b.dataset.a];
      if (n && !b.querySelector('svg')) b.insertAdjacentHTML('afterbegin', ic(n).s);
    });
  /* ---------- pages ---------- */
  const opts = (a, v) =>
    a.map(o => {
      const [k, t] = Array.isArray(o) ? o : [o, o];
      return h`<option value="${k}"${String(k) === String(v ?? '') ? h` selected` : ''}>${t}</option>`;
    });
  const say = (t, ok) => {
    $('msg').className = ok ? 'info' : '';
    $('msg').innerHTML = t ? out(h`<div class="w">${t}</div>`) : '';
  };
  let tt;
  const toast = m => {
    const e = $('toast');
    e.textContent = m;
    try {
      e.hidePopover?.();
      e.showPopover?.();
    } catch {}
    e.classList.add('on');
    clearTimeout(tt);
    tt = setTimeout(() => {
      e.classList.remove('on');
      try {
        e.hidePopover?.();
      } catch {}
    }, 2400);
  };
  const hue = ['#14699f', '#1b6e42', '#8a4b08', '#7a2e6e', '#a3362b', '#3f5668'];
  const av = n => {
    const t = str(n).trim();
    return h`<span class="av" aria-hidden="true" style="background:${hue[[...t].reduce((a, c) => a + c.codePointAt(0), 0) % hue.length]}">${t
      .split(/\s+/)
      .slice(0, 2)
      .map(x => [...x][0] || '')
      .join('')
      .toUpperCase()}</span>`;
  };
  const who = (n, s) => h`<div class="pe">${av(n)}<span><b>${n}</b>${s}</span></div>`;
  const sig = x => {
    const edit = x?.modif?.par ? h`modification par <b>${x.modif.par}</b> le ${hm(x.modif.ts)}` : '';
    if (!x?.cree?.par) return edit && h`Dernière ${edit}`;
    return h`Ajouté par <b>${x.cree.par}</b> le ${hm(x.cree.ts)}${edit && x.modif.ts - x.cree.ts > 6e4 ? h`. Dernière ${edit}` : ''}`;
  };
  const addBy = x => (x?.cree?.par ? h`<br><span class="sm soft">Ajouté par ${x.cree.par}</span>` : '');

  const tile = n => h`<span class="tile">${ic(n)}</span>`;
  const bb = (a, i, t, x = '') =>
    h`<button data-a="${a}" aria-label="${t}" title="${t}" ${raw(x)}>${ic(i)}<span class="tx">${t}</span></button>`;
  /* une ligne de liste sur téléphone */
  const mr = (t, id, lead, a, b, c, d, act = 'open') =>
    h`<button class="mr" data-k="m-${id}" data-a="${act}" data-t="${t}" data-id="${id}">${lead}<span><b>${a}</b><span class="sm soft">${b}</span></span><span class="rt"><b>${c}</b><span class="sm soft">${d}</span></span></button>`;
  const search = p => h`<input type="search" id="q" aria-label="Rechercher" placeholder="${p}" value="${S.q}">`;
  /* la liste adaptée à l'écran : lignes sur téléphone, tableau sur ordinateur */
  const listing = (L, line, heads, row) =>
    !L.length
      ? h`<div class="empty"><h2>Aucun résultat</h2><p>Essayez un autre mot ou un autre filtre.</p>${S.q || S.step || S.kind ? h`<button data-a="reset">Effacer la recherche et les filtres</button>` : ''}</div>`
      : h`${narrow.matches ? h`<div class="ml">${L.slice(0, S.max).map(line)}</div>` : h`<table class="dt"><thead><tr>${heads.map(([t, c]) => h`<th${c ? h` class="${c}"` : ''}>${t}</th>`)}</tr></thead><tbody>${L.slice(0, S.max).map(row)}</tbody></table>`}${more(L)}`;
  const more = L =>
    L.length > S.max
      ? h`<p class="more"><button data-a="more">Afficher la suite</button><span class="soft">${S.max} sur ${L.length}</span></p>`
      : '';

  const trace = n =>
    h`<span class="tr" aria-hidden="true">${STEPS.map((_, i) => h`<i class="${i < n ? 'on' : i === n ? 'on now' : ''}"></i>`)}</span>`;
  const stepN = i => (phone.matches ? SHORT[i] : STEPS[i]);
  const flux = sel =>
    h`<div class="flux" role="group" aria-label="Étapes">${counts().map(
      (n, i) =>
        h`<button class="${n ? 'on' : ''}" data-a="flux" data-s="${i}" aria-pressed="${sel === i}" aria-label="${STEPS[i]} : ${n}"><b>${n}</b>${stepN(i)}</button>`
    )}</div>`;

  /* menu, logo et compte */
  function shell() {
    render($('co'), CFG.company || 'Atelier son et lumière');
    render($('logo'), LOGO ? h`<img alt="Logo" src="${LOGO.src}">` : '');
    const c = ready() ? { atelier: lates().length, factures: lateInv().length, pieces: lows().length, equipe: waiting().length } : {};
    render(
      $('nav'),
      VIEWS.filter(([v]) => allowed(v)).map(
        ([k, , t]) =>
          h`<a href="#${k}" data-k="${k}"${k === S.view ? h` aria-current="page"` : ''}>${ic(k)}<span>${t}</span>${c[k] ? h`<em title="À traiter">${c[k]}</em>` : ''}</a>`
      )
    );
    const dk = isDark(),
      w = CL() && NUAGE.email,
      b = (a, i, t) => h`<button class="dsk" data-a="${a}">${ic(i)}<span class="tx">${t}</span></button>`;
    render(
      $('tools'),
      h`${w ? h`<div class="me pe">${av(ME())}<span><b>${ME()}</b><span class="sm">${NUAGE.poste || (NUAGE.admin ? 'Administrateur' : 'Équipe')}</span></span></div>` : ''}${b('mode2', dk ? 'soleil' : 'lune', dk ? 'Mode clair' : 'Mode sombre')}${w ? b('out', 'sortir', 'Se déconnecter') : ''}<button class="mob" data-a="menu" aria-label="Menu du compte">${w ? av(ME()) : ic('menu')}</button>`
    );
  }
  const allowed = v => (v === 'reglages' ? ADM() : v !== 'factures' || CAN('fact'));

  const kpis = () =>
    h`<div class="kp">${[
      [
        'atelier',
        '',
        counts()
          .slice(0, 5)
          .reduce((a, n) => a + n, 0),
        'appareils à l’atelier',
        'atelier'
      ],
      ['atelier', '4', counts()[4], 'prêts à rendre', 'ok'],
      CAN('fact') && ['factures', '', eur(Math.round(owing())).replace(/[,.]0+(?=\D*$)/, ''), 'à encaisser', 'argent'],
      ['pieces', 'low', lows().length, 'pièces à commander', 'panier']
    ]
      .filter(Boolean)
      .map(([v, f, n, t, i]) => h`<button data-a="kp" data-v="${v}" data-f="${f}">${tile(i)}<span><b>${n}</b>${t}</span></button>`)}</div>`;
  const empty = (t, p, b, ty, x) =>
    h`<div class="empty"><h2>${t}</h2><p>${p}</p><div class="row"><button class="go" data-a="new" data-t="${ty}">${b}</button>${x}</div></div>`;

  /* appareils */
  const when = r => {
    if (r.status === 5) return h`<span class="sm soft">Rendu le ${fd(r.returned)}</span>`;
    if (!r.promised) return h`<span class="sm soft">Reçu le ${fd(r.received)}</span>`;
    const x = late(r);
    return h`<span class="sm ${x ? 'red' : 'soft'}">${x ? 'En retard, prévu le' : 'Prévu le'} ${fd(r.promised)}</span>`;
  };
  const openB = r =>
    h`<button class="o" data-a="open" data-t="repair" data-id="${r.id}"><b>${gear(r)}${r.urgent && r.status < 5 ? h` <span class="tag">Urgent</span>` : ''}</b><span class="soft">${r.no}, ${cname(r.clientId)}${r.cree?.par ? h`<span class="dk">, reçu par ${r.cree.par}</span>` : ''}</span><span class="fault sm">${r.fault}</span></button>`;
  const techC = r => {
    const n = tname(r);
    if (n)
      return h`<div class="pe">${av(n)}<span><b class="sm">${n}</b><span class="sm soft">${r.status === 5 ? 'a réparé' : 's’en occupe'}</span></span></div>`;
    if (CL() && r.status < 5)
      return h`<div><button data-a="take" data-id="${r.id}">${phone.matches ? 'Je prends' : 'Je m’en occupe'}</button></div>`;
    if (CL() && !ADM()) return h`<div></div>`;
    if (!actifs().length) return h`<div><button data-a="goto" data-v="equipe">${ic('equipe')}Ajouter un technicien</button></div>`;
    return h`<div><select data-a="give" data-id="${r.id}" id="gv-${r.id}" aria-label="Technicien pour ${r.no}">${opts([['', r.status === 5 ? 'Réparé par…' : 'Confier à…'], ...actifs().map(m => [m.id, m.nom])], '')}</select></div>`;
  };
  const card = r =>
    h`<div class="card" draggable="true" data-k="c-${r.id}" data-id="${r.id}">${openB(r)}${when(r)}${tname(r) ? h`<div class="ct">${techC(r)}</div>` : ''}<select data-a="move" data-id="${r.id}" id="mv-${r.id}" aria-label="Étape de ${r.no}">${opts(
      STEPS.map((s, i) => [i, s]),
      r.status
    )}</select></div>`;
  const rowR = r =>
    h`<div class="rw" data-k="r-${r.id}">${tile(tyIc(r.type))}${openB(r)}<div class="ws">${trace(r.status)}<b class="sm">${STEPS[r.status]}</b>${when(r)}</div>${techC(r)}${r.status < 5 ? h`<button data-a="next" data-id="${r.id}" title="Passer à l’étape suivante" aria-label="Passer à : ${STEPS[r.status + 1]}">${stepN(r.status + 1)}${ic('suite')}</button>` : h`<span></span>`}</div>`;

  /* courbe du chiffre d'affaires */
  let CH = [];
  function chart() {
    const v = $('ch');
    if (!v || !v.clientWidth || !CH.length) return;
    const W = v.clientWidth,
      H = v.clientHeight,
      n = CH.length,
      mx = Math.max(1, ...CH.map(m => m.ca));
    const P = CH.map((m, i) => [(W / n) * (i + 0.5), H - 44 - (Math.max(0, m.ca) / mx) * (H - 92)]);
    let d = 'M' + P[0];
    for (let i = 1; i < n; i++) {
      const [a, b] = P[i - 1],
        [x, y] = P[i],
        k = Math.min((x - a) / 2, Math.abs(y - b)),
        g = (x - a - k) / 2;
      d += `L${a + g},${b}L${a + g + k},${y}L${x},${y}`;
    }
    v.innerHTML = out(
      h`<path d="M0 ${H - 30}H${W}" stroke="var(--line)" stroke-width="1"/><path d="${d}" fill="none" stroke="var(--sky)" stroke-width="5" stroke-linejoin="round"/>${CH.map(
        (m, i) =>
          h`<circle cx="${P[i][0]}" cy="${P[i][1]}" r="9" stroke-width="5" stroke="${i === n - 1 ? 'var(--brand)' : 'var(--sky)'}" fill="${i === n - 1 ? 'var(--brand)' : 'var(--bg)'}"/><text x="${P[i][0]}" y="${P[i][1] - 20}">${short(m.ca)}</text><text class="m" x="${P[i][0]}" y="${H - 8}">${m.t}</text>`
      )}`
    );
  }
  new ResizeObserver(chart).observe($('main'));
  const phone = matchMedia('(max-width:760px)');
  /* sous cette largeur, les tableaux deviennent des lignes */
  const narrow = matchMedia('(max-width:999px)');
  for (const m of [phone, narrow]) m.addEventListener('change', () => draw());

  /* tableau de bord */
  const todoList = () => [
    ...waiting().map(m => ['goto', '', m.id, 'equipe', m.nom, 'Demande un compte : ' + m.poste, '', 1]),
    ...lates().map(r => [
      'open',
      'repair',
      r.id,
      'date',
      gear(r),
      'En retard depuis le ' + fd(r.promised) + ', ' + cname(r.clientId),
      '',
      1
    ]),
    ...(CAN('fact') ? lateInv() : []).map(d => [
      'open',
      'invoice',
      d.id,
      'factures',
      d.no + ', ' + (d.client?.name || cname(d.clientId)),
      'Impayée depuis le ' + fd(d.due),
      eur(due(d), curOf(d)),
      1
    ]),
    ...D.repairs
      .filter(r => r.status === 4)
      .map(r => {
        const l = limit(r),
          x = !!l && l < today();
        return [
          'open',
          'repair',
          r.id,
          'clients',
          gear(r),
          (x ? 'Délai de retrait dépassé le ' + fd(l) + ', ' : 'Prêt, à rendre à ') + cname(r.clientId),
          '',
          x
        ];
      }),
    ...lows().map(p => [
      'open',
      'part',
      p.id,
      'pieces',
      p.name,
      'À commander' + (p.supplier ? ' chez ' + p.supplier : ''),
      stock(p) + ' en stock'
    ])
  ];
  const todoRow = ([a, t, id, i, n, s, v, x]) =>
    h`<button class="${x ? 'hot' : ''}" data-k="t-${id}" data-a="${a}" data-v="equipe" data-t="${t}" data-id="${id}">${tile(i)}<span><b>${n}</b><span class="sm ${x ? 'red' : 'soft'}">${s}</span></span>${v ? h`<span class="n">${v}</span>` : ''}</button>`;
  /* qui travaille sur quoi : une ligne par personne, puis les appareils sans technicien */
  const workload = () => {
    const m = new Map(actifs().map(p => [p.id, { id: p.id, n: p.nom, L: [] }]));
    for (const r of D.repairs)
      if (r.status < 5) {
        const n = tname(r),
          k = r.techId || (n ? actifs().find(p => p.nom === n)?.id || 'nom:' + n : '');
        if (!m.has(k)) m.set(k, { id: k && !k.startsWith('nom:') ? k : n ? '' : '-', n, L: [] });
        m.get(k).L.push(r);
      }
    return [...m.values()].sort((a, b) => !a.n - !b.n || b.L.length - a.L.length);
  };
  const workRow = ({ id, n, L }) =>
    h`<button class="wk" data-a="vtech" data-id="${id}"${id ? '' : h` disabled`}>${n ? av(n) : tile('main')}<span><b>${n || 'Personne pour l’instant'}</b><span class="sm soft">${L.length ? L.slice(0, 4).map(gear).join(', ') + (L.length > 4 ? '…' : '') : 'Disponible'}</span></span><span class="n">${L.length}</span></button>`;

  const PLEIN = 8;
  const V = {
    bord() {
      if (!D.repairs.length && !D.invoices.length) {
        const L = [
          ADM() && [
            'reglages',
            'Renseigner votre entreprise',
            'Nom, adresse, TVA et logo pour vos documents.',
            CFG.company,
            h`<button data-a="goto" data-v="reglages">Ouvrir les réglages</button>`
          ],
          CAN('stock') && [
            'pieces',
            'Ajouter vos pièces détachées',
            'Le stock baisse tout seul à chaque réparation.',
            D.parts.length,
            h`<button data-a="new" data-t="part">Ajouter une pièce</button>`
          ],
          [
            'atelier',
            'Enregistrer le premier appareil',
            'Client, marque, numéro de série et panne.',
            0,
            h`<button data-a="new" data-t="repair">Enregistrer</button>`
          ]
        ].filter(Boolean);
        return h`<p>${L.length > 1 ? 'Quelques étapes pour démarrer.' : 'Pour démarrer :'}</p><ul class="steps">${L.map(([i, t, p, ok, b]) => h`<li>${tile(i)}<div><b>${t}</b><p class="soft sm">${p}</p></div>${ok ? h`<span class="ok">Fait</span>` : b}</li>`)}</ul>`;
      }
      const n = new Date(),
        F_ = CAN('fact');
      CH = !F_
        ? []
        : once('ca' + thisMonth(), () =>
            [...Array(6)].map((_, i) => {
              const d = new Date(n.getFullYear(), n.getMonth() - 5 + i, 1);
              return { t: d.toLocaleDateString('fr-FR', { month: 'short' }), ...month(iso(d).slice(0, 7)) };
            })
          );
      const c = CH[5],
        todo = todoList(),
        W = workload(),
        R = D.repairs
          .filter(r => r.status === 5)
          .sort(lastOut)
          .slice(0, 4);
      return h`${flux(-1)}<div class="two"><div><section class="todo"><h3>${ic('liste')}À traiter${todo.length ? h`<span class="ct2">${todo.length}</span>` : ''}</h3>${
        todo.length
          ? (S.all ? todo.slice(0, 200) : todo.slice(0, PLEIN)).map(todoRow)
          : h`<p class="soft">Rien en attente : pas de retard${F_ ? ', d’impayé' : ''} ni de pièce à commander.</p>`
      }${todo.length > PLEIN ? h`<p class="more"><button data-a="all">${S.all ? 'Réduire la liste' : 'Voir les ' + (todo.length - PLEIN) + ' autres'}</button></p>` : ''}</section>${
        W.length ? h`<section><h3>${ic('equipe')}Qui travaille sur quoi</h3>${W.map(workRow)}</section>` : ''
      }${
        R.length
          ? h`<section class="todo"><h3>${ic('ok')}Derniers appareils rendus</h3>${R.map(
              r =>
                h`<button data-k="l-${r.id}" data-a="open" data-t="repair" data-id="${r.id}">${tile(tyIc(r.type))}<span><b>${gear(r)}</b><span class="sm soft">${cname(r.clientId)}${tname(r) ? ', réparé par ' + tname(r) : ''}</span></span><span class="n sm">${fd(r.returned)}</span></button>`
            )}</section>`
          : ''
      }</div>${
        F_
          ? h`<section class="money"><h3>${ic('argent')}Chiffre d’affaires HT</h3><svg id="ch" role="img" aria-label="Chiffre d’affaires HT des six derniers mois : ${CH.map(m => m.t + ' ' + short(m.ca)).join(', ')}"></svg><div class="m3"><div><b>${eur(c.ca)}</b>facturé HT ce mois-ci</div><div><b>${eur(c.enc)}</b>encaissé TTC ce mois-ci</div><div><b>${eur(c.ca - c.co)}</b>marge estimée HT</div></div><p class="sm soft mt">Marge : facturé moins les pièces, au prix d’achat actuel.</p></section>`
          : ''
      }</div>`;
    },

    atelier() {
      if (!D.repairs.length)
        return empty(
          'Votre atelier est prêt',
          'Enregistrez le premier appareil reçu : client, marque, numéro de série et panne. Il apparaîtra ici et avancera d’étape en étape.',
          'Enregistrer un appareil',
          'repair'
        );
      const L = find('repairs', D.repairs, r => [
        r.no,
        gear(r),
        r.type,
        r.serial,
        r.fault,
        cname(r.clientId),
        by('clients', r.clientId)?.phone,
        tname(r),
        r.cree?.par
      ])
        .filter(okT)
        .sort((a, b) => !!b.urgent - !!a.urgent || cmp(a.promised || '9', b.promised || '9') || cmp(a.no, b.no));
      const B = S.mode === 'board',
        q = S.q.trim(),
        libre = S.step === '' && !q,
        bar = h`<div class="row bar">${search('Client, marque, n° de série, panne, technicien…')}${
          actifs().length
            ? h`<select id="ftech" aria-label="Technicien">${opts([['', 'Tous les techniciens'], ['-', 'Sans technicien'], ...(S.tech && S.tech !== '-' && member(S.tech) && !actifs().includes(member(S.tech)) ? [member(S.tech)] : []).concat(actifs()).map(m => (Array.isArray(m) ? m : [m.id, m.nom]))], S.tech)}</select>`
            : ''
        }${CL() ? bb('mes', 'equipe', 'Mes appareils', S.tech === NUAGE.uid ? 'class="go" aria-pressed="true"' : 'aria-pressed="false"') : ''}${bb('mode', B ? 'liste' : 'colonnes', B ? 'Voir en liste' : 'Voir en colonnes')}</div>`;
      if (B)
        return h`${bar}<div class="board">${STEPS.map((s, i) => {
          let c = L.filter(r => r.status === i);
          const n = c.length;
          c = i === 5 ? c.sort(lastOut).slice(0, 10) : c.slice(0, PAGE);
          return h`<section class="col" data-s="${i}"><h3><span>${s}</span><span class="soft">${n}</span></h3>${c.map(card)}${n > c.length ? h`<p class="sm soft">Les autres sont dans la liste.</p>` : ''}</section>`;
        })}</div>`;
      const R = L.filter(r => (S.step !== '' ? r.status === +S.step : q || r.status < 5));
      if (S.step === '5') R.sort(lastOut);
      const rendus = libre
          ? L.filter(r => r.status === 5)
              .sort(lastOut)
              .slice(0, 5)
          : [],
        vide = libre && !S.tech;
      return h`${flux(S.step === '' ? -1 : +S.step)}${bar}<p class="soft lab">${S.step !== '' ? 'Étape : ' + STEPS[S.step] : q ? 'Résultats dans toutes les étapes' : 'Tous les appareils en cours'}${
        S.step !== '' ? h` <button class="mini" data-a="flux" data-s="${S.step}">Tout afficher</button>` : ''
      }</p>${
        R.length
          ? h`<div class="pnl">${R.slice(0, S.max).map(rowR)}</div>${more(R)}`
          : h`<div class="empty"><h2>${vide ? 'Aucun appareil en cours' : 'Aucun appareil ici'}</h2><p>${vide ? 'Tous vos appareils sont rendus. Le prochain appareil reçu apparaîtra ici, avec son étape et son technicien.' : 'Changez l’étape, le technicien ou la recherche.'}</p><button class="go" data-a="new" data-t="repair">Enregistrer un appareil</button></div>`
      }${rendus.length ? h`<h3 class="sub">${ic('ok')}Rendus récemment</h3><div class="pnl">${rendus.map(rowR)}</div>` : ''}`;
    },

    pieces() {
      const st = CAN('stock');
      if (!D.parts.length)
        return st
          ? empty(
              'Aucune pièce en stock',
              'Ajoutez vos haut-parleurs, transistors, lampes, alimentations… Le stock baisse tout seul quand une pièce est utilisée dans une réparation.',
              'Ajouter une pièce',
              'part',
              h`<button data-a="imp">Importer un fichier CSV</button>`
            )
          : h`<div class="empty"><h2>Aucune pièce en stock</h2><p>Un administrateur, ou une personne qui a le droit « Stock », peut en ajouter.</p></div>`;
      const L = find('parts', D.parts, p => [p.name, p.ref, p.supplier, p.place, p.notes])
        .filter(p => S.step !== 'low' || low(p))
        .sort((a, b) => cmp(a.name, b.name));
      return h`<div class="row bar">${search('Nom, référence, fournisseur…')}<select id="fstep" aria-label="Filtre">${opts(
        [
          ['', 'Toutes les pièces'],
          ['low', 'À commander']
        ],
        S.step
      )}</select>${lows().length ? bb('order', 'copie', 'Copier la liste à commander') : ''}${st ? bb('imp', 'ul', 'Importer un fichier CSV') : ''}</div>${listing(
        L,
        p =>
          mr(
            'part',
            p.id,
            tile('pieces'),
            p.name,
            [p.ref, p.place].filter(Boolean).join(', ') || 'Sans référence',
            h`<span class="${low(p) ? 'red' : ''}">${stock(p)} en stock</span>`,
            CAN('fact') ? eur(p.sell) : ''
          ),
        [['Pièce'], ['Référence'], ['Emplacement', 'opt'], ['En stock', 'n'], ['Achat HT', 'n money opt'], ['Vente HT', 'n money']],
        p =>
          h`<tr><td><button class="l" data-a="open" data-t="part" data-id="${p.id}">${p.name}</button>${addBy(p)}</td><td>${p.ref}</td><td class="opt">${p.place}</td><td class="n"><span class="${low(p) ? 'red' : ''}">${stock(p)}${low(p) ? ', à commander' : ''}</span></td><td class="n money opt">${eur(p.buy)}</td><td class="n money">${eur(p.sell)}</td></tr>`
      )}<p class="soft money mt">Valeur du stock au prix d’achat : <b>${eur(once('valeur', () => D.parts.reduce((a, p) => a + Math.max(0, stock(p)) * num(p.buy), 0)))}</b></p>`;
    },

    clients() {
      if (!D.clients.length)
        return empty(
          'Aucun client',
          'Les clients se créent ici, ou directement en enregistrant un appareil.',
          'Ajouter un client',
          'client'
        );
      const L = find('clients', D.clients, c => [c.name, c.phone, c.phone.replace(/\D/g, ''), c.email, c.address]).sort((a, b) =>
          cmp(a.name, b.name)
        ),
        o = c => owed().get(c.id) || 0,
        n = c => perClient().get(c.id) || 0;
      return h`<div class="row bar">${search('Nom, téléphone, e-mail…')}</div>${listing(
        L,
        c =>
          mr(
            'client',
            c.id,
            av(c.name),
            c.name,
            c.phone || c.email || 'Sans téléphone',
            o(c) ? eur(o(c)) : '',
            o(c) ? 'à payer' : n(c) + (n(c) > 1 ? ' appareils' : ' appareil')
          ),
        [['Client'], ['Téléphone'], ['E-mail', 'opt'], ['Appareils', 'n'], ['Doit', 'n money']],
        c =>
          h`<tr><td><button class="l" data-a="open" data-t="client" data-id="${c.id}">${c.name}</button>${addBy(c)}</td><td>${tel(c.phone)}</td><td class="opt">${c.email}</td><td class="n">${n(c)}</td><td class="n money">${o(c) ? h`<b>${eur(o(c))}</b>` : eur(0)}</td></tr>`
      )}`;
    },

    factures() {
      if (!D.invoices.length)
        return h`<div class="empty"><h2>Aucun devis ni facture</h2><p>Depuis une fiche de réparation, un clic reprend la main-d’œuvre et les pièces. Vous pouvez aussi partir d’une page vide.</p><div class="row"><button data-a="new" data-t="devis">Nouveau devis</button><button class="go" data-a="new" data-t="facture">Nouvelle facture</button></div></div>`;
      const L = find('invoices', D.invoices, d => [d.no, cname(d.clientId), d.client?.name, KIND[d.kind], state(d)[0], d.notes])
        .filter(
          d =>
            !S.kind || (S.kind === 'open' ? d.kind === 'facture' && d.no && due(d) > 0 : S.kind === 'late' ? isLate(d) : d.kind === S.kind)
        )
        .sort((a, b) => !!a.no - !!b.no || cmp(b.date, a.date) || cmp(b.no, a.no));
      const total = d => eur(tot(d).ttc * sign(d), curOf(d)),
        nom = d => d.client?.name || cname(d.clientId),
        badge = d => h`<span class="bd ${state(d)[1] || 'soft'}">${state(d)[0]}</span>`,
        lt = rd(lateInv().reduce((a, d) => a + (curOf(d) === CFG.currency ? due(d) : 0), 0));
      return h`<div class="row bar">${search('Numéro, client, état…')}<select id="fkind" aria-label="Type">${opts(
        [
          ['', 'Tout'],
          ['open', 'Factures à encaisser'],
          ['late', 'Factures en retard'],
          ['facture', 'Factures'],
          ['devis', 'Devis'],
          ['avoir', 'Avoirs']
        ],
        S.kind
      )}</select><button data-a="new" data-t="devis">Devis</button></div><div class="m3 sum"><div><b>${eur(once('mois', () => month(thisMonth())).ca)}</b>facturé HT ce mois-ci</div><div><b>${eur(owing())}</b>à encaisser</div><div><b class="${lt ? 'red' : ''}">${eur(lt)}</b>en retard</div></div>${listing(
        L,
        d =>
          mr(
            'invoice',
            d.id,
            tile('factures'),
            KIND[d.kind] + ' ' + (d.no || '(brouillon)'),
            nom(d) + ', ' + fd(d.date),
            total(d),
            badge(d)
          ),
        [['Document'], ['Client'], ['Date'], ['État'], ['Total TTC', 'n'], ['Reste dû', 'n']],
        d =>
          h`<tr><td><button class="l" data-a="open" data-t="invoice" data-id="${d.id}">${KIND[d.kind]} ${d.no || '(brouillon)'}</button>${addBy(d)}</td><td>${nom(d)}</td><td>${fd(d.date)}</td><td>${badge(d)}</td><td class="n">${total(d)}</td><td class="n">${d.kind === 'facture' && d.no ? eur(due(d), curOf(d)) : ''}</td></tr>`
      )}`;
    },

    equipe() {
      return CL() ? equipeComptes() : equipeSeul();
    },

    reglages() {
      const C = { ...CFG, ...cfgDraft },
        champ = ([k, t, c, a]) =>
          h`<label class="${c || ''}">${t}${a ? h`<textarea id="c-${k}" dir="auto">${C[k]}</textarea>` : h`<input id="c-${k}" value="${C[k]}"${c === 's3 n_' ? h` inputmode="decimal"` : ''}>`}</label>`;
      return h`<div class="pan"><h3>Votre entreprise</h3><p class="soft intro">Ces informations s’impriment sur les devis, factures et bons de dépôt.</p><div class="row logo">${LOGO ? h`<img alt="Votre logo" src="${LOGO.src}">` : ''}<input type="file" id="lf" accept="image/png,image/jpeg,image/webp" hidden><button data-a="logo">${LOGO ? 'Changer le logo' : 'Ajouter votre logo'}</button>${LOGO ? h`<button class="bad" data-a="rmlogo">Retirer</button>` : ''}</div><div class="g">${[
        ['company', 'Nom de l’entreprise', 's3'],
        ['taxId', 'N° d’entreprise et n° de TVA (ICE, IF, RC…)', 's3'],
        ['address', 'Adresse', '', 1],
        ['phone', 'Téléphone', 's3'],
        ['email', 'E-mail', 's3'],
        ['bank', 'Moyens de paiement affichés sur la facture', '', 1],
        ['footer', 'Mentions en bas de page', '', 1],
        ['clause', 'Condition de retrait sur le bon de dépôt ({mois} et {date} se remplissent seuls)', '', 1],
        ['clauseAr', 'La même condition en arabe', '', 1]
      ].map(champ)}<label class="s3">Devise<select id="c-currency">${opts(
        [
          ['MAD', 'Dirham marocain (DH)'],
          ['EUR', 'Euro'],
          ['CHF', 'Franc suisse'],
          ['CAD', 'Dollar canadien'],
          ['USD', 'Dollar américain'],
          ['GBP', 'Livre sterling'],
          ['DZD', 'Dinar algérien'],
          ['TND', 'Dinar tunisien'],
          ['XOF', 'Franc CFA (UEMOA)'],
          ['XAF', 'Franc CFA (CEMAC)']
        ],
        C.currency
      )}</select></label>${[
        ['vat', 'TVA (%)', 's3 n_'],
        ['rate', 'Main-d’œuvre HT par heure', 's3 n_'],
        ['days', 'Délai de paiement (jours)', 's3 n_'],
        ['warranty', 'Garantie sur réparation (mois, 0 si aucune)', 's3 n_'],
        ['depot', 'Délai pour récupérer un appareil (mois, 0 si aucun)', 's3 n_']
      ].map(
        champ
      )}</div><div class="row save"><button class="go" data-a="cfg">Enregistrer les réglages</button>${cfgDraft ? h`<button data-a="cfgx">Annuler les changements</button><span class="red">Changements non enregistrés</span>` : ''}</div>
<h3 class="sep">Sauvegarde</h3><p class="soft intro">Gardez une copie sur votre ordinateur de temps en temps. Les photos ne sont pas dans ce fichier.</p><div class="row"><button data-a="bak">Télécharger toutes les données</button><button data-a="csv">Télécharger les factures (CSV)</button><button data-a="model">Modèle CSV pour les pièces</button><button data-a="rest">Restaurer une sauvegarde</button><input type="file" id="rf" accept=".json,application/json" hidden></div><p class="sm soft mt">La restauration remplace les fiches du même numéro interne et garde les autres.</p></div>`;
    }
  };
  const tel = p => (p ? h`<a href="tel:${p.replace(/[^\d+]/g, '')}">${p}</a>` : '');

  /* équipe, version à un seul utilisateur */
  const equipeSeul = () => {
    if (!D.techs.length)
      return empty(
        'Vos techniciens',
        'Ajoutez chaque technicien. Vous pourrez ensuite lui confier des appareils et voir ce qu’il répare.',
        'Ajouter un technicien',
        'tech'
      );
    const L = find('techs', actifs(), m => [m.nom, m.poste, m.phone]);
    return h`<div class="row bar">${search('Nom, rôle, téléphone…')}</div>${
      L.length
        ? h`<div class="pnl">${L.map(m => {
            const { now, done } = workOf(m);
            return h`<div class="tk" data-k="k-${m.id}">${who(m.nom, h`<span class="sm soft">${[m.poste, m.phone].filter(Boolean).join(', ')}</span>`)}<div><b>${now.length}</b> en cours, <b>${done}</b> rendus ce mois-ci<p class="sm soft">${
              now.length
                ? now
                    .slice(0, 3)
                    .map(r => gear(r) + ' (' + STEPS[r.status].toLowerCase() + ')')
                    .join(', ') + (now.length > 3 ? '…' : '')
                : 'Aucun appareil en ce moment'
            }</p></div><div class="row"><button data-a="vtech" data-id="${m.id}">Voir ses appareils</button><button data-a="open" data-t="tech" data-id="${m.id}">Modifier</button></div></div>`;
          })}</div>`
        : h`<p class="note">Aucun résultat.</p>`
    }`;
  };

  /* équipe, version avec comptes */
  const rights = m =>
    m.role === 'admin'
      ? 'Administrateur'
      : 'Équipe' + (m.fact || m.stock ? ' + ' + [m.fact && 'factures', m.stock && 'stock'].filter(Boolean).join(', ') : '');
  const ROLES = [
    ['equipe', 'Équipe'],
    ['admin', 'Administrateur']
  ];
  const equipeComptes = () => {
    const A_ = ADM(),
      W = waiting(),
      M = MB.filter(m => m.etat === 'actif' || m.etat === 'suspendu').sort((a, b) => cmp(a.etat, b.etat) || cmp(a.nom, b.nom)),
      R = A_ ? MB.filter(m => m.etat === 'refuse') : [];
    const gF = m => /compta|factur|accueil|gerant|caisse/.test(fold(m.poste)),
      gS = m => /magasin|stock|piece|gerant/.test(fold(m.poste)),
      box = (i, t, on) => h`<label class="ck"><input type="checkbox" data-keep id="${i}"${on ? h` checked` : ''}>${t}</label>`,
      nom = m => m.nom + (m.id === NUAGE.uid ? ' (vous)' : ''),
      acces = m => (m.etat === 'actif' ? h`<span class="bd ok">${rights(m)}</span>` : h`<span class="bd red">Suspendu</span>`);
    return h`${
      A_
        ? h`<section class="bloc"><h3>${ic('equipe')}Demandes à valider</h3>${
            W.length
              ? h`<p class="soft intro">Équipe : travaille sur les appareils et les clients. Cochez les droits en plus si besoin. Administrateur : peut tout voir et tout modifier.</p>${W.map(
                  m =>
                    h`<div class="dem" data-k="d-${m.id}">${who(m.nom, h`<span class="soft">${m.poste}</span><span class="sm soft">${m.email}, le ${hm(m.at)}</span>`)}<div><label>Accès<select data-keep id="ac-${m.id}">${opts(ROLES, 'equipe')}</select></label>${box('pf-' + m.id, 'Factures et prix', gF(m))}${box('ps-' + m.id, 'Modifier le stock', gS(m))}</div><div class="row"><button class="go" data-a="mbok" data-id="${m.id}">Accepter</button><button class="bad" data-a="mbno" data-id="${m.id}">Refuser</button></div></div>`
                )}`
              : h`<p class="note">Aucune demande. Pour ajouter quelqu’un, envoyez-lui le lien du site : il choisit « Créer un compte », et sa demande arrive ici.</p>`
          }</section>`
        : ''
    }<section class="bloc"><h3>${ic('clients')}Membres</h3>${listing(
      M,
      m =>
        mr(
          'mb',
          m.id,
          av(m.nom),
          nom(m),
          m.poste,
          workOf(m).now.length + ' en cours',
          m.etat === 'actif' ? (m.role === 'admin' ? 'Administrateur' : 'Équipe') : h`<span class="red">Suspendu</span>`,
          'mbopen'
        ),
      [['Nom'], ['E-mail', 'opt'], ['Accès'], ['En cours', 'n'], ['Rendus ce mois-ci', 'n'], ...(A_ ? [['']] : [])],
      m => {
        const { now, done } = workOf(m);
        return h`<tr><td>${who(nom(m), h`<span class="sm soft">${m.poste}</span>`)}</td><td class="opt">${m.email}</td><td>${acces(m)}</td><td class="n"><button class="l" data-a="vtech" data-id="${m.id}" aria-label="Voir les appareils de ${m.nom}">${now.length}</button></td><td class="n">${done}</td>${A_ ? h`<td class="n"><button data-a="mbopen" data-id="${m.id}">Gérer</button></td>` : ''}</tr>`;
      }
    )}</section>${
      R.length
        ? h`<section class="bloc"><h3>${ic('fermer')}Demandes refusées</h3>${R.map(
            m =>
              h`<div class="wk ref" data-k="x-${m.id}">${who(m.nom, h`<span class="sm soft">${m.poste}, ${m.email}</span>`)}<div class="row"><button data-a="mbre" data-id="${m.id}">Accepter quand même</button><button class="bad" data-a="mbdel" data-id="${m.id}">Effacer la demande</button></div></div>`
          )}</section>`
        : ''
    }`;
  };

  /* bouton principal de la page */
  const prim = () => {
    const m = {
      bord: ['repair', 'Appareil', 1, 1],
      atelier: ['repair', 'Appareil', D.repairs.length, 1],
      pieces: ['part', 'Pièce', CAN('stock') && D.parts.length],
      clients: ['client', 'Client', D.clients.length],
      equipe: ['tech', 'Technicien', !CL() && D.techs.length],
      factures: ['facture', 'Facture', D.invoices.length]
    }[S.view];
    return m && m[2]
      ? h`<button class="go ${m[3] ? 'dup' : ''}" data-a="new" data-t="${m[0]}" aria-label="Ajouter : ${m[1]}">${m[1]}</button>`
      : '';
  };
  const hero = () =>
    h`<div class="hero"><svg class="art2" viewBox="0 0 520 260" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="#2fa3d9" stroke-width="6" aria-hidden="true"><path d="M520 30H330l-40 40H120M520 60H350l-50 50H60M520 90H372l-34 34H210M520 235H400l-30-30H250M520 205H420l-30-30H300"/><circle cx="110" cy="70" r="9"/><circle cx="50" cy="110" r="9"/><circle cx="200" cy="124" r="9"/><circle cx="240" cy="205" r="9"/><circle cx="290" cy="175" r="9"/></svg><div class="ph"><div><h2>${CL() ? 'Bonjour ' + ME().split(' ')[0] : CFG.company || 'Tableau de bord'}</h2><p class="day">${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>${prim()}</div>${kpis()}</div>`;

  let shown = '';
  function draw() {
    if (bulk) return;
    if (!isView(S.view) || !allowed(S.view)) S.view = 'bord';
    root.toggleAttribute('data-nf', !CAN('fact'));
    try {
      shell();
      if (!ready()) return;
      const neuf = shown !== S.view;
      render(
        $('main'),
        h`${S.view === 'bord' && (D.repairs.length || D.invoices.length) ? hero() : h`<div class="ph"><h2>${VIEWS.find(v => v[0] === S.view)[1]}</h2>${prim()}</div>`}${V[S.view]()}`,
        neuf
      );
      shown = S.view;
      chart();
    } catch (e) {
      console.error(e);
      shown = '';
      render(
        $('main'),
        h`<div class="empty"><h2>Cette page n’a pas pu s’afficher</h2><p>Vos données ne sont pas touchées. Rechargez la page ; si cela continue, ouvrez une autre rubrique.</p></div>`,
        true
      );
    }
  }
  /* ---------- fiches ---------- */
  const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
  const put = (o, p, v) => {
    const k = p.split('.'),
      l = k.pop();
    k.reduce((a, x) => a[x], o)[l] = v;
  };
  const F = (t, p, o = {}) => {
    const v = get(S.edit.d, p) ?? '',
      id = 'f-' + p.replace(/\./g, '-'),
      at = h`id="${id}" data-p="${p}"`;
    return h`<label class="${o.c || ''}">${t}${o.sel ? h`<select ${at}>${opts(o.sel, v)}</select>` : o.area ? h`<textarea ${at}>${v}</textarea>` : h`<input ${at} type="${o.type || 'text'}"${o.n ? h` inputmode="decimal"` : ''}${o.list ? h` list="${o.list}"` : ''} value="${v}">`}</label>`;
  };
  const clientSel = () =>
    h`${F('Client', 'clientId', {
      c: 's3',
      sel: [
        ['', 'Choisir…'],
        ['+', 'Nouveau client'],
        ...D.clients
          .slice()
          .sort((a, b) => cmp(a.name, b.name))
          .map(c => [c.id, c.name])
      ]
    })}${S.edit.d.clientId === '+' ? h`${F('Nom du nouveau client', 'nc.name', { c: 's3' })}${F('Téléphone', 'nc.phone', { c: 's3', type: 'tel' })}${F('E-mail', 'nc.email', { c: 's3', type: 'email' })}` : ''}${callC(S.edit.d.clientId)}`;
  const callC = id => {
    const p = by('clients', id)?.phone;
    return p ? h`<p class="sm call">Appeler le client : ${tel(p)}</p>` : '';
  };
  const lines = (
    k,
    lab
  ) => h`<div class="ln sm soft" aria-hidden="true"><span>${lab}</span><span>Qté</span><span class="money">Prix HT</span><span></span></div>${(S.edit.d[k] || []).map((l, i) => h`<div class="ln"><input id="l${i}n" aria-label="Désignation" placeholder="Désignation" data-p="${k}.${i}.name" value="${l.name}"><input id="l${i}q" aria-label="Quantité" placeholder="Quantité" inputmode="decimal" data-p="${k}.${i}.qty" value="${l.qty}"><input class="money" id="l${i}p" aria-label="Prix unitaire HT" placeholder="Prix HT" inputmode="decimal" data-p="${k}.${i}.price" value="${l.price}"><button data-a="rm" data-k="${k}" data-i="${i}" aria-label="Retirer la ligne">×</button></div>`)}
 <div class="row"><select id="addp" data-k="${k}" aria-label="Ajouter une pièce du stock" style="flex:1 1 200px;width:auto"><option value="">Ajouter une pièce du stock…</option>${opts(
   D.parts
     .slice()
     .sort((a, b) => cmp(a.name, b.name))
     .map(p => [p.id, p.name + (p.ref ? ' ' + p.ref : '') + ' (stock : ' + stock(p) + ')'])
 )}</select><button data-a="add" data-k="${k}">Ajouter à la main</button></div>`;
  const totals = d => {
    const t = tot(d),
      s = sign(d),
      c = curOf(d);
    return h`<div><span>Total HT</span><span>${eur(t.ht * s, c)}</span></div><div><span>TVA ${num(d.vat)} %</span><span>${eur(t.tva * s, c)}</span></div><div class="big"><span>Total TTC</span><span>${eur(t.ttc * s, c)}</span></div>`;
  };
  const repLines = r => [
    ...(num(r.forfait) > 0
      ? [{ name: 'Réparation : ' + gear(r) + (r.serial ? ' (n° ' + r.serial + ')' : ''), qty: 1, price: num(r.forfait) }]
      : num(r.hours)
        ? [{ name: 'Main-d’œuvre : ' + gear(r) + (r.serial ? ' (n° ' + r.serial + ')' : ''), qty: num(r.hours), price: num(r.rate) }]
        : []),
    ...(r.parts || []).map(l => ({ name: l.name, qty: num(l.qty), price: num(l.price) }))
  ];
  const prev = e => {
    const q = fold(e.d.serial).trim(),
      L = q ? D.repairs.filter(r => r.id !== e.id && fold(r.serial).trim() === q) : [];
    return L.length
      ? h`<p class="note">Appareil déjà venu : ${L.map(r => r.no + ' (' + fd(r.received) + ', ' + (r.fault || 'panne non précisée') + ')' + (warr(r) >= today() ? ', encore sous garantie' : '')).join(' ; ')}</p>`
      : '';
  };
  const KP = { avant: 'Avant réparation', interieur: 'À l’intérieur', apres: 'Après réparation', photo: 'Photos de la pièce' };
  const photos = ks =>
    ph
      ? h`<h3>${ic('photo')}Photos</h3><div class="phs ${ks.length < 2 ? 'one' : ''}">${ks.map(k => h`<section>${ks.length > 1 ? h`<b>${KP[k]}</b>` : ''}<div class="tb">${(S.edit.d.photos || []).filter(x => x.k === k).map(x => h`<div><button class="z" data-a="zoom" data-id="${x.id}" aria-label="Agrandir la photo"><img data-ph="${x.id}" alt="${KP[k]}"></button><button class="x" data-a="rmph" data-id="${x.id}" aria-label="Retirer la photo">×</button></div>`)}</div><button data-a="addph" data-k="${k}">Ajouter une photo</button></section>`)}</div>`
      : '';
  const show = () =>
    document.querySelectorAll('img[data-ph]:not([src])').forEach(async i => {
      try {
        i.src = await ph.url(i.dataset.ph);
      } catch {
        i.alt = 'Photo indisponible';
      }
    });
  const drop = L => {
    for (const i of L) ph?.del(i).catch(() => {});
  };
  async function shrink(f) {
    const u = URL.createObjectURL(f),
      m = new Image();
    try {
      m.src = u;
      await m.decode();
    } catch {
      throw { user: 'Cette photo ne peut pas être lue. Utilisez une photo JPEG ou PNG.' };
    } finally {
      URL.revokeObjectURL(u);
    }
    let z = 1400,
      q = 0.8,
      b;
    do {
      const k = Math.min(1, z / Math.max(m.naturalWidth, m.naturalHeight)),
        c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(m.naturalWidth * k));
      c.height = Math.max(1, Math.round(m.naturalHeight * k));
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(m, 0, 0, c.width, c.height);
      b = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
      z *= 0.8;
      q = Math.max(0.6, q - 0.05);
    } while (b && b.size > 4e5 && z > 400);
    if (!b) throw { user: 'Cette photo ne peut pas être préparée.' };
    return b;
  }
  async function addPhotos(L) {
    const e = S.edit;
    if (!e || !ph || busy) return;
    busy = true;
    const n = L.length;
    let i = 0,
      m = '';
    try {
      for (const f of L) {
        err('Envoi de la photo ' + ++i + ' sur ' + n + '…', 1);
        const id = await ph.put(await shrink(f));
        if (S.edit !== e) {
          drop([id]);
          return;
        }
        (e.d.photos ??= []).push({ id, k: pk, at: today() });
        (e.np ??= []).push(id);
        dirty = true;
      }
    } catch (x) {
      m =
        x?.user ||
        (x?.code === 'quota_exceeded'
          ? 'L’espace de stockage est plein.'
          : 'La photo n’a pas été envoyée. Vérifiez la connexion et réessayez.');
    } finally {
      busy = false;
      if (S.edit === e) {
        dlg();
        err(m || 'Photos ajoutées. Enregistrez la fiche pour les garder.', !m);
      }
    }
  }
  const CC = [
    ['name', 'Nom de la pièce', /^(nom|piece|designation|article|produit|libelle|name|product|item)/],
    ['ref', 'Référence', /^(ref|code|sku|partnumber|pn$)/],
    ['qty', 'Quantité en stock', /^(q|stock|nombre|nbr|dispo)/],
    ['buy', 'Prix d’achat HT', /(achat|cout|cost|buy|purchase)/],
    ['sell', 'Prix de vente HT', /(vente|sell|sale|^prix|^price|^pu)/],
    ['min', 'Alerte à partir de', /(min|alerte|seuil)/],
    ['supplier', 'Fournisseur', /(fourn|supplier|vendor|marque)/],
    ['place', 'Emplacement', /(emplac|place|rayon|tiroir|etagere|location)/],
    ['notes', 'Notes', /(note|remarq|comment|description)/]
  ];
  const plain = t => fold(t).replace(/[^a-z0-9]/g, '');
  function csvRows(t) {
    t = t.replace(/^\ufeff/, '').replace(/^sep=.\r?\n/i, '');
    const f = t.split(/\r?\n/, 1)[0],
      sep = [';', '\t', ','].map(c => [f.split(c).length, c]).sort((a, b) => b[0] - a[0])[0][1],
      R = [];
    let r = [],
      c = '',
      q = false;
    for (let i = 0; i < t.length; i++) {
      const x = t[i];
      if (q) {
        if (x === '"') {
          if (t[i + 1] === '"') {
            c += '"';
            i++;
          } else q = false;
        } else c += x;
      } else if (x === '"' && !c.trim()) {
        q = true;
        c = '';
      } else if (x === sep) {
        r.push(c.trim());
        c = '';
      } else if (x === '\n') {
        r.push(c.trim());
        R.push(r);
        r = [];
        c = '';
      } else if (x !== '\r') c += x;
    }
    r.push(c.trim());
    R.push(r);
    return R.filter(r => r.some(Boolean));
  }
  function plan(d) {
    const M = new Map(),
      bad = [],
      col = k => (d.map[k] === '' ? -1 : +d.map[k]),
      byRef = new Map(),
      byName = new Map();
    for (const p of D.parts) {
      if (p.ref) byRef.set(plain(p.ref) || p.ref, p);
      byName.set(p.name.trim().toLowerCase(), p);
    }
    d.rows.forEach((r, i) => {
      const o = {},
        v = k => (col(k) < 0 ? '' : (r[col(k)] || '').trim());
      let ok = !!v('name');
      for (const [k] of CC) {
        const t = v(k);
        if (['qty', 'min', 'buy', 'sell'].includes(k)) {
          if (t) {
            const z = t.replace(/[^\d.,-]/g, '');
            if (!/\d/.test(z) || num(z) < 0) ok = false;
            else o[k] = num(z);
          }
        } else if (t) o[k] = t;
      }
      if (!ok) {
        bad.push(i + 2);
        return;
      }
      const key = o.ref ? 'r' + (plain(o.ref) || o.ref) : 'n' + o.name.toLowerCase(),
        old = o.ref ? byRef.get(plain(o.ref) || o.ref) : byName.get(o.name.toLowerCase());
      M.set(key, { o, old });
    });
    const all = [...M.values()];
    return { all, neu: all.filter(x => !x.old), upd: all.filter(x => x.old), bad, dup: d.rows.length - bad.length - all.length };
  }
  async function openCsv(f) {
    if (/\.xlsx?$/i.test(f.name))
      return say('C’est un fichier Excel. Dans Excel : Fichier, Enregistrer sous, CSV UTF-8. Puis importez ce fichier CSV.');
    const b = await f.arrayBuffer();
    let t;
    try {
      t = new TextDecoder('utf-8', { fatal: true }).decode(b);
    } catch {
      t = new TextDecoder('windows-1252').decode(b);
    }
    const R = csvRows(t);
    if (R.length < 2) return say('Ce fichier est vide ou n’a pas de ligne de titres.');
    if (R.length > 3001) return say('Ce fichier dépasse 3000 pièces. Coupez-le en plusieurs fichiers.');
    const head = R[0],
      map = {},
      took = new Set();
    for (const [k, , x] of CC) {
      const i = head.findIndex((c, i) => !took.has(i) && x.test(plain(c)));
      map[k] = i < 0 ? '' : String(i);
      if (i >= 0) took.add(i);
    }
    if (map.name === '') map.name = '0';
    say('');
    dirty = false;
    S.edit = { t: 'imp', id: null, d: { head, rows: R.slice(1), map, upd: '1' } };
    dirty = true;
    dlg();
  }
  /* fiches liées, ouvrables d'un clic */
  const links = (L, t, f, none) =>
    L.length
      ? h`<div class="lk2">${L.slice(0, 50).map(x => {
          const [a, b, c] = f(x);
          return h`<button data-a="jump" data-t="${t}" data-id="${x.id}"><span><b>${a}</b><span class="sm soft">${b}</span></span><span class="n">${c}</span></button>`;
        })}</div>`
      : h`<p class="soft">${none}</p>`;
  const T = {
    imp: {
      col: 'parts',
      title: () => 'Importer des pièces',
      body(e) {
        const d = e.d,
          p = plan(d),
          c = [['', ''], ...d.head.map((t, i) => [i, t || 'Colonne ' + (i + 1)])];
        c[0] = ['', 'Pas dans le fichier'];
        return h`<p>Vérifiez que chaque information vient de la bonne colonne.</p><div class="g" style="margin-top:14px">${CC.map(([k, t]) => F(t, 'map.' + k, { c: 's2', sel: c }))}${F(
          'Si la pièce existe déjà',
          'upd',
          {
            c: 's3',
            sel: [
              ['1', 'Mettre à jour le stock et les prix'],
              ['', 'Ne pas la toucher']
            ]
          }
        )}</div>
 <h3>${ic('liste')}Aperçu</h3><div class="scroll"><table><thead><tr><th>Pièce</th><th>Référence</th><th class="n">Stock</th><th class="n">Achat</th><th class="n">Vente</th></tr></thead><tbody>${p.all.slice(0, 6).map(({ o }) => h`<tr><td>${o.name}</td><td>${o.ref}</td><td class="n">${o.qty}</td><td class="n">${o.buy == null ? '' : eur(o.buy)}</td><td class="n">${o.sell == null ? '' : eur(o.sell)}</td></tr>`)}</tbody></table></div>
 <p style="margin-top:14px"><b>${p.neu.length}</b> nouvelles, <b>${p.upd.length}</b> déjà dans le stock.</p>${p.dup ? h`<p class="sm soft">${p.dup} lignes en double : la dernière compte.</p>` : ''}${p.bad.length ? h`<p class="sm red">${p.bad.length} lignes ignorées (nom vide ou nombre illisible) : ${p.bad.slice(0, 12).join(', ')}${p.bad.length > 12 ? '…' : ''}</p>` : ''}`;
      },
      foot: e => {
        const p = plan(e.d),
          n = p.neu.length + (e.d.upd ? p.upd.length : 0);
        return h`<button class="go" data-a="doimp"${n ? '' : h` disabled`}>Importer ${n} pièces</button>`;
      }
    },
    repair: {
      col: 'repairs',
      title: e => (e.id ? e.d.no + ' : ' + gear(e.d) : 'Nouvel appareil'),
      make: () => ({
        clientId: '',
        nc: { name: '', phone: '', email: '' },
        type: '',
        brand: '',
        model: '',
        serial: '',
        accessories: '',
        fault: '',
        diag: '',
        status: 0,
        received: today(),
        promised: '',
        urgent: '',
        parts: [],
        tech: '',
        techId: '',
        forfait: '',
        hours: '',
        rate: CFG.rate,
        warranty: CFG.warranty
      }),
      body(e) {
        const d = e.d;
        return h`${warr(d) ? h`<p class="note" style="margin-bottom:14px">${warr(d) >= today() ? 'Sous garantie jusqu’au ' : 'Garantie terminée le '}${fd(warr(d))}</p>` : ''}<div class="flux mini" role="group" aria-label="Étape">${STEPS.map((s, i) => h`<button class="${i <= +d.status ? 'on' : ''} ${i < +d.status ? 'pa' : ''}" data-a="st" data-s="${i}" aria-pressed="${i === +d.status}" aria-label="${s}"><b>${i < +d.status ? ic('ok') : i + 1}</b>${stepN(i)}</button>`)}</div><div class="g">${clientSel()}${F('Type d’appareil', 'type', { c: 's3', list: 'types' })}<datalist id="types">${opts(TYPES)}</datalist>${F('Marque', 'brand', { c: 's2 h' })}${F('Modèle', 'model', { c: 's2 h' })}${F('N° de série', 'serial', { c: 's2' })}<div id="prev">${prev(e)}</div>${F('Panne signalée par le client', 'fault', { area: 1 })}${F('Accessoires déposés (câbles, flight-case…)', 'accessories')}${F('Reçu le', 'received', { c: 's2 h', type: 'date' })}${F('Prêt prévu le', 'promised', { c: 's2 h', type: 'date' })}${F(
          'Priorité',
          'urgent',
          {
            c: 's2',
            sel: [
              ['', 'Normale'],
              ['1', 'Urgent']
            ]
          }
        )}${F('Technicien qui s’en occupe', 'techId', { c: 's3', sel: [['', 'Personne pour l’instant'], ...(d.techId && !MB.some(m => m.id === d.techId && m.etat === 'actif') ? [[d.techId, tname(d) || d.tech]] : []), ...actifs().map(m => [m.id, m.nom + (CL() && m.id === NUAGE.uid ? ' (moi)' : '')])] })}</div>
 ${photos(['avant', 'interieur', 'apres'])}<h3>${ic('atelier')}Réparation</h3><div class="g">${F('Diagnostic et travaux faits', 'diag', { area: 1 })}${F('Votre prix HT pour la réparation (si rempli, il remplace les heures)', 'forfait', { c: 'money', n: 1 })}${F('Heures de main-d’œuvre', 'hours', { c: 's3 h money', n: 1 })}${F('Prix HT par heure', 'rate', { c: 's3 h money', n: 1 })}${F('Garantie sur la réparation (mois)', 'warranty', { c: 's3', n: 1 })}</div><h3>${ic('pieces')}Pièces et suppléments</h3>${lines('parts', 'Désignation')}<div class="tot" id="tot">${this.tot(d)}</div>
 ${
   e.id
     ? h`<h3>${ic('factures')}Documents</h3><div class="row">${['devis', 'facture'].map(k => {
         const x = linked(e.id, k);
         return h`<button class="money" data-a="fromrep" data-k="${k}">${x ? 'Ouvrir ' + (k === 'devis' ? 'le devis' : 'la facture') : 'Créer ' + (k === 'devis' ? 'le devis' : 'la facture')}</button>`;
       })}<button data-a="sms">Copier le message « appareil prêt »</button></div>${d.history?.length ? h`<h3>${ic('date')}Suivi</h3><ol class="tl">${d.history.map((x, k) => h`<li><b>${x.a === 'tech' ? (x.n ? (x.n === x.par ? x.n + ' s’en occupe' : 'Confié à ' + x.n) : 'Plus de technicien') : k ? STEPS[x.s] : 'Appareil enregistré'}</b><br><span class="sm soft">${x.ts ? hm(x.ts) : fd(x.at)}${x.par ? ', par ' + x.par : ''}</span></li>`)}</ol>` : ''}`
     : ''
 }`;
      },
      tot: d => {
        const o = S.edit?.id && by('repairs', S.edit.id),
          N = {};
        for (const l of d.parts || []) if (l.partId) N[l.partId] = (N[l.partId] || 0) + num(l.qty);
        const miss = Object.keys(N)
          .map(k => by('parts', k))
          .filter(p => p && N[p.id] > stock(p) + (o?.parts || []).reduce((a, l) => a + (l.partId === p.id ? num(l.qty) : 0), 0));
        return h`${miss.length ? h`<p class="red sm">Stock insuffisant : ${miss.map(p => p.name).join(', ')}</p>` : ''}${CAN('fact') ? totals({ lines: repLines(d), vat: CFG.vat }) : ''}`;
      },
      check: d =>
        !d.clientId ? 'Choisissez un client.' : !(d.brand || d.model || d.type) ? 'Indiquez au moins le type, la marque ou le modèle.' : '',
      del: e =>
        D.invoices.some(d => d.repairId === e.id) ? 'Cette fiche a un devis ou une facture : elle ne peut pas être supprimée.' : ''
    },
    part: {
      col: 'parts',
      title: e => (e.id ? e.d.name : 'Nouvelle pièce'),
      make: () => ({ name: '', ref: '', supplier: '', place: '', qty: 0, min: 1, buy: '', sell: '', notes: '' }),
      body: () =>
        h`<div class="g">${F('Nom de la pièce', 'name', { c: 's3' })}${F('Référence', 'ref', { c: 's3' })}${F('Fournisseur', 'supplier', { c: 's3' })}${F('Emplacement (étagère, tiroir)', 'place', { c: 's3' })}${F('Quantité en stock maintenant', 'qty', { c: 's3 h', n: 1 })}${F('Alerte à partir de', 'min', { c: 's3 h', n: 1 })}${F('Prix d’achat HT', 'buy', { c: 's3 h money', n: 1 })}${F('Prix de vente HT', 'sell', { c: 's3 h money', n: 1 })}${F('Notes (appareils compatibles…)', 'notes', { area: 1 })}</div>${photos(['photo'])}`,
      check: d => (d.name.trim() ? '' : 'Donnez un nom à la pièce.'),
      del: e =>
        D.repairs.some(r => r.parts?.some(l => l.partId === e.id)) || D.invoices.some(r => r.lines?.some(l => l.partId === e.id))
          ? 'Cette pièce est utilisée dans une fiche ou une facture : elle ne peut pas être supprimée.'
          : ''
    },
    client: {
      col: 'clients',
      title: e => (e.id ? e.d.name : 'Nouveau client'),
      make: () => ({ name: '', phone: '', email: '', address: '', taxId: '', notes: '' }),
      body: e =>
        h`<div class="g">${F('Nom ou société', 'name')}${F('Téléphone', 'phone', { c: 's3', type: 'tel' })}${F('E-mail', 'email', { c: 's3', type: 'email' })}${callC(e.id)}${F('Adresse', 'address', { area: 1 })}${F('N° d’entreprise ou de TVA', 'taxId')}${F('Notes', 'notes', { area: 1 })}</div>${
          e.id
            ? h`<h3>${ic('atelier')}Appareils</h3>${links(
                D.repairs.filter(r => r.clientId === e.id).sort((a, b) => cmp(b.no, a.no)),
                'repair',
                r => [gear(r), r.no + ', ' + STEPS[r.status].toLowerCase(), fd(r.received)],
                'Aucun appareil.'
              )}${
                CAN('fact')
                  ? h`<h3>${ic('factures')}Factures</h3>${links(
                      D.invoices.filter(r => r.clientId === e.id).sort((a, b) => cmp(b.date, a.date)),
                      'invoice',
                      r => [KIND[r.kind] + ' ' + (r.no || '(brouillon)'), state(r)[0], eur(tot(r).ttc * sign(r), curOf(r))],
                      'Aucune facture.'
                    )}`
                  : ''
              }`
            : ''
        }`,
      check: d => (d.name.trim() ? '' : 'Donnez un nom au client.'),
      del: e =>
        [...D.repairs, ...D.invoices].some(r => r.clientId === e.id)
          ? 'Ce client a des appareils ou des factures : il ne peut pas être supprimé.'
          : ''
    },
    mb: {
      col: '',
      title: e => e.d.nom,
      body(e) {
        const d = e.d,
          me = d.id === NUAGE.uid,
          { now: L, done: f } = workOf(d),
          rt =
            d.role === 'admin'
              ? 'Peut tout voir et tout modifier.'
              : 'Appareils et clients' + (d.fact ? ', factures et prix' : '') + (d.stock ? ', stock' : '') + '.';
        return h`<div class="pe">${av(d.nom)}<span><b>${d.email}</b><span class="soft">${d.etat === 'suspendu' ? 'Accès suspendu' : (d.role === 'admin' ? 'Administrateur' : 'Équipe') + ' : ' + rt}</span></span></div>${
          ADM()
            ? h`<div class="g" style="margin-top:18px">${F('Nom complet', 'nom', { c: 's3' })}${F('Rôle dans l’entreprise', 'poste', { c: 's3' })}${
                me
                  ? h`<p class="sm soft">Vous ne pouvez pas retirer votre propre accès administrateur.</p>`
                  : h`${F('Accès', 'role', {
                      c: 's3',
                      sel: [
                        ['equipe', 'Équipe'],
                        ['admin', 'Administrateur']
                      ]
                    })}${d.role === 'admin' ? h`<p class="soft">Un administrateur a déjà tous les droits.</p>` : h`<div><label class="ck"><input type="checkbox" id="f-fact" data-p="fact"${d.fact ? h` checked` : ''}>Voir et faire les factures, voir les prix</label><label class="ck"><input type="checkbox" id="f-stock" data-p="stock"${d.stock ? h` checked` : ''}>Ajouter et modifier les pièces du stock</label></div>`}`
              }</div>`
            : h`<p style="margin-top:12px">${d.poste}</p>`
        }<h3>${ic('atelier')}En ce moment</h3>${L.length ? L.map(r => h`<p>${gear(r)}, ${STEPS[r.status].toLowerCase()}</p>`) : h`<p class="soft">Aucun appareil en cours.</p>`}<p style="margin-top:10px"><b>${f}</b> rendus ce mois-ci</p>`;
      },
      foot(e) {
        const d = e.d,
          me = d.id === NUAGE.uid,
          A_ = ADM();
        return h`${A_ ? h`<button class="go" data-a="mbsave">Enregistrer</button>` : ''}<button class="plus" data-a="plus" aria-label="Autres actions" aria-expanded="false">${ic('plusieurs')}</button><div class="mo"><button data-a="vtech" data-id="${d.id}">${ic('atelier')}Voir ses appareils</button>${A_ && !me ? (d.etat === 'actif' ? h`<button class="bad" data-a="mbsus" data-id="${d.id}">Suspendre son accès</button>` : h`<button data-a="mbre" data-id="${d.id}">Réactiver son accès</button><button class="bad" data-a="mbdel" data-id="${d.id}">Supprimer ce compte de l’équipe</button>`) : ''}</div>`;
      }
    },
    tech: {
      col: 'techs',
      title: e => (e.id ? e.d.name : 'Nouveau technicien'),
      make: () => ({ name: '', poste: '', phone: '' }),
      body: () =>
        h`<div class="g">${F('Nom du technicien', 'name')}${F('Rôle dans l’entreprise', 'poste', { c: 's3', list: 'postes' })}<datalist id="postes">${opts(['Technicien réparation', 'Technicien son', 'Technicien lumière', 'Accueil et clients', 'Magasin et pièces', 'Gérant', 'Stagiaire'])}</datalist>${F('Téléphone', 'phone', { c: 's3', type: 'tel' })}</div>`,
      check: d => (d.name.trim() ? '' : 'Donnez un nom au technicien.'),
      del: e =>
        D.repairs.some(r => r.status < 5 && r.techId === e.id)
          ? 'Ce technicien a des appareils en cours : confiez-les d’abord à quelqu’un d’autre.'
          : ''
    },
    invoice: {
      col: 'invoices',
      title: e => KIND[e.d.kind] + ' ' + (e.d.no || '(brouillon)'),
      make: k => ({
        kind: k,
        no: '',
        clientId: '',
        nc: { name: '', phone: '', email: '' },
        date: today(),
        due: k === 'facture' ? today(num(CFG.days)) : '',
        vat: CFG.vat,
        lines: [],
        payments: [],
        notes: '',
        repairId: '',
        ref: '',
        state: k === 'devis' ? 'Envoyé' : ''
      }),
      locked: d => !!d.no && d.kind !== 'devis',
      body(e) {
        const d = e.d;
        if (this.locked(d)) {
          const s = sign(d),
            c = curOf(d),
            rest = due({ ...d, id: e.id }),
            cr = credits(e.id);
          return h`<p><b>${d.client?.name || cname(d.clientId)}</b>, ${KIND[d.kind].toLowerCase()} du ${fd(d.date)}${d.due ? ', à payer avant le ' + fd(d.due) : ''}</p>${d.refNo ? h`<p>Sur la facture ${d.refNo}</p>` : ''}<table style="margin-top:12px"><thead><tr><th>Désignation</th><th class="n">Qté</th><th class="n">Total HT</th></tr></thead><tbody>${d.lines.map(l => h`<tr><td>${l.name}</td><td class="n">${l.qty}</td><td class="n">${eur(rd(l.qty * l.price, c) * s, c)}</td></tr>`)}</tbody></table><div class="tot">${totals(d)}${d.kind === 'facture' ? h`${cr ? h`<div><span>Avoirs</span><span>${eur(-cr, c)}</span></div>` : ''}<div><span>Déjà payé</span><span>${eur(paid(d), c)}</span></div><div class="big"><span>Reste dû</span><span>${eur(rest, c)}</span></div>` : ''}</div>
 ${d.kind === 'facture' ? h`<h3>${ic('argent')}Paiements</h3>${d.payments.length ? '' : h`<p class="soft">Aucun paiement reçu.</p>`}${d.payments.map((p, i) => h`<div class="row sp"><span>${fd(p.date)}, ${p.how}</span><span>${eur(num(p.amount), c)} <button class="bad" data-a="rmpay" data-i="${i}">Retirer</button></span></div>`)}<div class="g" style="margin-top:8px"><label class="s2">Montant reçu<input id="pa" inputmode="decimal" data-keep value="${rest || ''}"></label><label class="s2">Date<input id="pd" type="date" data-keep max="${today()}" value="${today()}"></label><label class="s2">Moyen<select id="ph" data-keep>${opts(['Virement', 'Carte', 'Espèces', 'Chèque', 'Autre'])}</select></label></div><p class="sm soft" style="margin:6px 0">Pour un remboursement, saisissez un montant négatif.</p><button data-a="pay">Ajouter le paiement</button>` : ''}<p class="sm soft" style="margin-top:18px">Un document émis ne se modifie plus. Pour corriger une facture, créez un avoir.</p>`;
        }
        return h`<div class="g">${d.kind === 'avoir' ? h`<p>Avoir sur la facture <b>${d.refNo}</b> de ${cname(d.clientId)}. Gardez seulement les lignes à annuler.</p>` : clientSel()}${F('Date', 'date', { c: 's2 h', type: 'date' })}${d.kind !== 'avoir' ? F(d.kind === 'devis' ? 'Valable jusqu’au' : 'À payer avant le', 'due', { c: 's2 h', type: 'date' }) : ''}${F('TVA (%)', 'vat', { c: 's2', n: 1 })}${d.kind === 'devis' ? F('Réponse du client', 'state', { c: 's3', sel: ['Envoyé', 'Accepté', 'Refusé'] }) : ''}</div><h3>${ic('liste')}Lignes</h3>${lines('lines', 'Désignation')}<div class="tot" id="tot">${totals(d)}</div><div style="margin-top:14px">${F('Note sur le document', 'notes', { area: 1 })}</div>`;
      },
      tot: d => totals(d),
      check: d => (!d.clientId ? 'Choisissez un client.' : !d.lines.length ? 'Ajoutez au moins une ligne.' : ''),
      del: e => (e.d.no && e.d.kind !== 'devis' ? 'Un document émis ne se supprime pas : créez un avoir.' : '')
    }
  };
  /* fenêtre de la fiche ; sur la version en ligne, le bouton Retour du téléphone la ferme */
  let skip = 0,
    after = null,
    dlgOf = null;
  const then = () => {
    const f = after;
    after = null;
    f?.();
  };
  addEventListener('popstate', () => {
    if (skip) {
      if (!--skip) then();
      return;
    }
    if (!S.edit || history.state?.d) return;
    if (dirty || bulk) {
      history.pushState({ d: 1 }, '');
      err('Modifications non enregistrées. Enregistrez ou touchez la croix.');
      return;
    }
    leave(draw);
  });
  /* ferme la fiche, puis fait la suite une fois l'historique remis en place */
  function leave(f) {
    drop(S.edit?.np || []);
    S.edit = null;
    dirty = false;
    after = f || null;
    dlg();
  }
  function dlg() {
    const e = S.edit,
      D_ = $('dlg');
    if (!e) {
      dlgOf = null;
      if (D_.open) D_.close();
      if (CL() && history.state?.d) {
        skip++;
        history.back();
      } else then();
      return;
    }
    const t = T[e.t],
      lk = t.locked?.(e.d),
      i = e.t === 'invoice',
      neuf = dlgOf !== e,
      same = dlgOf && dlgOf.t === e.t && dlgOf.id === e.id,
      top = D_.scrollTop;
    const inv = i && e.d.kind !== 'devis',
      B = (a, t, c = '') => h`<button class="${c}" data-a="${a}">${t}</button>`,
      ro = e.t === 'part' && !CAN('stock');
    const main = ro
      ? []
      : lk
        ? [B('pdf', 'Télécharger le PDF', 'go')]
        : inv
          ? [B('save', 'Garder en brouillon'), B('issue', e.d.kind === 'avoir' ? 'Émettre l’avoir' : 'Émettre la facture', 'go')]
          : [B('save', 'Enregistrer', 'go')];
    const extra = [
      e.t === 'repair' && e.id && B('depot', 'Bon de dépôt (PDF)'),
      i && e.d.no && !lk && B('pdf', 'Télécharger le PDF'),
      i && e.id && e.d.kind === 'devis' && B('tofac', 'Transformer en facture'),
      i && lk && e.d.kind === 'facture' && !voided({ ...e.d, id: e.id }) && B('avoir', 'Créer un avoir'),
      i && lk && e.d.kind === 'facture' && due({ ...e.d, id: e.id }) > 0 && B('relance', 'Copier une relance'),
      e.id && !lk && (ADM() || (i && !e.d.no)) && B('del', 'Supprimer', 'bad')
    ].filter(Boolean);
    const g = e.id && t.col ? sig(by(t.col, e.id)) : '';
    render(
      D_,
      h`<div class="dh row sp"><h2 id="dt">${t.title(e)}</h2><button data-a="close" aria-label="Fermer"><span class="tx">Fermer</span></button></div><div class="db">${ro ? h`<p class="note">Lecture seule : demandez le droit « Stock » à un administrateur pour modifier les pièces.</p>` : ''}<fieldset${ro ? h` disabled` : ''}>${t.body(e)}</fieldset>${g ? h`<p class="sm soft sg">${g}</p>` : ''}</div><div class="df"><p id="err" role="alert"></p><div class="row fx">${
        t.foot
          ? t.foot(e)
          : h`${main}${extra.length ? h`<button class="plus" data-a="plus" aria-label="Autres actions" aria-expanded="false">${ic('plusieurs')}</button><div class="mo">${extra}</div>` : ''}`
      }</div></div>`,
      neuf
    );
    dlgOf = e;
    if (!D_.open) {
      D_.showModal();
      if (CL() && !history.state?.d) history.pushState({ d: 1 }, '');
    }
    if (neuf) D_.scrollTop = same ? top : 0;
    show();
  }
  function open(t, id, d) {
    const x = id ? clone(by(T[t].col, id)) : d;
    if (!x) return say('Cette fiche n’existe plus.');
    delete x.id;
    const q0 = t === 'part' && id ? stock(by('parts', id)) : 0;
    if (t === 'part' && id) x.qty = q0;
    if (t === 'repair' && x.tech && !x.techId) x.techId = '?';
    x.nc ??= { name: '', phone: '', email: '' };
    S.edit = { t, id: id || null, d: x, base: clone(x), q0 };
    dirty = !id && !!d && !!(d.repairId || d.ref || d.quote);
    dlg();
  }
  const err = (m, ok) => {
    const e = $('err');
    if (!e || !S.edit) return m ? say(m, ok) : undefined;
    e.textContent = m;
    e.style.color = ok ? 'var(--ok)' : '';
  };
  /* ---------- enregistrement ---------- */
  const why = e =>
    ({
      quota_exceeded: 'L’espace de stockage est plein : rien n’a été enregistré.',
      invalid_argument: 'Enregistrement refusé : ce compte n’a pas le droit de modifier.',
      conflict: 'Une autre personne vient de modifier cette fiche. Fermez-la et rouvrez-la, puis recommencez.'
    })[e?.code] || 'L’enregistrement n’a pas abouti. Vérifiez la connexion et réessayez.';

  /* une seule écriture à la fois */
  async function run(f) {
    if (busy) return;
    if (!db || !ready() || !cfgFresh || COL.some(c => !fresh[c]))
      return err('Vos données ne sont pas encore synchronisées. Réessayez dans un instant.');
    busy = true;
    root.toggleAttribute('data-busy', true);
    try {
      await f();
    } catch (e) {
      if (!e?.user && !e?.code) console.error(e);
      err(e?.user || why(e));
    } finally {
      busy = false;
      root.toggleAttribute('data-busy', false);
    }
  }
  const mint = c => db.collection(c).doc().id;
  async function write(col, id, d, pre) {
    const ref = db.collection(col).doc(id || mint(col)),
      old = by(col, ref.id),
      b = clone(d);
    delete b.id;
    b.upd = Math.max(Date.now(), (old?.upd || 0) + 1);
    b.modif = { par: ME(), ts: b.upd };
    if (!old) b.cree = b.modif;
    else if (old.cree) b.cree = old.cree;
    if (pre && db.numbered) b.no = await db.numbered(col, ref.id, b, pre + '-' + today().slice(0, 4), +d.no.split('-').pop());
    else if (db.guard) await db.guard(col, ref.id, b, old ? old.upd || 0 : null);
    else await ref.set(b);
    putD(col, { ...norm(col, b), id: ref.id });
    return ref.id;
  }
  const pull = async c => {
    const s = await db.collection(c).get();
    if (!s.metadata.fromCache) setD(c, docs(c, s));
  };
  const snapC = c => {
    const { name = '', address = '', taxId = '', email = '', phone = '' } = c || {};
    return { name, address, taxId, email, phone };
  };

  /* contrôles avant d'écrire */
  const stop = m => {
    throw { user: m };
  };
  const number = (v, t, lo = 0, hi = 1e9) => {
    if (!isNum(v)) stop(t + ' : « ' + v + ' » n’est pas un nombre.');
    const n = num(v);
    if (n < lo || n > hi)
      stop(t + (n < lo ? (lo === 0 ? ' : le nombre ne peut pas être négatif.' : ' : minimum ' + lo + '.') : ' : maximum ' + hi + '.'));
    return n;
  };
  const cleanLines = L =>
    L.filter(l => l.name.trim() || num(l.price)).map(l => {
      const name = l.name.trim() || stop('Écrivez une désignation pour chaque ligne.');
      if (String(l.qty ?? '').trim() === '') stop('Indiquez la quantité de « ' + name + ' ».');
      return { ...l, name, qty: number(l.qty, 'Quantité de « ' + name + ' »'), price: number(l.price, 'Prix de « ' + name + ' »', -1e9) };
    });
  /* même client déjà enregistré : même nom, ou même téléphone */
  const digits = p => str(p).replace(/\D/g, '').slice(-9);
  const twins = c => {
    const n = fold(c.name).trim(),
      p = digits(c.phone);
    return D.clients.filter(x => fold(x.name).trim() === n || (p.length > 7 && digits(x.phone) === p));
  };
  const warnTwin = (e, L) => {
    if (!L.length || e.twinOk) return;
    e.twinOk = true;
    stop(
      '« ' +
        L[0].name +
        ' »' +
        (L[0].phone ? ' (' + L[0].phone + ')' : '') +
        ' existe déjà. Utilisez cette fiche, ou enregistrez encore une fois pour en créer une autre.'
    );
  };
  /* Deux personnes sur la même fiche : chacun garde ses changements s'ils portent sur des champs différents. */
  function merge(e, d, cur) {
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b),
      skip = ['upd', 'modif', 'cree', 'nc', 'qty', 'history'];
    if (e.t === 'invoice') return false;
    const n = { ...d };
    for (const k of new Set([...Object.keys(cur), ...Object.keys(d)])) {
      if (skip.includes(k) || k === 'id' || eq(cur[k], e.base[k])) continue;
      if (k === 'techId' && e.base.techId === '?' && !cur.techId) continue;
      if (eq(d[k], e.base[k])) n[k] = clone(cur[k]);
      else if (!eq(d[k], cur[k])) return false;
    }
    if (cur.history) n.history = clone(cur.history);
    return n;
  }

  const PREP = {
    repair(e, d, old) {
      d.status = Math.min(5, Math.max(0, +d.status || 0));
      d.parts = cleanLines(d.parts);
      d.forfait = number(d.forfait, 'Votre prix HT') || '';
      d.hours = number(d.hours, 'Heures de main-d’œuvre');
      d.rate = number(d.rate, 'Prix HT par heure');
      d.warranty = number(d.warranty, 'Garantie', 0, 120);
      if (!d.received) stop('Indiquez la date de réception.');
      if (d.promised && d.promised < d.received) stop('La date prévue est avant la date de réception.');
      d.history ||= [];
      const same = !!old && (old.techId || '') === (d.techId === '?' ? '' : d.techId);
      if (d.techId === '?') d.techId = '';
      else d.tech = d.techId ? member(d.techId)?.nom || d.tech : '';
      if (!old || old.status !== d.status) d.history.push(ev(d.status));
      if (!same && (old?.tech || '') !== (d.tech || '')) d.history.push(evT(d.tech));
      if (d.status === 5 && old?.status !== 5) d.returned = today();
    },
    part(e, d, old) {
      const q = number(d.qty, 'Quantité en stock', -1e9);
      d.min = number(d.min, 'Alerte');
      d.buy = number(d.buy, 'Prix d’achat');
      d.sell = number(d.sell, 'Prix de vente');
      d.name = d.name.trim();
      /* on ajoute la différence : une pièce utilisée pendant la saisie reste comptée */
      d.in = Math.round((old ? num(old.in) + q - e.q0 : q) * 100) / 100;
      delete d.qty;
    },
    client(e, d) {
      d.name = d.name.trim();
      if (!e.id) warnTwin(e, twins(d));
    },
    tech(e, d) {
      d.name = d.name.trim();
    },
    invoice(e, d) {
      d.lines = cleanLines(d.lines);
      d.vat = number(d.vat, 'TVA', 0, 100);
      if (!d.lines.length) stop('Ajoutez au moins une ligne.');
      if (tot(d).ttc < 0) stop('Le total ne peut pas être négatif.');
      d.date ||= today();
      if (d.due && d.due < d.date)
        stop(
          d.kind === 'devis'
            ? 'La fin de validité est avant la date du devis.'
            : 'La date limite de paiement est avant la date de la facture.'
        );
    }
  };
  async function save(issue) {
    const e = S.edit,
      t = T[e.t];
    let d = clone(e.d),
      pre = '';
    const m = t.check(d);
    if (m) stop(m);
    const cur = e.id && by(t.col, e.id);
    if (e.id && !cur) stop('Cette fiche a été supprimée par une autre personne.');
    if (cur && (cur.upd || 0) !== (d.upd || 0)) d = merge(e, d, cur) || stop(why({ code: 'conflict' }));
    e.nid ??= e.id || mint(t.col);
    const nc = d.nc;
    delete d.nc;
    if (d.clientId === '+' && !nc.name.trim()) stop('Donnez un nom au nouveau client.');
    PREP[e.t](e, d, cur);
    if (d.clientId === '+') {
      const L = twins(nc),
        x = L.find(c => fold(c.name).trim() === fold(nc.name).trim() && digits(c.phone) === digits(nc.phone));
      if (!x) warnTwin(e, L);
      d.clientId =
        x?.id || (await write('clients', (e.ncid ??= mint('clients')), { address: '', taxId: '', notes: '', ...nc, name: nc.name.trim() }));
      e.d.clientId = d.clientId;
      e.d.nc = { name: '', phone: '', email: '' };
    }
    if (e.t === 'repair' && !e.id) {
      await pull('repairs');
      pre = 'R';
      d.no = by('repairs', e.nid)?.no || nextNo(D.repairs, 'R');
    }
    if (e.t === 'invoice' && (d.kind === 'devis' ? !d.no : issue)) {
      if (issue) {
        if (!CFG.company) stop('Remplissez d’abord le nom de votre entreprise dans Réglages.');
        if (d.date > today()) stop('La date de ce document ne peut pas être dans le futur.');
      }
      await pull('invoices');
      if (d.kind === 'avoir') {
        const f = by('invoices', d.ref);
        if (!f || tot(d).ttc > rd(tot(f).ttc - credits(f.id))) stop('L’avoir dépasse le montant restant de la facture.');
      }
      const old = by('invoices', e.nid);
      if (issue && old?.no) stop('Ce document est déjà émis. Fermez et rouvrez-le.');
      pre = { devis: 'D', avoir: 'A', facture: 'F' }[d.kind];
      d.no = old?.no || nextNo(D.invoices, pre);
      if (issue) d.from = clone(CFG);
    }
    if (d.no && e.t === 'invoice') d.client = snapC(by('clients', d.clientId));
    const id = await write(t.col, e.nid, d, pre),
      n = by(t.col, id),
      keep = new Set((n.photos || []).map(x => x.id)),
      np = e.np || [];
    e.id = id;
    e.np = [];
    e.d = { ...clone(n), nc: { name: '', phone: '', email: '' } };
    delete e.d.id;
    if (e.t === 'repair' && n.tech && !n.techId) e.d.techId = '?';
    e.base = clone(e.d);
    dirty = false;
    drop([...(cur?.photos || []).map(x => x.id), ...np].filter(x => !keep.has(x)));
    return id;
  }
  const line = () => ({ name: '', qty: 1, price: '' });
  /* ---------- PDF ---------- */
  /* petit générateur PDF A4 : Helvetica, encodage Windows-1252, unités en mm */
  const HW = [
      [
        278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
        278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667,
        611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833,
        556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 761, 556, 350, 222, 556, 333, 1000, 556, 556,
        333, 1000, 667, 333, 1000, 350, 611, 350, 350, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 350, 500, 667, 278,
        333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365,
        556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778,
        778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278,
        278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500
      ],
      [
        278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
        333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667,
        611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889,
        611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 761, 556, 350, 278, 556, 500, 1000, 556, 556,
        333, 1000, 667, 333, 1000, 350, 611, 350, 350, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 350, 500, 667, 278,
        333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365,
        556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778,
        778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278,
        278, 611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556
      ]
    ],
    CP = '€\x81‚ƒ„…†‡ˆ‰Š‹Œ\x8dŽ\x8f\x90‘’“”•–—˜™š›œ\x9džŸ';
  class Pdf {
    constructor() {
      this.p = [[]];
      this.im = [];
      this.i = 0;
      this.b = 0;
      this.s = 10;
      this.c = '0 0 0';
      this.f = '0 0 0';
      this.k = 72 / 25.4;
    }
    code(ch) {
      const i = CP.indexOf(ch);
      if (i >= 0) return 128 + i;
      const n = ch.codePointAt(0);
      return n < 256 && n > 31 ? n : 63;
    }
    odd(s) {
      return [...s].some(c => c !== '?' && this.code(c) === 63);
    }
    cv(s, z = 1) {
      const c = (this.k_ ??= document.createElement('canvas')),
        g = c.getContext('2d');
      g.direction = /^[^A-Za-zÀ-ÿ]*[\u0590-\u08ff]/.test(s) ? 'rtl' : 'ltr';
      g.textAlign = 'left';
      g.font = `${this.b ? 700 : 400} ${this.s * z}px "Noto Naskh Arabic",Tahoma,Arial,sans-serif`;
      return [c, g, g.measureText(s).width];
    }
    width(s) {
      if (this.odd(s)) return this.cv(s)[2] / this.k;
      return (([...s].reduce((a, c) => a + HW[this.b][this.code(c) - 32], 0) / 1000) * this.s) / this.k;
    }
    split(s, w) {
      const R = [];
      for (const l of s.split('\n')) {
        let c = '';
        for (let x of l.split(' ')) {
          const t = c ? c + ' ' + x : x;
          if (this.width(t) <= w) {
            c = t;
            continue;
          }
          if (c) R.push(c);
          while (this.width(x) > w) {
            let n = x.length - 1;
            while (n > 1 && this.width(x.slice(0, n)) > w) n--;
            R.push(x.slice(0, n));
            x = x.slice(n);
          }
          c = x;
        }
        R.push(c);
      }
      return R;
    }
    put(s) {
      this.p[this.i].push(s);
    }
    image(l, x, y, w, h) {
      let i = this.im.findIndex(q => q.src === l.src);
      if (i < 0) i = this.im.push(l) - 1;
      this.put(
        `q ${this.n(w * this.k)} 0 0 ${this.n(h * this.k)} ${this.n(x * this.k)} ${this.n(841.89 - (y + h) * this.k)} cm /I${i} Do Q`
      );
    }
    n(v) {
      return v.toFixed(2);
    }
    text(L, x, y, right) {
      L.forEach((l, i) => {
        const X = right ? x - this.width(l) : x;
        if (this.odd(l)) {
          const z = 4;
          let [c, g, w] = this.cv(l, z);
          c.width = Math.ceil(w) + 4;
          c.height = Math.ceil(this.s * 1.35 * z);
          g = c.getContext('2d');
          g.fillStyle = '#fff';
          g.fillRect(0, 0, c.width, c.height);
          this.cv(l, z);
          g.fillStyle = '#15171c';
          g.textBaseline = 'alphabetic';
          g.fillText(l, 2, this.s * z);
          const u = 1 / z / this.k;
          this.image(
            { src: c.toDataURL('image/jpeg', 0.92), w: c.width, h: c.height },
            X,
            y + i * this.s * 0.42 - this.s / this.k,
            c.width * u,
            c.height * u
          );
          return;
        }
        this.put(
          `BT /F${this.b + 1} ${this.s} Tf ${this.c} rg ${this.n(X * this.k)} ${this.n(841.89 - (y + i * this.s * 0.42) * this.k)} Td <${[...l].map(c => this.code(c).toString(16).padStart(2, '0')).join('')}> Tj ET`
        );
      });
    }
    rect(x, y, w, h) {
      this.put(`${this.f} rg ${this.n(x * this.k)} ${this.n(841.89 - (y + h) * this.k)} ${this.n(w * this.k)} ${this.n(h * this.k)} re f`);
    }
    box(x, y, w, h) {
      this.put(
        `0.75 0.83 0.88 RG 0.7 w ${this.n(x * this.k)} ${this.n(841.89 - (y + h) * this.k)} ${this.n(w * this.k)} ${this.n(h * this.k)} re S`
      );
    }
    path(p, c, w) {
      this.put(
        `${c} RG ${w} w 1 j 1 J ${p.map(([x, y], i) => this.n(x * this.k) + ' ' + this.n(841.89 - y * this.k) + (i ? ' l' : ' m')).join(' ')} S 0 J`
      );
    }
    ring(x, y, r, c, w) {
      const k = this.k,
        X = x * k,
        Y = 841.89 - y * k,
        R = r * k,
        q = R * 0.5523,
        n = v => this.n(v);
      this.put(
        `${c} RG 1 1 1 rg ${w} w ${n(X + R)} ${n(Y)} m ${n(X + R)} ${n(Y + q)} ${n(X + q)} ${n(Y + R)} ${n(X)} ${n(Y + R)} c ${n(X - q)} ${n(Y + R)} ${n(X - R)} ${n(Y + q)} ${n(X - R)} ${n(Y)} c ${n(X - R)} ${n(Y - q)} ${n(X - q)} ${n(Y - R)} ${n(X)} ${n(Y - R)} c ${n(X + q)} ${n(Y - R)} ${n(X + R)} ${n(Y - q)} ${n(X + R)} ${n(Y)} c B`
      );
    }
    cut(y) {
      this.put(
        `q [4 3] 0 d 0.55 0.55 0.55 RG 0.6 w ${this.n(10 * this.k)} ${this.n(841.89 - y * this.k)} m ${this.n(200 * this.k)} ${this.n(841.89 - y * this.k)} l S Q`
      );
    }
    line(x, y, X, Y) {
      this.put(
        `0.81 0.87 0.91 RG 0.6 w ${this.n(x * this.k)} ${this.n(841.89 - y * this.k)} m ${this.n(X * this.k)} ${this.n(841.89 - Y * this.k)} l S`
      );
    }
    page() {
      this.p.push([]);
      this.i = this.p.length - 1;
    }
    blob() {
      const o = [
        '<</Type/Catalog/Pages 2 0 R>>',
        `<</Type/Pages/Count ${this.p.length}/Kids[${this.p.map((_, i) => 5 + i * 2 + ' 0 R').join(' ')}]>>`,
        ...['Helvetica', 'Helvetica-Bold'].map(f => `<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>`)
      ];
      this.p.forEach((c, i) => {
        const t = c.join('\n');
        o.push(
          `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>${this.im.length ? `/XObject<<${this.im.map((_, q) => `/I${q} ${5 + this.p.length * 2 + q} 0 R`).join('')}>>` : ''}>>/Contents ${6 + i * 2} 0 R>>`,
          `<</Length ${t.length}>>\nstream\n${t}\nendstream`
        );
      });
      for (const m of this.im) {
        const b = atob(m.src.split(',')[1]);
        o.push(
          `<</Type/XObject/Subtype/Image/Width ${m.w}/Height ${m.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.length}>>\nstream\n${b}\nendstream`
        );
      }
      let r = '%PDF-1.4\n';
      const at = o.map((b, i) => {
          const a = r.length;
          r += `${i + 1} 0 obj\n${b}\nendobj\n`;
          return a;
        }),
        x = r.length;
      r += `xref\n0 ${o.length + 1}\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${o.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
      return new Blob([Uint8Array.from(r, c => c.charCodeAt(0))], { type: 'application/pdf' });
    }
  }
  const sane = s =>
    String(s ?? '')
      .replace(/[\u202f\u00a0]/g, ' ')
      .replace(/−/g, '-')
      .replace(/\r/g, '');
  async function give(name, data) {
    if (!dl) return err('Le téléchargement n’est pas disponible dans cette vue.');
    try {
      await dl.save({ filename: name, data });
    } catch {
      err('Fichier non enregistré : téléchargement refusé ou interrompu.');
    }
  }
  const pen =
    P =>
    (s, a, b, o = {}) => {
      P.b = o.b ? 1 : 0;
      P.s = o.s || 10;
      P.c = (o.c || [21, 23, 28]).map(v => (v / 255).toFixed(3)).join(' ');
      const L = P.split(sane(s), o.w || 180);
      P.text(L, a, b, o.r);
      return L.length * (o.s || 10) * 0.42;
    };
  const BL = '0.078 0.412 0.624',
    SK = '0.184 0.639 0.851',
    DP = '0.043 0.271 0.412',
    GR = [82, 92, 102],
    WH = [255, 255, 255];
  /* somme en toutes lettres, comme l'usage le demande sur les factures */
  const words = n => {
    const U = [
        'zéro',
        'un',
        'deux',
        'trois',
        'quatre',
        'cinq',
        'six',
        'sept',
        'huit',
        'neuf',
        'dix',
        'onze',
        'douze',
        'treize',
        'quatorze',
        'quinze',
        'seize',
        'dix-sept',
        'dix-huit',
        'dix-neuf'
      ],
      T = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
    const d = (n, end) => {
      if (n < 20) return U[n];
      if (n < 70 || (n >= 80 && false)) {
        const t = (n / 10) | 0,
          u = n % 10;
        return T[t] + (u === 1 ? ' et un' : u ? '-' + U[u] : '');
      }
      if (n < 80) return 'soixante' + (n === 71 ? ' et ' : '-') + U[n - 60];
      return n === 80 ? 'quatre-vingt' + (end ? 's' : '') : 'quatre-vingt-' + U[n - 80];
    };
    const c = (n, end) => {
      const k = (n / 100) | 0,
        x = n % 100;
      return [k ? (k > 1 ? U[k] + ' ' : '') + 'cent' + (k > 1 && !x && end ? 's' : '') : '', x ? d(x, end) : ''].filter(Boolean).join(' ');
    };
    if (!n) return U[0];
    const M = (n / 1e6) | 0,
      m = ((n % 1e6) / 1e3) | 0,
      x = n % 1e3;
    return [M ? c(M, 1) + ' million' + (M > 1 ? 's' : '') : '', m ? (m > 1 ? c(m, 0) + ' ' : '') + 'mille' : '', x ? c(x, 1) : '']
      .filter(Boolean)
      .join(' ');
  };
  const spell = (v, cur) => {
    const N = { MAD: ['dirham', 'centime'], EUR: ['euro', 'centime'] }[cur];
    v = Math.abs(v);
    if (!N || v >= 1e9) return '';
    const c = Math.round(v * 100),
      a = Math.floor(c / 100),
      b = c % 100;
    return (
      words(a) +
      (a >= 1e6 && a % 1e6 === 0 ? ' de' : '') +
      ' ' +
      N[0] +
      (a > 1 ? 's' : '') +
      (b ? ' et ' + words(b) + ' ' + N[1] + (b > 1 ? 's' : '') : '')
    );
  };
  /* en-tête commun : logo, circuit, titre, coordonnées */
  function top_(P, w, C, title, no) {
    for (const [p, c] of [
      [
        [
          [210, 7],
          [164, 7]
        ],
        SK
      ],
      [
        [
          [210, 11.5],
          [186, 11.5],
          [181, 16.5],
          [141, 16.5]
        ],
        BL
      ],
      [
        [
          [210, 16],
          [193, 16],
          [188, 21],
          [172, 21]
        ],
        SK
      ]
    ]) {
      P.path(p, c, 2.6);
      const [x, y] = p[p.length - 1];
      P.ring(x - 1.6, y, 1.6, c, 2.6);
    }
    let a = 14;
    if (LOGO) {
      const q = Math.min(58 / LOGO.w, 34 / LOGO.h);
      P.image(LOGO, 15, 9, LOGO.w * q, LOGO.h * q);
      a = 9 + LOGO.h * q + 6;
    } else a = 20;
    a += w(C.company || 'Atelier', 15, a, { b: 1, s: 13, w: 92 }) + 1;
    for (const t of [C.address, [C.phone, C.email].filter(Boolean).join('  '), C.taxId])
      if (t) a += w(t, 15, a, { w: 92, s: 9, c: GR }) + 0.5;
    w(title, 195, 36, { b: 1, s: 25, r: 1, w: 110, c: [20, 105, 159] });
    w(no, 195, 43, { b: 1, s: 12, r: 1, w: 90 });
    return Math.max(a, 48);
  }
  /* cadre client et cases d'information */
  function who_(P, w, cl, label, cells, y) {
    const L = [[cl.name, 1], [cl.address], [cl.phone], [cl.email], [cl.taxId]].filter(x => x[0]);
    let l = y + 12;
    w(label, 20, y + 5.5, { s: 9, c: GR });
    for (const [t, b] of L) l += w(t, 20, l, { b, s: b ? 12 : 10, w: 84 }) + 1.2;
    const H = Math.max(l - y + 1, cells.length * 8 + 4);
    P.box(15, y, 94, H);
    P.f = '0.93 0.96 0.98';
    P.rect(115, y, 80, H);
    let m = y + 8;
    for (const [k, v] of cells) {
      w(k, 120, m, { s: 9.5, c: GR, w: 40 });
      w(v, 190, m, { b: 1, r: 1, w: 50 });
      m += 8;
    }
    return y + H;
  }
  function pdf(x) {
    const P = new Pdf(),
      C = x.from,
      w = pen(P);
    let y = top_(P, w, C, x.title, x.no);
    y = who_(P, w, x.client, x.label, x.meta, y + 3) + 9;
    const room = n => {
      if (y + n > 266) {
        P.page();
        y = 22;
      }
    };
    const head = () => {
      P.f = BL;
      P.rect(15, y, 180, 9);
      w('Désignation', 19, y + 6, { b: 1, c: WH });
      w('Qté', 128, y + 6, { b: 1, r: 1, c: WH });
      w('Prix unitaire HT', 161, y + 6, { b: 1, r: 1, c: WH });
      w('Total HT', 191, y + 6, { b: 1, r: 1, c: WH });
      y += 15;
    };
    head();
    for (const l of x.lines) {
      P.b = 0;
      P.s = 10;
      const n = P.split(sane(l.name), 92).length * 4.2 + 4.6;
      if (y + n > 262) {
        P.page();
        y = 20;
        head();
      }
      w(l.name, 19, y, { w: 92 });
      w(String(l.qty).replace('.', ','), 128, y, { r: 1 });
      w(eur(l.price * x.s, x.cur), 161, y, { r: 1 });
      w(eur(rd(l.qty * l.price, x.cur) * x.s, x.cur), 191, y, { r: 1 });
      y += n;
      P.line(15, y - 5.8, 195, y - 5.8);
    }
    const say_ = x.words ? 'Arrêté' + (x.fem ? 'e la présente facture' : ' le présent document') + ' à la somme de : ' + x.words + '.' : '';
    room(x.totals.length * 8 + 18);
    let z = y + 2,
      t0 = y;
    for (const [k, v, g] of x.totals) {
      if (g) {
        z += 2;
        P.f = g === 2 ? DP : '0.93 0.96 0.98';
        P.rect(117, z - 5.2, 78, 9.5);
        w(k, 121, z + 1.2, { b: 1, s: 12, w: 40, c: g === 2 ? WH : undefined });
        w(eur(v, x.cur), 191, z + 1.2, { b: 1, s: 12, r: 1, c: g === 2 ? WH : undefined });
        z += 11;
      } else {
        w(k, 121, z, { w: 44, c: GR });
        w(eur(v, x.cur), 191, z, { r: 1 });
        z += 6.5;
      }
    }
    if (say_) {
      w(say_, 15, t0 + 2, { w: 92, s: 10 });
    }
    if (x.paidBadge) {
      P.box(15, t0 + 17, 40, 10);
      w(x.paidBadge, 20, t0 + 23.6, { b: 1, s: 12, c: [27, 110, 66] });
    }
    y = Math.max(z, t0 + (x.paidBadge ? 30 : 20)) + 6;
    for (const [k, v] of x.text)
      if (v) {
        P.b = 0;
        P.s = 10;
        const n = P.split(sane(v), 178).length * 4.2 + 11;
        room(n);
        w(k, 15, y, { b: 1, c: [20, 105, 159] });
        y += 5;
        y += w(v, 15, y) + 5;
      }
    room(34);
    for (const [k, a] of x.sign
      ? [
          ['Bon pour accord, signature du client', 15],
          ['Cachet et signature', 107]
        ]
      : [['Cachet et signature', 107]]) {
      w(k, a, y, { s: 9, c: GR });
      P.box(a, y + 2.5, 88, 24);
    }
    const N = P.p.length,
      ft =
        C.footer ||
        [C.company, C.address, C.phone, C.taxId]
          .filter(Boolean)
          .join(', ')
          .replace(/\s*\n\s*/g, ', ');
    for (let i = 1; i <= N; i++) {
      P.i = i - 1;
      P.line(15, 277, 195, 277);
      w(ft, 15, 282, { s: 8, c: GR, w: 160 });
      w((x.short || '') + '  ' + i + ' / ' + N, 195, 282, { s: 8, r: 1, c: GR, w: 40 });
      if (i > 1) w(x.title + ' ' + x.no, 195, 12, { s: 9, r: 1, c: GR });
    }
    return P.blob();
  }
  const invPdf = (d, id) => {
    const t = tot(d),
      s = sign(d),
      C = d.from || CFG,
      f = d.kind === 'facture',
      q = f ? due({ ...d, id }) : 0,
      T_ = [
        ['Total HT', t.ht * s],
        ['TVA ' + String(num(d.vat)).replace('.', ',') + ' %', t.tva * s],
        ['Total TTC', t.ttc * s, 2]
      ];
    if (f && (paid(d) || credits(id))) {
      if (credits(id)) T_.push(['Avoirs', -credits(id)]);
      if (paid(d)) T_.push(['Déjà payé', -paid(d)]);
      T_.push(['Reste dû', q, 1]);
    }
    return pdf({
      cur: curOf(d),
      from: C,
      title: KIND[d.kind],
      no: 'N° ' + d.no,
      short: d.no,
      label: f ? 'Facturé à' : d.kind === 'devis' ? 'Devis pour' : 'Avoir pour',
      meta: [
        ['Date', fd(d.date)],
        d.due && [d.kind === 'devis' ? 'Valable jusqu’au' : 'À payer avant le', fd(d.due)],
        d.refNo && ['Sur la facture', d.refNo],
        d.repairId && by('repairs', d.repairId) && ['Fiche de réparation', by('repairs', d.repairId).no]
      ].filter(Boolean),
      client: d.client,
      lines: d.lines,
      s,
      totals: T_,
      fem: f,
      words: spell(t.ttc, C.currency || 'MAD'),
      paidBadge: f && q <= 0 && paid(d) ? 'Payée' : '',
      text: [
        ['Note', d.notes],
        ['Paiement', f && q > 0 ? C.bank : '']
      ],
      sign: d.kind === 'devis'
    });
  };
  const jpg = async src => {
    const m = new Image();
    m.src = src;
    await m.decode();
    const c = document.createElement('canvas'),
      k = Math.min(1, 520 / m.naturalWidth, 390 / m.naturalHeight);
    c.width = Math.max(1, Math.round(m.naturalWidth * k));
    c.height = Math.max(1, Math.round(m.naturalHeight * k));
    c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
    return { src: c.toDataURL('image/jpeg', 0.8), w: c.width, h: c.height };
  };
  async function depPdf(d) {
    const P = new Pdf(),
      w = pen(P),
      C = CFG,
      G = GR,
      cl = snapC(by('clients', d.clientId)),
      lim = limit(d);
    let y = top_(P, w, C, 'Bon de dépôt', 'N° ' + d.no);
    const need = n => {
      if (y + n > 290) {
        P.page();
        y = 20;
      }
    };
    y =
      who_(
        P,
        w,
        cl,
        'Client',
        [
          ['Reçu le', fd(d.received)],
          ['Prêt prévu le', fd(d.promised) || 'À confirmer'],
          ...(lim ? [['À retirer avant le', fd(lim)]] : []),
          ...(d.cree?.par ? [['Reçu par', d.cree.par]] : [])
        ],
        y + 2
      ) + 9;
    w('Appareil', 15, y, { b: 1, s: 13, c: [20, 105, 159] });
    y += 3;
    P.line(15, y, 195, y);
    y += 6;
    for (const [k, t] of [
      ['Type', d.type],
      ['Marque et modèle', [d.brand, d.model].filter(Boolean).join(' ')],
      ['Numéro de série', d.serial || 'Non relevé'],
      ['Accessoires déposés', d.accessories || 'Aucun'],
      ['Panne signalée', d.fault || 'Non précisée']
    ])
      if (t) {
        P.b = 0;
        P.s = 10;
        const n = P.split(sane(t), 125).length * 4.2;
        need(n + 6);
        w(k, 15, y, { c: G, w: 50 });
        w(t, 68, y, { w: 125, b: k === 'Marque et modèle' });
        y += n - 1.4;
        P.line(15, y, 195, y);
        y += 5.6;
      }
    const I = [];
    for (const x of (d.photos || []).filter(x => x.k === 'avant').slice(0, 3))
      try {
        I.push(await jpg(await ph.url(x.id)));
      } catch {}
    if (I.length) {
      need(46);
      w('État à la réception', 15, y + 2, { b: 1, s: 11 });
      y += 6;
      I.forEach((m, i) => {
        const q = Math.min(56 / m.w, 36 / m.h);
        P.image(m, 15 + i * 62, y, m.w * q, m.h * q);
      });
      y += 42;
    }
    if (lim) {
      const f = t =>
          String(t || '')
            .replaceAll('{mois}', Math.round(num(C.depot)))
            .replaceAll('{date}', fd(lim)),
        A = f(C.clause),
        B = f(C.clauseAr);
      if (A || B) {
        P.b = 0;
        P.s = 10;
        const n1 = A ? P.split(sane(A), 168).length * 4.2 : 0,
          n2 = B ? P.split(sane(B), 168).length * 5.2 : 0,
          H = n1 + n2 + 15;
        need(H + 4);
        P.box(15, y, 180, H);
        w('Condition de retrait', 21, y + 7, { b: 1, s: 11 });
        let q = y + 13;
        if (A) q += w(A, 21, q, { w: 168 }) + 2;
        if (B)
          for (const t of P.split(sane(B), 168)) {
            w(t, 189, q, { r: 1, w: 175 });
            q += 5.2;
          }
        y += H + 8;
      }
    }
    need(30);
    w('Signature du client (lu et accepté)', 15, y, { s: 9, c: G, w: 85 });
    w('Cachet et signature de l’atelier', 107, y, { s: 9, c: G, w: 85 });
    P.box(15, y + 2.5, 88, 22);
    P.box(107, y + 2.5, 88, 22);
    y += 30;
    need(30);
    y = Math.max(y, 255);
    P.cut(y);
    w('Étiquette à coller sur l’appareil', 15, y + 5, { s: 8, c: G });
    w(d.no, 15, y + 15, { b: 1, s: 22, w: 80 });
    w('Reçu le ' + fd(d.received) + (lim ? ', à retirer avant le ' + fd(lim) : ''), 15, y + 22, { s: 9, c: G, w: 90 });
    let e = y + 10;
    for (const [t, b] of [[cl.name, 1], [cl.phone], [gear(d), 1], [d.serial && 'N° de série : ' + d.serial]])
      if (t) e += w(t, 112, e, { b, w: 82 }) + 1.2;
    return P.blob();
  }
  /* ---------- actions ---------- */
  const copy = async (b, s, t) => {
    try {
      await navigator.clipboard.writeText(s);
      const o = b.innerHTML;
      b.textContent = t;
      setTimeout(() => b.isConnected && (b.innerHTML = o), 2500);
    } catch {
      err('Copie impossible ici. Voici le texte :\n' + s, 1);
    }
  };
  const restore = async f => {
    let j;
    try {
      j = JSON.parse(await f.text());
      if (!COL.every(c => Array.isArray(j[c]) && j[c].every(x => /^[\w.~:@+-]{1,150}$/.test(x.id) && !/^\.+$/.test(x.id)))) throw 0;
    } catch {
      return say('Ce fichier n’est pas une sauvegarde de l’atelier.');
    }
    run(async () => {
      const set = (c, { id, ...d }) => db.collection(c).doc(id).set(d),
        L = COL.flatMap(c => j[c].filter(x => !(c === 'invoices' && by(c, x.id)?.no)).map(x => [c, x]));
      let n = 0;
      bulk = true;
      try {
        for (const [c, x] of L) {
          await set(c, x);
          if (++n % 10 === 0 || n === L.length) say('Restauration : ' + n + ' sur ' + L.length, 1);
        }
        if (!CL() && Array.isArray(j.techs)) for (const x of j.techs) if (/^[\w-]{1,150}$/.test(x.id)) await set('techs', x);
        if (j.reglages) await db.doc('config/main').set(cfgN(j.reglages));
        if (j.logo && LOGO_OK.test(j.logo.src)) await db.doc('config/logo').set({ src: j.logo.src, w: +j.logo.w, h: +j.logo.h });
        for (const c of COL) if (c !== 'invoices' || CAN('fact')) await pull(c);
        say('Sauvegarde restaurée : ' + L.length + ' fiches.', 1);
      } catch (e) {
        throw { user: n + ' fiches restaurées sur ' + L.length + '. ' + why(e) + ' Vous pouvez relancer la restauration.' };
      } finally {
        bulk = false;
        draw();
      }
    });
  };
  const LOGO_OK = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
  const trim = async l => {
    const m = new Image();
    m.src = l.src;
    await m.decode();
    const W = m.naturalWidth,
      H = m.naturalHeight,
      c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    g.drawImage(m, 0, 0);
    const p = g.getImageData(0, 0, W, H).data;
    let a = W,
      b = H,
      x = -1,
      y = -1;
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = (j * W + i) * 4;
        if (Math.min(p[k], p[k + 1], p[k + 2]) < 232) {
          if (i < a) a = i;
          if (i > x) x = i;
          if (j < b) b = j;
          if (j > y) y = j;
        }
      }
    if (x < 0) return l;
    a = Math.max(0, a - 6);
    b = Math.max(0, b - 6);
    x = Math.min(W, x + 7);
    y = Math.min(H, y + 7);
    if ((x - a) * (y - b) > W * H * 0.92) return l;
    c.width = x - a;
    c.height = y - b;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(m, -a, -b);
    return { src: c.toDataURL('image/jpeg', 0.94), w: c.width, h: c.height };
  };
  const setLogo = async f => {
    const u = URL.createObjectURL(f),
      m = new Image();
    try {
      m.src = u;
      await m.decode();
    } catch {
      return say('Cette image ne peut pas être lue. Utilisez un fichier PNG ou JPEG.');
    } finally {
      URL.revokeObjectURL(u);
    }
    const q = Math.min(1, 600 / m.naturalWidth, 300 / m.naturalHeight),
      c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(m.naturalWidth * q));
    c.height = Math.max(1, Math.round(m.naturalHeight * q));
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(m, 0, 0, c.width, c.height);
    const n = { src: c.toDataURL('image/jpeg', 0.88), w: c.width, h: c.height };
    run(async () => {
      await db.doc('config/logo').set(n);
      LOGO = n;
      say('');
      draw();
      toast('Logo enregistré');
    });
  };
  const arm = (b, t) => {
    if (b.dataset.armed) return true;
    b.dataset.armed = 1;
    const o = b.innerHTML;
    b.textContent = t;
    setTimeout(() => {
      if (b.isConnected) {
        b.innerHTML = o;
        delete b.dataset.armed;
      }
    }, 5000);
    return false;
  };
  const go = v => {
    S.view = v;
    S.max = PAGE;
    if (location.hash !== '#' + v) location.hash = v;
    scrollTo(0, 0);
    draw();
  };
  /* le stock vendu est aussi noté sur la pièce, pour les personnes qui ne voient pas les factures */
  const syncSales = async L => {
    for (const p of L) if (num(p.vente) !== sold(p.id)) await write('parts', p.id, { ...p, vente: sold(p.id) });
  };
  const A = {
    more() {
      S.max += 120;
      draw();
    },
    all() {
      S.all = !S.all;
      draw();
    },
    reset() {
      S.q = S.step = S.kind = S.tech = '';
      S.max = PAGE;
      draw();
    },
    jump(b) {
      if (dirty && !arm(b, 'Abandonner les changements ?')) return;
      drop(S.edit?.np || []);
      open(b.dataset.t, b.dataset.id);
    },
    cfgx() {
      cfgDraft = null;
      draw();
    },
    new(b) {
      if (!ready()) return;
      const t = b.dataset.t,
        i = t === 'facture' || t === 'devis';
      open(i ? 'invoice' : t, null, T[i ? 'invoice' : t].make(t));
    },
    open: b => open(b.dataset.t, b.dataset.id),
    close(b) {
      if (bulk) return;
      if (dirty && !arm(b, 'Abandonner ?')) return;
      leave(draw);
    },
    addph(b) {
      pk = b.dataset.k;
      $('pf').value = '';
      $('pf').click();
    },
    rmph(b) {
      const d = S.edit.d;
      d.photos = d.photos.filter(x => x.id !== b.dataset.id);
      dirty = true;
      dlg();
    },
    async zoom(b) {
      try {
        $('zi').src = await ph.url(b.dataset.id);
        $('zoom').showModal();
      } catch {
        err('Photo indisponible.');
      }
    },
    imp: () => {
      if (!ready()) return;
      $('cf').value = '';
      $('cf').click();
    },
    model: () =>
      give(
        'modele-pieces.csv',
        new Blob(['\ufeffNom;Référence;Quantité;Prix achat;Prix vente;Alerte;Fournisseur;Emplacement;Notes\r\n'], { type: 'text/csv' })
      ),
    doimp() {
      run(async () => {
        const e = S.edit,
          p = plan(e.d),
          L = [...p.neu, ...(e.d.upd ? p.upd : [])];
        let n = 0;
        bulk = true;
        try {
          for (const { o, old } of L) {
            const x = old
                ? clone(by('parts', old.id) || old)
                : { name: '', ref: '', supplier: '', place: '', in: 0, min: 1, buy: 0, sell: 0, notes: '' },
              { qty, ...z } = o;
            Object.assign(x, z);
            if (qty != null) x.in = qty + (old ? used(old.id) : 0);
            const id = old?.id || mint('parts');
            for (let k = 0; ; k++)
              try {
                await write('parts', id, x);
                break;
              } catch (q) {
                if (k > 3 || !['resource_exhausted', 'unavailable'].includes(q?.code)) throw q;
                await new Promise(r => setTimeout(r, 1500 * (k + 1)));
              }
            err('Import : ' + ++n + ' sur ' + L.length, 1);
          }
        } catch (q) {
          throw {
            user:
              n + ' pièces importées sur ' + L.length + '. ' + why(q) + ' Relancez l’import : les pièces déjà ajoutées seront mises à jour.'
          };
        } finally {
          bulk = false;
          draw();
        }
        leave(draw);
        toast('Import terminé : ' + n + ' pièces');
      });
    },
    mode2() {
      const m = isDark() ? 'light' : 'dark';
      root.dataset.mode = m;
      try {
        localStorage.setItem('atelier-mode', m);
      } catch {}
      shell();
    },
    unzoom: () => $('zoom').close(),
    out() {
      if (S.edit && dirty) return;
      window.NUAGE.logout();
    },
    kp(b) {
      const { v, f } = b.dataset;
      S.q = '';
      S.step = f;
      S.kind = v === 'factures' ? 'open' : '';
      if (v === 'atelier') {
        S.mode = 'flux';
        S.tech = '';
      }
      go(v);
    },
    mode() {
      S.mode = S.mode === 'board' ? 'flux' : 'board';
      S.step = '';
      draw();
    },
    add(b) {
      S.edit.d[b.dataset.k].push(line());
      dirty = true;
      dlg();
      $('l' + (S.edit.d[b.dataset.k].length - 1) + 'n').focus();
    },
    rm(b) {
      S.edit.d[b.dataset.k].splice(+b.dataset.i, 1);
      dirty = true;
      dlg();
    },
    save: () =>
      run(async () => {
        const e = S.edit,
          neu = !e.id && e.t === 'repair';
        await save();
        if (neu) {
          open('repair', e.id);
          draw();
          err('Appareil enregistré. Le bon de dépôt est prêt.', 1);
          A.depot();
          return;
        }
        if (e.t === 'invoice') {
          open('invoice', e.id);
          draw();
        } else leave(draw);
        toast('Enregistré');
      }),
    issue(b) {
      if (!arm(b, 'Émettre définitivement ?')) return;
      run(async () => {
        const id = await save(true),
          v = by('invoices', id);
        open('invoice', id);
        draw();
        await syncSales([...new Set(v.lines.map(l => l.partId))].map(k => by('parts', k)).filter(Boolean));
        draw();
      });
    },
    del(b) {
      const e = S.edit,
        m = T[e.t].del(e);
      if (m) return err(m);
      if (!arm(b, 'Supprimer définitivement ?')) return;
      run(async () => {
        const c = T[e.t].col;
        await db.collection(c).doc(e.id).delete();
        drop([...(by(c, e.id)?.photos || []).map(x => x.id), ...(e.np || [])]);
        setD(
          c,
          D[c].filter(x => x.id !== e.id)
        );
        e.np = [];
        leave(draw);
        toast('Supprimé');
      });
    },
    fromrep(b) {
      run(async () => {
        const id = await save();
        if (!(num(S.edit.d.forfait) > 0) && num(S.edit.d.hours) && !num(S.edit.d.rate))
          throw { user: 'Indiquez le prix HT par heure de main-d’œuvre.' };
        const k = b.dataset.k,
          x = linked(id, k);
        if (x) return open('invoice', x.id);
        const r = by('repairs', id),
          d = T.invoice.make(k);
        Object.assign(d, {
          clientId: r.clientId,
          repairId: id,
          lines: repLines(r),
          notes:
            'Réparation ' +
            r.no +
            ' : ' +
            gear(r) +
            (r.diag ? '\n' + r.diag : '') +
            (k === 'facture' && num(r.warranty) ? '\nGarantie sur la réparation : ' + r.warranty + ' mois' : '')
        });
        open('invoice', null, d);
        draw();
      });
    },
    tofac() {
      run(async () => {
        const id = await save(),
          q = by('invoices', id),
          x =
            (q.repairId && linked(q.repairId, 'facture')) ||
            D.invoices.find(d => d.kind === 'facture' && d.quote === id && !(d.no && voided(d)));
        if (x) return open('invoice', x.id);
        if (q.state !== 'Accepté') await write('invoices', id, { ...q, state: 'Accepté' });
        const d = T.invoice.make('facture');
        Object.assign(d, { clientId: q.clientId, repairId: q.repairId, quote: id, vat: q.vat, lines: clone(q.lines), notes: q.notes });
        open('invoice', null, d);
      });
    },
    avoir() {
      const e = S.edit,
        x = e.d,
        p = D.invoices.find(d => d.kind === 'avoir' && d.ref === e.id && !d.no);
      if (p) return open('invoice', p.id);
      const d = T.invoice.make('avoir');
      Object.assign(d, { clientId: x.clientId, ref: e.id, refNo: x.no, vat: x.vat, lines: clone(x.lines), from: clone(x.from) });
      open('invoice', null, d);
    },
    pay(b) {
      const e = S.edit,
        o = by('invoices', e.id),
        c = curOf(o),
        v = rd(num($('pa').value), c),
        rest = due(o),
        on = $('pd').value || today();
      if (!isNum($('pa').value) || !v) return err('Indiquez un montant, en chiffres.');
      if (on > today()) return err('La date du paiement ne peut pas être dans le futur.');
      if (v < 0 && paid(o) + v < 0) return err('Le remboursement dépasse ce que le client a payé (' + eur(paid(o), c) + ').');
      if (v > rest && !b.dataset.armed) {
        arm(b, 'Confirmer quand même ?');
        return err(
          rest > 0 ? 'Il reste seulement ' + eur(rest, c) + ' à payer. Vérifiez le montant.' : 'Cette facture n’a plus rien à payer.'
        );
      }
      const p = { amount: v, date: on, how: $('ph').value };
      run(async () => {
        await write('invoices', e.id, { ...by('invoices', e.id), payments: [...by('invoices', e.id).payments, p] });
        open('invoice', e.id);
        draw();
        toast('Paiement ajouté');
      });
    },
    rmpay(b) {
      if (!arm(b, 'Confirmer ?')) return;
      const e = S.edit,
        p = JSON.stringify(e.d.payments[+b.dataset.i]);
      run(async () => {
        const o = by('invoices', e.id),
          i = o.payments.findIndex(x => JSON.stringify(x) === p);
        if (i >= 0) await write('invoices', e.id, { ...o, payments: o.payments.filter((_, k) => k !== i) });
        open('invoice', e.id);
        draw();
      });
    },
    pdf() {
      const f = () => {
        const d = by('invoices', S.edit.id),
          b = invPdf(d, S.edit.id);
        give(d.no + '.pdf', b);
      };
      if (dirty)
        run(async () => {
          await save();
          f();
          draw();
        });
      else f();
    },
    async depot() {
      if (dirty) return err('Enregistrez d’abord la fiche.');
      const d = by('repairs', S.edit.id);
      let b;
      try {
        b = await depPdf(d);
      } catch {
        return err('Le bon de dépôt n’a pas pu être créé. Réessayez.');
      }
      await give('Depot-' + d.no + '.pdf', b);
    },
    rest(b) {
      if (arm(b, 'Choisir le fichier et restaurer ?')) {
        $('rf').value = '';
        $('rf').click();
      }
    },
    take(b) {
      run(async () => {
        const r = by('repairs', b.dataset.id);
        if (!r) return;
        if (tname(r)) stop(tname(r) + ' s’en occupe déjà.');
        await write('repairs', r.id, { ...r, tech: ME(), techId: CL() ? NUAGE.uid : '', history: [...(r.history || []), evT(ME())] });
        draw();
      });
    },
    mbopen(b) {
      const m = member(b.dataset.id);
      if (m) {
        S.edit = { t: 'mb', id: null, d: clone(m) };
        dirty = false;
        dlg();
      }
    },
    mes() {
      S.tech = S.tech === NUAGE.uid ? '' : NUAGE.uid;
      draw();
    },
    menu() {
      const dk = isDark(),
        b = (a, i, t, x = '') => h`<button data-a="${a}" data-v="${x}">${ic(i)}${t}</button>`;
      $('mn').innerHTML = out(
        h`${CL() ? h`<div class="pe">${av(ME())}<span><b>${ME()}</b><span class="soft">${NUAGE.poste}</span></span></div>` : ''}${ADM() ? b('goto', 'reglages', 'Réglages', 'reglages') : ''}${b('mode2', dk ? 'soleil' : 'lune', dk ? 'Mode clair' : 'Mode sombre')}${CL() ? b('out', 'sortir', 'Se déconnecter') : ''}${b('mnx', 'fermer', 'Fermer le menu')}`
      );
      $('mn').showModal();
    },
    mnx() {},
    plus(b) {
      const x = b.closest('.fx');
      x.classList.toggle('open');
      b.setAttribute('aria-expanded', x.classList.contains('open'));
    },
    vtech(b) {
      const id = b.dataset.id,
        f = () => {
          S.tech = id;
          S.step = S.q = '';
          S.mode = 'flux';
          go('atelier');
        };
      if (!S.edit) return f();
      if (dirty && !arm(b, 'Abandonner les changements ?')) return;
      leave(f);
    },
    mbok(b) {
      const id = b.dataset.id;
      mbSet(id, { etat: 'actif', role: $('ac-' + id).value, fact: $('pf-' + id).checked, stock: $('ps-' + id).checked }, 'Compte accepté');
    },
    mbno(b) {
      if (arm(b, 'Refuser cette demande ?')) mbSet(b.dataset.id, { etat: 'refuse', role: 'equipe' });
    },
    mbsus(b) {
      if (arm(b, 'Bloquer son accès ?')) mbSet(b.dataset.id, { etat: 'suspendu' }, 'Accès suspendu');
    },
    mbre(b) {
      mbSet(b.dataset.id, { etat: 'actif' }, 'Accès activé');
    },
    mbsave() {
      const d = S.edit.d,
        nom = String(d.nom || '').trim(),
        poste = String(d.poste || '').trim();
      if (!nom || !poste) return err('Écrivez le nom et le rôle.');
      mbSet(d.id, {
        nom: nom.slice(0, 60),
        poste: poste.slice(0, 60),
        role: d.id === NUAGE.uid ? 'admin' : d.role,
        fact: !!d.fact,
        stock: !!d.stock
      });
    },
    mbdel(b) {
      if (arm(b, 'Effacer ?'))
        run(async () => {
          const id = b.dataset.id;
          await db.collection('membres').doc(id).delete();
          MB = MB.filter(m => m.id !== id);
          touch();
          if (S.edit?.t === 'mb') leave(draw);
          else draw();
          toast('Compte supprimé');
        });
    },
    flux(b) {
      const x = b.dataset.s;
      S.step = S.view === 'atelier' && S.step === x ? '' : x;
      S.q = '';
      if (S.view !== 'atelier') S.tech = '';
      S.mode = 'flux';
      go('atelier');
    },
    next(b) {
      const r = by('repairs', b.dataset.id);
      if (r) move(r.id, Math.min(5, r.status + 1));
    },
    st(b) {
      S.edit.d.status = +b.dataset.s;
      dirty = true;
      dlg();
    },
    goto: b => go(b.dataset.v),
    logo: () => $('lf').click(),
    rmlogo(b) {
      if (!arm(b, 'Retirer le logo ?')) return;
      run(async () => {
        await db.doc('config/logo').delete();
        LOGO = null;
        draw();
      });
    },
    async order(b) {
      const G = {};
      for (const p of lows())
        (G[p.supplier || 'Sans fournisseur'] ??= []).push('- ' + p.name + (p.ref ? ' (réf. ' + p.ref + ')' : '') + ', reste ' + stock(p));
      await copy(
        b,
        Object.entries(G)
          .map(([k, v]) => k + '\n' + v.join('\n'))
          .join('\n\n'),
        'Liste copiée'
      );
    },
    async relance(b) {
      const d = S.edit.d;
      await copy(
        b,
        'Bonjour,\n\nSauf erreur de notre part, il reste ' +
          eur(due({ ...d, id: S.edit.id }), curOf(d)) +
          ' à régler sur la facture ' +
          d.no +
          ' du ' +
          fd(d.date) +
          (d.due ? ', à payer avant le ' + fd(d.due) : '') +
          '. Si votre paiement est déjà parti, ne tenez pas compte de ce message.\n\nMerci,\n' +
          (CFG.company || ''),
        'Relance copiée'
      );
    },
    async sms(b) {
      const d = S.edit.d,
        s =
          'Bonjour, votre appareil ' +
          gear(d) +
          ' (fiche ' +
          d.no +
          ') est prêt. Vous pouvez venir le récupérer à l’atelier.' +
          (CFG.phone ? ' Tél. ' + CFG.phone + '.' : '') +
          (CFG.company ? ' ' + CFG.company : '');
      await copy(b, s, 'Message copié');
    },
    cfg() {
      run(async () => {
        const c = {};
        for (const k in DEF) {
          const i = $('c-' + k);
          c[k] = typeof DEF[k] === 'number' ? number(i.value, i.closest('label').firstChild.textContent, ...LIMITS[k]) : i.value.trim();
        }
        if (!c.company) stop('Écrivez le nom de votre entreprise : il est obligatoire sur les factures.');
        await db.doc('config/main').set(c);
        CFG = cfgN(c);
        cfgDraft = null;
        say('');
        touch();
        draw();
        toast('Réglages enregistrés');
      });
    },
    bak: () =>
      give(
        'sauvegarde-atelier-' + today() + '.json',
        new Blob([JSON.stringify({ date: today(), reglages: CFG, logo: LOGO, ...D }, null, 1)], { type: 'application/json' })
      ),
    csv() {
      const q = v => {
          let s = String(v ?? '');
          if (/^[=+@\t\r]|^-(?![\d])/.test(s)) s = "'" + s;
          return '"' + s.replace(/"/g, '""') + '"';
        },
        n = v => String(v).replace('.', ','),
        R = [['Type', 'Numéro', 'Date', 'Client', 'Total HT', 'TVA', 'Total TTC', 'Payé', 'Reste dû', 'Devise', 'État']];
      for (const d of D.invoices.filter(d => d.no && d.kind !== 'devis').sort((a, b) => cmp(a.no, b.no))) {
        const t = tot(d),
          s = sign(d);
        R.push([
          KIND[d.kind],
          d.no,
          fd(d.date),
          d.client?.name,
          n(t.ht * s),
          n(t.tva * s),
          n(t.ttc * s),
          n(paid(d)),
          d.kind === 'facture' ? n(due(d)) : '',
          curOf(d),
          state(d)[0]
        ]);
      }
      give('factures-' + today() + '.csv', new Blob(['\ufeff' + R.map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv' }));
    }
  };
  const ev = s => ({ s, at: today(), ts: Date.now(), par: ME() }),
    evT = n => ({ a: 'tech', n: n || '', at: today(), ts: Date.now(), par: ME() });
  const redraw = () => {
    if (document.activeElement?.nodeName === 'SELECT' && !S.edit) document.activeElement.blur();
    draw();
  };
  const give2 = (id, tid) =>
    run(async () => {
      const r = by('repairs', id),
        m = member(tid);
      if (!r || !m) return;
      await write('repairs', id, { ...r, tech: m.nom, techId: m.id, history: [...(r.history || []), evT(m.nom)] });
    }).then(redraw);
  const mbSet = (id, ch, t) =>
    run(async () => {
      const m = member(id);
      if (!m) return;
      const { id: _, ...d } = m,
        n = { ...d, ...ch, decide: { par: ME(), ts: Date.now() } };
      await db.collection('membres').doc(id).set(n);
      MB = MB.map(x => (x.id === id ? { ...n, id } : x));
      touch();
      if (S.edit?.t === 'mb') {
        S.edit = { t: 'mb', id: null, d: clone({ ...n, id }) };
        dirty = false;
        dlg();
      }
      draw();
      toast(t || 'Enregistré');
    });
  const move = (id, s) =>
    run(async () => {
      const r = by('repairs', id);
      if (!r || r.status === s) return;
      const n = { ...r, status: s, history: [...(r.history || []), ev(s)] };
      if (s === 5) n.returned = today();
      await write('repairs', id, n);
      say('');
      toast(gear(n) + ' : ' + STEPS[s]);
    }).then(redraw);
  document.addEventListener('click', e => {
    const b = e.target.closest('button[data-a]');
    if (b) {
      if (b.closest('#mn')) $('mn').close();
      A[b.dataset.a]?.(b);
    } else if (e.target === $('mn')) $('mn').close();
  });
  let typing;
  document.addEventListener('input', e => {
    const t = e.target,
      p = t.dataset.p;
    if (p && S.edit) {
      put(S.edit.d, p, t.type === 'checkbox' ? t.checked : t.value);
      dirty = true;
      if ($('tot')) $('tot').innerHTML = out(T[S.edit.t].tot(S.edit.d));
      if (p === 'serial' && $('prev')) $('prev').innerHTML = out(prev(S.edit));
      if (p === 'clientId' || S.edit.t === 'imp' || (S.edit.t === 'mb' && p === 'role')) dlg();
    } else if (t.id.startsWith('c-')) {
      const first = !cfgDraft;
      (cfgDraft ??= {})[t.id.slice(2)] = t.value;
      if (first) draw();
    } else if (t.id === 'q') {
      S.q = t.value;
      S.max = PAGE;
      clearTimeout(typing);
      typing = setTimeout(draw, 90);
    }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.a === 'move') move(t.dataset.id, +t.value);
    else if (t.id === 'cf' && t.files[0]) openCsv(t.files[0]);
    else if (t.id === 'pf' && t.files.length) addPhotos([...t.files]);
    else if (t.id === 'rf' && t.files[0]) restore(t.files[0]);
    else if (t.id === 'lf' && t.files[0]) setLogo(t.files[0]);
    else if (t.id === 'fstep') {
      S.step = t.value;
      S.max = PAGE;
      draw();
    } else if (t.id === 'ftech') {
      S.tech = t.value;
      S.max = PAGE;
      draw();
    } else if (t.dataset.a === 'give') {
      if (t.value) give2(t.dataset.id, t.value);
    } else if (t.id === 'fkind') {
      S.kind = t.value;
      S.max = PAGE;
      draw();
    } else if (t.id === 'addp' && t.value) {
      const p = by('parts', t.value);
      t.value = '';
      if (!p) return;
      S.edit.d[t.dataset.k].push({ partId: p.id, name: p.name + (p.ref ? ' ' + p.ref : ''), qty: 1, price: p.sell });
      dirty = true;
      t.blur();
      dlg();
    }
  });
  $('dlg').addEventListener('cancel', e => {
    e.preventDefault();
    const b = $('dlg').querySelector('[data-a=close]');
    A.close(b);
  });
  let drag = null;
  document.addEventListener('dragstart', e => {
    const c = e.target.closest?.('.card');
    if (c) {
      drag = c.dataset.id;
      e.dataTransfer.setData('text/plain', drag);
    }
  });
  document.addEventListener('dragover', e => {
    const c = e.target.closest?.('.col');
    if (drag && c) {
      e.preventDefault();
      document.querySelectorAll('.over').forEach(x => x !== c && x.classList.remove('over'));
      c.classList.add('over');
    }
  });
  document.addEventListener('drop', e => {
    const c = e.target.closest?.('.col');
    if (drag && c) {
      e.preventDefault();
      move(drag, +c.dataset.s);
    }
  });
  document.addEventListener('dragend', () => {
    drag = null;
    document.querySelectorAll('.over').forEach(x => x.classList.remove('over'));
  });
  const route = () => {
    const v = location.hash.slice(1);
    if (!isView(v) || v === S.view) return;
    Object.assign(S, { view: v, q: '', step: '', kind: '', tech: '', max: PAGE, all: false });
    scrollTo(0, 0);
    draw();
  };
  addEventListener('hashchange', route);
  /* ---------- démarrage ---------- */
  const claude_ = async n => {
    try {
      return (await window.claude?.use(n)) ?? null;
    } catch {
      return null;
    }
  };
  async function start(s) {
    if (s?.S) {
      S = { ...S, ...s.S };
      dirty = !!s.dirty;
    }
    const here = () => {
      const v = location.hash.slice(1);
      if (isView(v)) S.view = v;
      shell();
    };
    here();
    let rest = !!S.edit;
    claude_('downloads').then(x => (dl = x));
    db = await claude_('db');
    here();
    let slow = false,
      note = false;
    const wait = setTimeout(() => {
      slow = true;
      say('Vos données ne répondent pas encore. Vérifiez la connexion : elles s’afficheront dès que possible.');
    }, 10000);
    if (CL()) ph = await claude_('photos');
    else
      claude_('assets').then(a => {
        if (!a) return;
        ph = { put: async b => (await a.upload(b)).id, url: async i => '/_blob/' + encodeURIComponent(i), del: i => a.delete(i) };
        if (S.edit) dlg();
      });
    if (!db) {
      clearTimeout(wait);
      render(
        $('main'),
        h`<div class="empty"><h2>Données indisponibles</h2><p>Reconnectez-vous pour voir et enregistrer vos fiches.</p></div>`,
        true
      );
      return;
    }
    let synced = false;
    const got = () => {
      if (!ready()) return;
      const all = COL.every(c => fresh[c]);
      if (all) {
        clearTimeout(wait);
        if (slow) {
          slow = false;
          say('');
        }
      }
      draw();
      if (rest) {
        rest = false;
        dlg();
      }
      /* rattrape un stock vendu resté en retard après une coupure */
      if (all && cfgFresh && !synced && CL() && CAN('fact')) {
        synced = true;
        syncSales(D.parts).catch(() => {});
      }
    };
    const bad = e => {
      clearTimeout(wait);
      say(
        CL() && e?.code === 'invalid_argument'
          ? 'Accès refusé par la base de données. Vérifiez que le dernier fichier firestore.rules est publié dans Firebase.'
          : 'Connexion aux données perdue. Fermez puis rouvrez la page.'
      );
    };
    for (const c of COL)
      if (c === 'invoices' && !CAN('fact')) seen[c] = fresh[c] = true;
      else
        db.collection(c).onSnapshot(s => {
          setD(c, docs(c, s));
          seen[c] = true;
          fresh[c] = !s.metadata.fromCache || fresh[c];
          got();
        }, bad);
    if (!CL())
      db.collection('techs').onSnapshot(
        s => {
          setD('techs', docs('techs', s));
          draw();
        },
        () => {}
      );
    else
      db.collection('membres').onSnapshot(
        s => {
          const n = docs('membres', s),
            nw = mbSeen && ADM() ? n.filter(m => m.etat === 'attente' && !MB.some(o => o.id === m.id)) : [];
          MB = n;
          touch();
          if (S.edit?.t === 'mb' && !dirty) {
            const m = member(S.edit.d.id);
            if (!m) leave();
            else {
              S.edit.d = clone(m);
              dlg();
            }
          }
          if (!s.metadata.fromCache) mbSeen = true;
          if (nw.length) {
            note = true;
            say(
              'Nouvelle demande de compte : ' +
                nw.map(m => m.nom + ' (' + m.poste + ')').join(', ') +
                '. Ouvrez la page Techs pour accepter ou refuser.',
              1
            );
          } else if (note && !waiting().length) {
            note = false;
            say('');
          }
          draw();
        },
        () => {}
      );
    db.doc('config/logo').onSnapshot(
      s => {
        const l = s.exists && s.data();
        LOGO = l && LOGO_OK.test(l.src) ? { src: l.src, w: +l.w, h: +l.h } : null;
        draw();
        const o = LOGO;
        if (o)
          trim(o)
            .then(t => {
              if (LOGO !== o) return;
              LOGO = t;
              draw();
            })
            .catch(() => {});
      },
      () => {}
    );
    db.doc('config/main').onSnapshot(s => {
      CFG = cfgN(s.exists ? s.data() : {});
      cfgSeen = true;
      cfgFresh ||= !s.metadata.fromCache;
      touch();
      got();
    }, bad);
  }

  /* la page peut rester ouverte toute la nuit : retards et dates se remettent à jour au changement de jour */
  let jour = today();
  const newDay = () => {
    if (jour === today()) return;
    jour = today();
    touch();
    draw();
  };
  setInterval(newDay, 60000);
  document.addEventListener('visibilitychange', newDay);
  darkMedia.addEventListener('change', shell);
  if (CL()) {
    addEventListener('offline', () =>
      say('Pas de connexion internet. Vous pouvez lire vos fiches ; attendez son retour pour enregistrer.')
    );
    addEventListener('online', () => {
      say('');
      toast('Connexion revenue');
    });
    addEventListener('beforeunload', e => {
      if ((S.edit && dirty) || cfgDraft || busy) e.preventDefault();
    });
  }

  window.claude?.hot?.snapshot?.(() => ({ S, dirty }));
  if (window.claude?.hot?.ready) window.claude.hot.ready(start);
  else start(window.claude?.hot?.data);
}
