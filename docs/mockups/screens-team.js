/* Pages every area shares: shifts, logs and your own profile. */
const TODAY = 'Wednesday 30 December';
const DUTY = [
  ['Reception', 'Adeola', '7:02 am', '', chip('On shift', 'ok')],
  ['Production', 'Adedayo', '6:00 am', '', chip('On shift', 'ok')],
  ['Dispatch', 'Kamal', '7:30 am', '', chip('On shift', 'ok')],
  ['Store', 'Adeyinka', '7:30 am', '', chip('On shift', 'ok')],
];
const PLAN = [
  ['Reception', 'Adeola', 'Tunde'],
  ['Production', 'Adedayo', ''],
  ['Dispatch', 'Kamal', ''],
  ['Store', 'Adeyinka', 'Ngozi'],
];
const HANDOVERS = [
  ['29 Dec, 10:52 pm', 'Reception', 'Tunde', 'Adeyinka', chip('Matched', 'ok')],
  ['29 Dec, 10:45 pm', 'Production', 'Adedayo', 'Adeyinka', chip('Matched', 'ok')],
  ['29 Dec, 10:31 pm', 'Dispatch', 'Kamal', 'Adeyinka', chip('1 loaf short', 'bad')],
  ['29 Dec, 5:06 pm', 'Reception', 'Adeola', 'Tunde', chip('Matched', 'ok')],
];
/** Who is working right now, one row per department. */
const onDuty = (base, act = true) =>
  table(
    [
      { h: 'Department', m: 't' },
      { h: 'On shift', m: 's' },
      { h: 'Since', m: 'x' },
      { h: 'Next', m: 'x' },
      { h: '', n: 1, m: act ? 'v' : 'c' },
    ],
    DUTY.map(([d, who, at, , st], i) => [
      d,
      who,
      at,
      PLAN[i][2] ? `${PLAN[i][2]}, 5:00 pm` : '<span class="neg">Nobody yet</span>',
      act && !PLAN[i][2] ? `<a href="#${base}?assign">Assign</a>` : st,
    ]),
    {
      what: 'shifts',
      empty: ['Nobody is on shift', 'Departments appear here when their lead opens a shift.'],
    }
  );
const handovers = (base) =>
  table(
    [
      { h: 'When', m: 't' },
      { h: 'Department', m: 's' },
      { h: 'Handed over by', m: 'x' },
      { h: 'Accepted by', m: 'x' },
      { h: 'Count', n: 1, m: 'v' },
    ],
    HANDOVERS.map((c) => ({ go: `${base}?handover`, cells: c })),
    {
      what: 'handovers',
      empty: ['No handovers yet', 'Each one is kept here with both people’s counts.'],
    }
  );
const slot = (base, who, name) =>
  who
    ? `<a class="slot" href="#${base}?assign"><span class="face" aria-hidden="true">${who[0]}</span>${who}</a>`
    : `<a class="slot open" href="#${base}?assign" aria-label="Assign someone to ${name}">${ic('plus')}Assign</a>`;
