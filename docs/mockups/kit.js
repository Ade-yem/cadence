/* Shared pieces for the mockups. Each maps to one component planned for packages/ui. */
const SCREENS = {};
let S = ''; // current state, for example "empty" or "error"

const def = (key, title, states, render) => (SCREENS[key] = { key, title, states, render });
const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] ?? ''}</svg>`;
const go = (to) => (to ? ` href="#${to}"` : '');
const btn = (text, to, kind = '', icon = '') =>
  to
    ? `<a class="btn ${kind}" href="#${to}">${icon && ic(icon)}${text}</a>`
    : `<button class="btn ${kind}" type="button">${icon && ic(icon)}${text}</button>`;
const off = (text) => `<button class="btn" type="button" disabled>${text}</button>`;
const chip = (text, kind = '') => `<span class="chip ${kind}">${text}</span>`;
const n = (v, cls = '') => `<span class="${cls}">${v}</span>`;
const sub = (a, b) => `${a}<span class="sub">${b}</span>`;

/** Page heading with one primary action at most. */
const head = (title, { p = '', acts = '', back } = {}) => `
  ${back ? `<a class="back" href="#${back[1]}">${ic('chevron-left')}${back[0]}</a>` : ''}
  <div class="head"><div><h1>${title}</h1>${p ? `<p>${p}</p>` : ''}</div>${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;

const panel = (title, body, right = '') =>
  `<section class="panel">${title ? `<header><h2>${title}</h2>${right}</header>` : ''}${body}</section>`;
const tabs = (items, on) =>
  `<nav class="tabs" aria-label="Views">${items.map(([t, to]) => `<a href="#${to}"${t === on ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
const search = (ph) =>
  `<div class="search">${ic('search')}<input type="search" aria-label="${ph}" placeholder="${ph}"></div>`;
const pick = (label, opts) =>
  `<div><select aria-label="${label}">${opts.map((o) => `<option>${o}</option>`).join('')}</select></div>`;
const bar = (body, count) =>
  `<div class="bar">${body}${count ? `<span class="count">${count}</span>` : ''}</div>`;
const pager = (text) =>
  `<div class="pager"><span>${text}</span><div><button class="btn" disabled>Previous</button><button class="btn">Next</button></div></div>`;

const state = (title, text, action = '') =>
  `<div class="state"><b>${title}</b><p>${text}</p>${action}</div>`;
const note = (title, text, kind = '', action = '') =>
  `<div class="note ${kind}"${kind === 'bad' ? ' role="alert"' : ''}>${ic(kind ? 'triangle-alert' : 'clock')}<div class="grow"><b>${title}</b>${text}</div>${action}</div>`;

/**
 * Table with loading, empty and failed states built in, so no page can forget one.
 * Column `m` is its place on a phone: t title, v value, s second line, c status, x hidden.
 */
const table = (cols, rows, { empty, foot, what = 'records' } = {}) => {
  if (S === 'error')
    return state(
      `Couldn't load ${what}`,
      'Check your connection, then try again. Nothing you saved is lost.',
      `<a class="btn" href="#${location.hash.slice(1).split('?')[0]}">Try again</a>`
    );
  if (S === 'empty' && empty) return state(...empty);
  const row = (r, tag = 'td') => {
    const cells = Array.isArray(r) ? r : r.cells;
    return `<tr${r.go ? ` data-go="${r.go}"` : ''}>${cells.map((c, i) => `<${tag} class="m-${cols[i].m ?? 'x'}${cols[i].n ? ' num' : ''}"${cols[i].p && c ? ` data-p="${cols[i].p} "` : ''}>${i === 0 && r.go ? `<a href="#${r.go}">${c}</a>` : c}</${tag}>`).join('')}</tr>`;
  };
  if (S === 'loading')
    rows = Array.from({ length: 6 }, () =>
      cols.map((_, i) => `<i style="width:${i ? 60 : 80}%"></i>`)
    );
  return `<table class="t${S === 'loading' ? ' skel' : ''}"${S === 'loading' ? ' aria-busy="true"' : ''}><thead><tr>${cols.map((c) => `<th class="${c.n ? 'num' : ''}">${c.h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => row(r)).join('')}</tbody>${foot && !S.match(/loading/) ? `<tfoot>${row(foot)}</tfoot>` : ''}</table>`;
};
const LIST = { '': 'With data', empty: 'Empty', loading: 'Loading', error: 'Failed to load' };

/** The balance line: a figure and the sums that produced it. */
const strip = (parts) =>
  `<dl class="strip">${parts.map(([l, v, op, k]) => `<div class="${k ?? ''}">${op ? `<span class="op" aria-hidden="true">${op}</span>` : ''}<dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

const facts = (rows) =>
  `<dl class="facts">${rows.map(([a, b, k]) => `<div class="${k ?? ''}"><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
const log = (rows) =>
  `<ul class="log">${rows.map(([t, x]) => `<li><time>${t}</time><div>${x}</div></li>`).join('')}</ul>`;

let fid = 0;
/** Field. The error sits under the input it belongs to and stays until it is fixed. */
const field = (label, value = '', o = {}) => {
  const id = `f${++fid}`;
  const at = `id="${id}"${o.err ? ` aria-invalid="true" aria-describedby="${id}e"` : ''}`;
  const input = o.opts
    ? `<select ${at}>${(value ? [] : [o.ph ?? 'Choose…'])
        .concat(o.opts)
        .map((x) => `<option${x === value ? ' selected' : ''}>${x}</option>`)
        .join('')}</select>`
    : o.area
      ? `<textarea ${at} placeholder="${o.ph ?? ''}">${value}</textarea>`
      : `<input ${at} type="${o.type ?? 'text'}" ${o.num ? 'inputmode="decimal"' : ''} value="${value}" placeholder="${o.ph ?? ''}" ${o.ro ? 'readonly' : ''}>`;
  const wrap = o.pre
    ? `<div class="unit pre"><span>${o.pre}</span>${input}</div>`
    : o.unit
      ? `<div class="unit">${input}<span>${o.unit}</span></div>`
      : input;
  return `<div class="f ${o.err ? 'err' : ''} ${o.span ? 'span' : ''}"><label for="${id}"${o.hide ? ' class="sr"' : ''}>${label}${o.opt ? ' <span class="opt">(optional)</span>' : ''}</label>${wrap}${o.err ? `<div class="msg" id="${id}e">${o.err}</div>` : o.hint ? `<div class="hint">${o.hint}</div>` : ''}</div>`;
};
const seg = (label, items, on) =>
  `<div class="f"><div class="lab">${label}</div><div class="seg" role="group" aria-label="${label}">${items.map(([t, to]) => `<a href="#${to}"${t === on ? ' aria-current="true"' : ''}>${t}</a>`).join('')}</div></div>`;
const check = (text, hint, on, type = 'checkbox') =>
  `<label class="check"><input type="${type}" ${on ? 'checked' : ''}><span>${text}${hint ? `<span class="hint">${hint}</span>` : ''}</span></label>`;

const drawer = (title, p, inner, foot, back, wide) =>
  `<a class="veil" href="#${back}" aria-label="Close" tabindex="-1"></a><section class="drawer ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${title}" data-back="${back}"><header><div><h2>${title}</h2>${p ? `<p class="muted">${p}</p>` : ''}</div>${`<a class="btn plain icon" href="#${back}" aria-label="Close">${ic('x')}</a>`}</header><div class="inner">${inner}</div>${foot ? `<footer>${foot}</footer>` : ''}</section>`;
const dialog = (title, p, body, foot, back) =>
  `<a class="veil" href="#${back}" aria-label="Close" tabindex="-1"></a><section class="dialog" role="dialog" aria-modal="true" aria-label="${title}" data-back="${back}"><h2>${title}</h2><p>${p}</p>${body}<footer>${foot}</footer></section>`;
const toast = (text) => `<div class="toast" role="status">${ic('check')}${text}</div>`;

/* Navigation per area: [heading, [key, label, icon, count]...] */
const NAV = {
  manager: {
    who: ['Adeyinka', 'Manager'],
    tabs: ['overview', 'orders', 'stock', 'finances'],
    items: [
      ['', ['overview', 'Overview', 'house']],
      [
        'Work',
        ['orders', 'Purchasing', 'truck'],
        ['stock', 'Stock', 'boxes'],
        ['batches', 'Batches', 'cooking-pot'],
        ['finances', 'Finances', 'wallet', 1],
        ['incidents', 'Incidents', 'triangle-alert', 2],
        ['shifts', 'Shifts', 'clock'],
      ],
      [
        'Set up',
        ['catalogue', 'Catalogue', 'tag'],
        ['suppliers', 'Suppliers', 'store'],
        ['customers', 'Customers', 'users'],
      ],
      ['Records', ['activity', 'Logs', 'history']],
    ],
  },
  production: {
    who: ['Adedayo', 'Production'],
    tabs: ['overview', 'batch', 'batches', 'shift'],
    items: [
      ['', ['overview', 'Overview', 'house']],
      [
        'Work',
        ['batch', 'Record batch', 'cooking-pot'],
        ['batches', 'Batch records', 'clipboard-list', 1],
        ['shift', 'Shift', 'clock'],
      ],
      ['Records', ['logs', 'Logs', 'history']],
    ],
  },
  dispatch: {
    who: ['Kamal', 'Dispatch'],
    tabs: ['overview', 'incoming', 'fulfil', 'stock'],
    items: [
      ['', ['overview', 'Overview', 'house']],
      [
        'Work',
        ['incoming', 'Incoming stock', 'truck', 1],
        ['fulfil', 'Orders to fulfil', 'package', 2],
        ['stock', 'Stock', 'boxes'],
        ['shift', 'Shift', 'clock'],
      ],
      ['Records', ['logs', 'Logs', 'history']],
    ],
  },
  reception: {
    who: ['Adeola', 'Reception'],
    tabs: ['overview', 'orders', 'customers', 'shift'],
    items: [
      ['', ['overview', 'Overview', 'house']],
      [
        'Work',
        ['orders', 'Orders', 'shopping-cart', 2],
        ['catalogue', 'Catalogue', 'tag'],
        ['customers', 'Customers', 'users'],
        ['credit', 'Credit', 'credit-card'],
        ['shift', 'Shift', 'clock'],
      ],
      ['Records', ['logs', 'Logs', 'history']],
    ],
  },
  admin: {
    who: ['Amaka', 'Owner'],
    tabs: ['overview', 'orders', 'inventory', 'finances'],
    items: [
      ['', ['overview', 'Overview', 'house']],
      [
        'Operations',
        ['orders', 'Orders', 'shopping-cart'],
        ['inventory', 'Stock', 'boxes'],
        ['procurement', 'Purchasing', 'truck'],
        ['production', 'Production', 'cooking-pot'],
        ['finances', 'Finances', 'wallet'],
        ['credits', 'Credit', 'credit-card'],
        ['shifts', 'Shifts', 'clock'],
        ['reports', 'Reports', 'chart-column'],
        ['logs', 'Logs', 'history'],
      ],
      [
        'Set up',
        ['catalogue', 'Catalogue', 'tag'],
        ['staff', 'Staff', 'users'],
        ['roles', 'Roles', 'shield'],
        ['departments', 'Departments', 'network'],
        ['branches', 'Branches', 'map-pin'],
      ],
      [
        'Business',
        ['profile', 'Business profile', 'building-2'],
        ['settings', 'Settings', 'settings'],
        ['subscription', 'Subscription', 'credit-card'],
      ],
    ],
  },
};
const SHORT = { batch: 'New batch', batches: 'Batches', incoming: 'Incoming', fulfil: 'To fulfil' };
/* Pages reached from another page light up their parent in the menu. */
const PARENT = {
  'manager/order-new': 'orders',
  'manager/deliveries': 'orders',
  'manager/delivery-new': 'orders',
  'reception/order-new': 'orders',
  'reception/order': 'orders',
  'reception/customer': 'customers',
  'reception/repayment': 'credit',
  'manager/shift': 'shifts',
  'dispatch/count': 'stock',
  'admin/plans': 'subscription',
  'admin/role-new': 'roles',
  'admin/staff-new': 'staff',
};

const navList = (area, page) =>
  NAV[area].items
    .map(
      ([h, ...links]) =>
        (h ? `<h2>${h}</h2>` : '') +
        links
          .map(
            ([k, l, i, c]) =>
              `<a href="#${area}/${k}"${k === page ? ' aria-current="page"' : ''}>${ic(i)}${l}${c ? `<span class="count">${c}<span class="sr"> waiting</span></span>` : ''}</a>`
          )
          .join('')
    )
    .join('');

/** Person at the foot of the menu: their name opens profile and settings, the button logs out. */
const account = (area, open) => {
  const [name, role] = NAV[area].who;
  return `<div class="who"><details class="acct"${open ? ' open' : ''}><summary><span class="face" aria-hidden="true">${name[0]}</span><span class="grow"><b>${name}</b><span>${role}</span></span>${ic('chevrons-up-down')}</summary><div class="menu"><a href="#${area}/me">${ic('circle-user')}Your profile</a>${area === 'admin' ? `<a href="#admin/settings">${ic('settings')}Settings</a>` : ''}<button type="button">${ic('log-out')}Log out</button></div></details><button class="btn plain icon" type="button" aria-label="Log out">${ic('log-out')}</button></div>`;
};
const ORG = 'Tally Artisan Bakery';
/** Cadence first, then whose bakery this is. */
const brand = (area) =>
  `<div class="brand"><img src="mark.svg" alt=""><b>Cadence</b></div><div class="org"><span class="orgmark" aria-hidden="true">TA</span><div><b>${ORG}</b><span>${area === 'admin' ? 'All branches' : 'Main Branch'}</span></div></div>`;

function shell(area, page, inner, menu) {
  const flat = NAV[area].items.flatMap(([, ...l]) => l);
  const t = NAV[area].tabs;
  return `<div class="app">
    <aside class="side">${brand(area)}<nav class="nav" aria-label="Main">${navList(area, page)}</nav>${account(area, menu)}</aside>
    <header class="topbar"><div class="brand"><img src="mark.svg" alt=""><div><b>Cadence</b><span>${ORG}</span></div></div></header>
    <main>${inner}</main>
    <nav class="tabbar" aria-label="Shortcuts">${t
      .map((k) => {
        const [, l, i] = flat.find((x) => x[0] === k);
        return `<a href="#${area}/${k}"${k === page ? ' aria-current="page"' : ''}>${ic(i)}${SHORT[k] ?? l}</a>`;
      })
      .join(
        ''
      )}<a href="#shared/menu?${area}"${t.includes(page) ? '' : ' aria-current="page"'}>${ic('menu')}Menu</a></nav>
  </div>`;
}

/** One day at a time, or any date. The same control on every page that can look back. */
const dayPick = (base, back, ahead) => {
  const arrow = (icon, label, to, stuck) =>
    to
      ? `<a class="btn icon" href="#${to}" aria-label="${label}">${ic(icon)}</a>`
      : `<button class="btn icon" type="button" aria-label="${label}"${stuck ? ' disabled' : ''}>${ic(icon)}</button>`;
  const earlier = SCREENS[base].states.day ? `${base}?day` : '';
  return `<div class="day" role="group" aria-label="Day">${arrow('chevron-left', 'Previous day', earlier)}<input type="date" aria-label="Day" value="${back ? '2026-12-29' : '2026-12-30'}" ${ahead ? '' : 'max="2026-12-30"'}>${arrow('chevron-right', 'Next day', back ? base : '', !back && !ahead)}${back ? btn('Today', base) : ''}</div>`;
};

const money = (v) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
/** One series over time. Hover or focus a bar for its figure; the table holds them all. */
const chart = (title, rows, fmt = money, axis = (v) => (v ? `₦${v / 1000}k` : '0')) => {
  const top = Math.max(...rows.map((r) => r[1]));
  const step = [1, 2, 2.5, 5, 10]
    .map((m) => m * 10 ** Math.floor(Math.log10(top / 2)))
    .find((x) => x * 3 >= top);
  const max = step * 3;
  return `<figure class="chart"><div class="plot" role="group" aria-label="${title}">${[3, 2, 1, 0].map((k) => `<span class="grid" style="bottom:${(k / 3) * 100}%"><span>${axis(k * step)}</span></span>`).join('')}<div class="colsx">${rows.map(([d, v, why]) => `<button type="button" class="colx" aria-label="${d}: ${why ?? fmt(v)}"><i style="height:${(v / max) * 100}%"></i>${why ? `<span class="none">${why}</span>` : ''}<span class="tip">${d}<b>${why ?? fmt(v)}</b></span></button>`).join('')}</div></div><div class="xaxis" aria-hidden="true">${rows.map(([d]) => `<span>${d}</span>`).join('')}</div><details class="astable"><summary>Show as a table</summary><table><tbody>${rows.map(([d, v, why]) => `<tr><td>${d}</td><td class="num">${why ?? fmt(v)}</td></tr>`).join('')}</tbody></table></details></figure>`;
};
const meter = (v, max) =>
  `<span class="meter" aria-hidden="true"><i style="width:${(v / max) * 100}%"></i></span>`;

function draw() {
  const [key, st = ''] = location.hash.slice(1).split('?');
  const screen = SCREENS[key] ?? SCREENS['reception/overview'];
  S = st;
  fid = 0;
  const [area, page] = screen.key.split('/');
  const inner = screen.render(st);
  document.title = `${screen.title} · Cadence mockup`;
  document.body.innerHTML = NAV[area] ? shell(area, PARENT[screen.key] ?? page, inner) : inner;
  scrollTo(0, 0);
  const box = [...document.querySelectorAll('[role=dialog]')].at(-1);
  (
    box?.querySelector('[aria-invalid], input:not([readonly]), select, textarea') ??
    box?.querySelector('footer .btn')
  )?.focus({ preventScroll: true });
  screen.live?.();
  parent.postMessage({ mock: screen.of ?? screen.key, state: st }, '*');
}
addEventListener('hashchange', draw);
addEventListener('DOMContentLoaded', draw);
addEventListener('click', (e) => {
  const row = e.target.closest('tr[data-go]');
  if (row && !e.target.closest('a,button')) location.hash = row.dataset.go;
});
addEventListener('keydown', (e) => {
  const back = [...document.querySelectorAll('[data-back]')].at(-1)?.dataset.back;
  if (e.key === 'Escape' && back) location.hash = back;
});
