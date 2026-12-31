/* Pieces every area uses. */
/** The menu on a phone: slides over the page at 90% of the width, same content as the sidebar. */
const menuFor = (a) =>
  shell(a, 'overview', SCREENS[`${a}/overview`].render('')) +
  `<a class="veil" href="#${a}/overview" aria-label="Close menu" tabindex="-1"></a><section class="sheet" role="dialog" aria-modal="true" aria-label="Menu" data-back="${a}/overview"><a class="btn plain icon close" href="#${a}/overview" aria-label="Close menu">${ic('x')}</a>${brand(a)}<nav class="nav" aria-label="All pages">${navList(a, 'overview')}</nav>${account(a)}</section>`;
def(
  'shared/menu',
  'Phone menu',
  {
    '': 'Manager',
    reception: 'Reception',
    production: 'Production',
    dispatch: 'Dispatch',
    admin: 'Business admin',
    manager: 'Manager, from a page',
  },
  (s) => menuFor(NAV[s] ? s : 'manager')
);
def(
  'shared/account',
  'Sidebar and account menu',
  { '': 'Owner', manager: 'Manager', reception: 'Reception' },
  (s) => {
    const a = NAV[s] ? s : 'admin';
    return shell(a, 'overview', SCREENS[`${a}/overview`].render(''), true);
  }
);
def(
  'shared/splash',
  'Screen after login',
  { '': 'With a logo', nologo: 'No logo yet' },
  (s) =>
    `<main class="splash"><div>${s ? '<img src="mark.svg" alt="" width="72" height="72">' : '<span class="orgmark huge" aria-hidden="true">TA</span>'}<h1>${ORG}</h1><p class="muted" role="status">Opening your workspace…</p><i class="load" aria-hidden="true"></i></div><p class="powered"><img src="mark.svg" alt="" width="20" height="20">Cadence</p></main>`
);
def(
  'shared/states',
  'Page states',
  { '': 'All' },
  () => `<main>${head('Page states', { p: 'Every list and page uses these same messages.' })}
  <div class="cols even">${panel('Nothing yet', state('No orders yet', 'Take the first order of the day to start this list.', btn('New order', 'reception/order-new', 'primary')))}${panel('Failed to load', state('Couldn’t load orders', 'Check your connection, then try again. Nothing you saved is lost.', btn('Try again')))}</div>
  ${panel('No access', state('This page is not part of your role', 'Ask your manager if you need it.', btn('Go to your overview', 'reception/overview')))}
  ${panel('No department yet', state('You have not been given a department', 'Ask the person who invited you to assign one, then sign in again.', btn('Sign out')))}
  ${note('You are offline', 'Your entries on this page are kept. Save again when the connection returns.', 'wait')}</main>`
);
def('shared/parts', 'Colours, type and controls', { '': 'All' }, () => {
  const sw = [
    ['Teal', '--teal', 'Main action, current page'],
    ['Ink', '--ink', 'Text'],
    ['Grey ink', '--ink-2', 'Labels, supporting text'],
    ['Canvas', '--canvas', 'Page background'],
    ['Panel', '--panel', 'Lists and forms'],
    ['Green', '--ok', 'Finished, matches'],
    ['Amber', '--wait', 'Waiting for someone'],
    ['Red', '--bad', 'Wrong, missing, refused'],
  ];
  return `<main>${head('Colours, type and controls', { p: 'One typeface, one accent. Green, amber and red only ever mean a status.' })}
  ${panel('Colours', `<div class="pad" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:16px">${sw.map(([a, b, c]) => `<div><div style="height:48px;border-radius:8px;border:1px solid var(--line);background:var(${b})"></div><b class="strong">${a}</b><div class="small muted">${c}</div></div>`).join('')}</div>`)}
  ${panel('Buttons', `<div class="pad acts" style="flex-wrap:wrap">${btn('Record batch', '', 'primary')}${btn('Cancel')}${btn('Reverse batch', '', 'danger')}${btn('Add material', '', 'plain', 'plus')}${off('Saving…')}</div>`)}
  ${panel('Fields', `<div class="pad fields two">${field('Amount', '4500', { num: 1, pre: '₦' })}${field('Flour used', '640', { num: 1, unit: 'kg', err: 'Only 408 kg in store' })}${field('Supplier', '', { opts: ['Lagos Flour Mills'] })}${field('Notes', '', { opt: 1 })}</div>`)}
  ${panel('Statuses', `<div class="pad acts" style="flex-wrap:wrap">${chip('Fulfilled', 'ok')}${chip('Awaiting payment', 'wait')}${chip('Cancelled', 'bad')}${chip('In Dispatch')}</div>`)}
  ${panel(
    'Balance line',
    `<div class="pad"><p class="muted" style="margin-bottom:12px">Shows how a figure was reached. Used wherever cash or stock has to add up.</p>${strip(
      [
        ['Opening float', '₦20,000.00'],
        ['Cash sales', '₦66,200.00', '+'],
        ['Repayments', '₦15,000.00', '+'],
        ['Paid out', '₦4,500.00', '−'],
        ['Should be in the drawer', '₦96,700.00', '=', 'total'],
      ]
    )}</div>`
  )}</main>`;
});