const teamShifts = (base) => (s) => {
  const bad = s === 'invalid';
  const view =
    s === 'schedule' || s === 'assign' || bad
      ? 'Schedule'
      : s === 'handovers' || s === 'handover'
        ? 'Handovers'
        : 'On duty now';
  return (
    head('Shifts', {
      p: 'Who is working in each department, and what they handed over.',
      acts:
        (base === 'manager/shifts' ? btn('My shift', 'manager/shift') : '') +
        btn('Assign a shift', `${base}?assign`, 'primary', 'plus'),
    }) +
    tabs(
      [
        ['On duty now', base],
        ['Schedule', `${base}?schedule`],
        ['Handovers', `${base}?handovers`],
      ],
      view
    ) +
    (view === 'On duty now'
      ? panel(TODAY, onDuty(base)) +
        (s
          ? ''
          : panel(
              'Latest handovers',
              handovers(base),
              `<a href="#${base}?handovers">All handovers</a>`
            ))
      : view === 'Schedule'
        ? panel(
            '',
            bar(
              dayPick(base, false, true) +
                pick('Branch', ['Main Branch']) +
                btn('Copy to tomorrow', '', '', 'calendar-days')
            ) +
              `<div class="roster"><div class="headrow"><span>Department</span><span>Morning<small>7:00 am to 5:00 pm</small></span><span>Evening<small>5:00 pm to 11:00 pm</small></span></div>${PLAN.map(([d, a, b]) => `<div><b>${d}</b><div data-l="Morning">${slot(base, a, `${d}, morning`)}</div><div data-l="Evening">${slot(base, b, `${d}, evening`)}</div></div>`).join('')}</div>`
          )
        : panel(
            '',
            bar(
              dayPick(base) +
                pick('Department', [
                  'All departments',
                  'Reception',
                  'Production',
                  'Dispatch',
                  'Store',
                ])
            ) + handovers(base)
          )) +
    (s === 'assign' || bad
      ? drawer(
          'Assign a shift',
          'They see it on their overview and can open the shift when they arrive.',
          `<div class="fields">${field('Department', 'Production', { opts: ['Reception', 'Production', 'Dispatch', 'Store'] })}${field('Date', '2026-12-30', { type: 'date' })}${field('Shift', 'Evening, 5:00 pm to 11:00 pm', { opts: ['Morning, 7:00 am to 5:00 pm', 'Evening, 5:00 pm to 11:00 pm'] })}${field('Person', bad ? 'Ngozi' : '', { opts: ['Adedayo', 'Ngozi'], ph: 'Choose who will work', ...(bad ? { err: 'Ngozi is already on the Store evening shift' } : { hint: 'Only people who belong to this department are listed.' }) })}<div>${check('Repeat every working day this week', '')}</div></div>`,
          btn('Cancel', `${base}?schedule`) +
            btn('Assign shift', bad ? '' : `${base}?invalid`, 'primary'),
          `${base}?schedule`
        )
      : '') +
    (s === 'handover'
      ? drawer(
          'Dispatch handover',
          '29 December at 10:31 pm',
          `${facts([
            ['Handed over by', 'Kamal'],
            ['Accepted by', 'Adeyinka'],
            ['Shift', '7:30 am to 10:31 pm'],
          ])}<h3>Count</h3>${table(
            [
              { h: 'Item', m: 't' },
              { h: 'Should be', n: 1, m: 's', p: 'Should be' },
              { h: 'Counted', n: 1, m: 'v' },
            ],
            [
              ['Family Loaf', '84', '84'],
              ['Sandwich Loaf', '86', '<span class="neg">85</span>'],
              ['Meat Pie', '60', '60'],
            ]
          )}<h3>Explanation</h3><p>One Sandwich Loaf fell while loading.</p>`,
          '',
          `${base}?handovers`
        )
      : '')
  );
};
const TEAM_STATES = {
  '': 'On duty now',
  schedule: 'Schedule',
  assign: 'Assign a shift',
  invalid: 'Assign with mistakes',
  handovers: 'Handovers',
  handover: 'Handover open',
  empty: 'Nobody on shift',
  loading: 'Loading',
  error: 'Failed to load',
};
def('manager/shifts', 'Shifts, all departments', TEAM_STATES, teamShifts('manager/shifts'));
def('admin/shifts', 'Shifts, all departments', TEAM_STATES, teamShifts('admin/shifts'));

/* Counts at the end of a shift. Production sees its expected figures; Dispatch counts blind. */
const FLOOR = {
  production: {
    who: 'Adedayo',
    since: '6:00 am',
    what: 'materials left',
    rows: [
      ['Flour', 344, 'kg', 340],
      ['Sugar', 54, 'kg', 54],
      ['Butter', 6, 'kg', 6],
      ['Yeast', 3.3, 'kg', 3.3],
      ['Bread nylon', 600, '', 600],
    ],
    why: 'What happened to the flour?',
    said: 'Bag split while mixing',
    gap: '4 kg of Flour short',
    did: [
      ['Batches recorded', '3'],
      ['Sent to Dispatch', '3'],
      ['Waste', '3 loaves, 1 pack'],
    ],
  },
  dispatch: {
    who: 'Kamal',
    since: '7:30 am',
    what: 'finished goods',
    blind: true,
    rows: [
      ['Family Loaf', 64, '', 64],
      ['Sandwich Loaf', 205, '', 204],
      ['Butter Rolls', 28, '', 28],
      ['Meat Pie', 46, '', 46],
      ['Chin Chin 500 g', 0, '', 0],
    ],
    why: 'What happened to the Sandwich Loaf?',
    said: 'One loaf crushed in the crate',
    gap: '1 Sandwich Loaf short',
    did: [
      ['Batches accepted', '2'],
      ['Orders fulfilled', '2'],
      ['Orders still waiting', '2'],
    ],
  },
  manager: {
    who: 'Adeyinka',
    since: '7:30 am',
    what: 'store and cash',
    rows: [
      ['Flour', 344, 'kg', 340],
      ['Sugar', 54, 'kg', 54],
      ['Butter', 6, 'kg', 6],
      ['Yeast', 3.3, 'kg', 3.3],
      ['Bread nylon', 600, '', 600],
      ['Cash on hand', 12000, '₦', 12000],
    ],
    why: 'What happened to the flour?',
    said: 'Bag split in the store',
    gap: '4 kg of Flour short',
    did: [
      ['Deliveries received', '1'],
      ['Spending recorded', '₦6,000.00'],
      ['Income recorded', '₦8,000.00'],
    ],
  },
};
const SHIFT_STATES = {
  '': 'On shift, counting',
  differs: 'Count differs',
  invalid: 'No explanation',
  open: 'Start a shift',
  waiting: 'Waiting for the next lead',
  incoming: 'Next lead checks and accepts',
  closed: 'Closed',
};
const shiftPage = (area) => (s) => {
  const f = FLOOR[area];
  const base = `${area}/shift`;
  const back = area === 'manager' ? { back: ['Shifts', 'manager/shifts'] } : {};
  const say = (v, u) => (u === '₦' ? money(v) : `${v.toLocaleString('en-NG')}${u ? ` ${u}` : ''}`);
  const unit = (u) => (u === '₦' ? { pre: '₦' } : u ? { unit: u } : {});
  if (s === 'open' || s === 'closed')
    return (
      head(area === 'manager' ? 'My shift' : 'Shift', {
        ...back,
        p: s === 'closed' ? `${f.who}’s shift is closed.` : 'You are assigned to this morning.',
      }) +
      (s === 'closed'
        ? panel(
            'Handed over',
            `<div class="pad">${facts([
              ['Handed over by', f.who],
              ['Accepted by', 'Ngozi'],
              ['Closed', 'Today at 5:04 pm'],
              ['Difference', `<span class="neg">${f.gap}</span>`],
              ['Explanation', f.said],
            ])}</div>`
          )
        : `<div class="cols"><div>${panel(
            `Check the ${f.what}`,
            `<div class="lines">${f.rows
              .map(
                ([l, v, u]) =>
                  `<div class="line l-count"><div class="strong">${l}${f.blind ? '' : `<span class="muted small" style="display:block;font-weight:400">${say(v, u)} at last count</span>`}</div>${field(`${l} counted`, '', { hide: 1, num: 1, ph: 'Count', ...unit(u) })}</div>`
              )
              .join('')}</div>`
          )}</div><div class="stick">${panel(
            'Start your shift',
            `<div class="pad fields">${facts([
              ['Shift', 'Morning, 7:00 am to 5:00 pm'],
              ['Last lead', 'Ngozi, 29 Dec'],
            ])}<p class="hint">Anything recorded from now on is under your name.</p>${btn('Start shift', base, 'primary wide')}</div>`
          )}</div></div>`)
    );
  const locked = s === 'waiting' || s === 'incoming';
  const known = !f.blind || s; // Dispatch learns the expected figure only after its count is in.
  const off2 = s === 'differs' || s === 'invalid' || locked;
  return (
    head(area === 'manager' ? 'My shift' : 'Shift', {
      ...back,
      p:
        s === 'incoming'
          ? `${f.who} is handing over to you, Ngozi.`
          : `${f.who}, on shift since ${f.since}`,
    }) +
    (s === 'waiting'
      ? note(
          'Waiting for the next lead to count and accept',
          'Your shift stays open until they do.',
          'wait'
        )
      : '') +
    `<div class="cols"><div>${panel(
      `Count the ${f.what}`,
      `<div class="lines"><div class="line l-shift headrow"><span>Item</span><span class="num">${known ? 'Should be' : ''}</span><span>${s === 'incoming' ? 'Your count' : 'Counted'}</span><span class="num">${known ? 'Difference' : ''}</span></div>${f.rows
        .map(([l, v, u, c]) => {
          const got = off2 ? c : v;
          const d = +(got - v).toFixed(1);
          return `<div class="line l-shift"><div class="strong">${l}</div><div class="num muted" ${known ? 'data-l="Should be"' : ''}>${known ? say(v, u) : ''}</div>${field(`${l} counted`, s === 'incoming' ? c : f.blind && !s ? '' : String(got), { hide: 1, num: 1, ro: s === 'waiting', ph: 'Count', ...unit(u) })}<div class="num" ${known ? 'data-l="Difference"' : ''}>${known ? (d ? `<span class="neg">${say(Math.abs(d), u)} short</span>` : '<span class="muted">None</span>') : ''}</div></div>`;
        })
        .join('')}</div>`
    )}</div><div class="stick">${panel(
      'This shift',
      `<div class="pad">${facts(f.did)}</div>`
    )}${panel(
      s === 'incoming' ? 'Accept' : 'Hand over',
      `<div class="pad fields">${
        locked
          ? facts([
              ['Difference', `<span class="neg">${f.gap}</span>`],
              ['Explanation', f.said],
            ])
          : off2
            ? field(f.why, s === 'invalid' ? '' : f.said, {
                area: 1,
                ...(s === 'invalid' ? { err: 'Explain the difference before you hand over' } : {}),
              })
            : `<p class="muted">${f.blind ? 'Expected figures stay hidden until you save your count.' : 'The next lead counts too, then accepts.'}</p>`
      }${
        s === 'waiting'
          ? ''
          : s === 'incoming'
            ? btn('Accept and start my shift', `${base}?closed`, 'primary wide') +
              btn('My count is different', '', 'wide')
            : btn(
                off2 || !f.blind ? 'Hand over' : 'Save count',
                s === 'invalid' ? '' : off2 ? `${base}?waiting` : `${base}?differs`,
                'primary wide'
              )
      }</div>`
    )}</div></div>`
  );
};
def('production/shift', 'Shift and handover', SHIFT_STATES, shiftPage('production'));
def('dispatch/shift', 'Shift and handover', SHIFT_STATES, shiftPage('dispatch'));
def('manager/shift', 'My shift', SHIFT_STATES, shiftPage('manager'));

/* Logs. Each department sees its own; managers see their branch; the owner sees everything. */
const LOGS = [
  ['4:13 pm', 'Reception', 'Adeola', 'Took payment of ₦14,400.00 for ORD-000148'],
  ['3:55 pm', 'Reception', 'Adeola', 'Asked to spend ₦12,000.00 on oven repair'],
  ['2:58 pm', 'Reception', 'Adeola', 'Sent ORD-000147 to Dispatch'],
  ['2:10 pm', 'Store', 'Adeyinka', 'Recorded ₦8,000.00 income: empty flour sacks'],
  ['1:25 pm', 'Production', 'Adedayo', 'Sent BAT-000061 to Dispatch: 148 Family Loaf'],
  ['1:10 pm', 'Production', 'Adedayo', 'Recorded BAT-000061: 148 Family Loaf, 3 wasted'],
  ['12:20 pm', 'Dispatch', 'Kamal', 'Fulfilled ORD-000145: 6 Meat Pie'],
  ['11:02 am', 'Dispatch', 'Kamal', 'Accepted TRF-000060: 120 Sandwich Loaf'],
  ['10:40 am', 'Production', 'Adedayo', 'Recorded BAT-000060: 120 Sandwich Loaf'],
  ['10:15 am', 'Store', 'Adeyinka', 'Received 200 kg Flour from Lagos Flour Mills'],
  ['9:05 am', 'Business', 'Amaka', 'Raised Grand Cafe’s credit limit to ₦100,000.00'],
  ['8:50 am', 'Dispatch', 'Kamal', 'Counted Butter Rolls 2 packs short on TRF-000059'],
  ['8:25 am', 'Production', 'Adedayo', 'Recorded BAT-000059: 80 Butter Rolls, 1 wasted'],
  ['7:30 am', 'Dispatch', 'Kamal', 'Started the Dispatch shift'],
  ['7:02 am', 'Reception', 'Adeola', 'Started the Reception shift with ₦20,000.00'],
  ['6:00 am', 'Production', 'Adedayo', 'Started the Production shift'],
];
const DEPTS = ['All departments', 'Reception', 'Production', 'Dispatch', 'Store'];
const logsPage = (base, only, text) => (s) => {
  const rows = LOGS.filter(([, d]) => (only ? d === only : true)).filter(
    ([, d]) => base === 'admin/logs' || d !== 'Business'
  );
  const shown = s === 'filtered' ? rows.filter(([, d]) => d === 'Dispatch') : rows;
  return (
    head('Logs', {
      p: text,
      acts: base === 'admin/logs' ? btn('Download', '', '', 'download') : '',
    }) +
    panel(
      '',
      bar(
        dayPick(base) +
          (only
            ? ''
            : field('Department', s === 'filtered' ? 'Dispatch' : 'All departments', {
                hide: 1,
                opts: DEPTS.concat(base === 'admin/logs' ? ['Business'] : []),
              })) +
          (base === 'admin/logs'
            ? pick('Person', ['Everyone', 'Adeola', 'Adedayo', 'Kamal'])
            : '') +
          search('Number or action'),
        LIST[s] && s ? '' : `${shown.length} records`
      ) +
        table(
          [
            { h: 'Time', m: 'v' },
            { h: 'What happened', m: 't' },
            { h: only ? 'By' : 'Department', m: 's' },
            ...(only ? [] : [{ h: 'By', m: 'c' }]),
          ],
          shown.map(([t, d, who, what]) => ({
            cells: only ? [t, what, who] : [t, what, d, who],
          })),
          {
            what: 'logs',
            empty: ['Nothing recorded on this day', 'Choose another day to see its records.'],
          }
        ) +
        (s && s !== 'filtered' ? '' : pager(`1 to ${shown.length} of ${shown.length}`))
    )
  );
};
def(
  'production/logs',
  'Logs',
  LIST,
  logsPage('production/logs', 'Production', 'Batches, transfers and shifts in Production.')
);
def(
  'dispatch/logs',
  'Logs',
  LIST,
  logsPage('dispatch/logs', 'Dispatch', 'Counts, fulfilled orders and shifts in Dispatch.')
);
const LOG_STATES = { ...LIST, filtered: 'One department' };
def(
  'manager/activity',
  'Logs',
  LOG_STATES,
  logsPage('manager/activity', '', 'Everything recorded in Main Branch, newest first.')
);
def(
  'admin/logs',
  'Logs, every department',
  LOG_STATES,
  logsPage('admin/logs', '', 'Everything recorded across the business. Logs can’t be edited.')
);

/* Your own profile. Same page for everyone. */
const mePage = (area) => (s) => {
  const [name, role] = NAV[area].who;
  const bad = s === 'invalid';
  const email = `${name.toLowerCase()}@example.test`;
  return (
    head('Your profile') +
    `<div class="cols"><div>${panel(
      'Sign-in',
      `<div class="pad fields two">${field('Username', bad ? 'kamal' : name.toLowerCase(), bad ? { err: 'Someone already uses this username' } : { hint: 'You can sign in with this or your email.' })}<div class="span">${btn('Save username', `${area}/me?saved`, 'primary')}</div></div>`
    )}${panel(
      'Password',
      `<div class="pad fields two">${field('Current password', '', { type: 'password', span: 1, ...(bad ? { err: 'This is not your current password' } : {}) })}${field('New password', '', { type: 'password', hint: 'At least 10 characters.' })}${field('New password again', '', { type: 'password' })}<div class="span">${btn('Change password', `${area}/me?saved`)}<p class="hint">You will be logged out on your other devices.</p></div></div>`
    )}</div><div class="stick">${panel(
      'About you',
      `<div class="pad">${facts([
        ['Name', name],
        ['Email', email],
        ['Role', role],
        ['Branch', area === 'admin' ? 'All branches' : 'Main Branch'],
      ])}<p class="hint">${area === 'admin' ? 'Your name and email can’t be changed here.' : 'Ask the owner if your name or email is wrong.'}</p></div>`
    )}</div></div>` +
    (s === 'saved' ? toast('Saved') : '')
  );
};
for (const a of Object.keys(NAV)) {
  def(
    `${a}/me`,
    'Your profile',
    { '': 'Filled in', invalid: 'With mistakes', saved: 'Saved' },
    mePage(a)
  );
  if (a !== 'reception') SCREENS[`${a}/me`].hidden = true;
}
