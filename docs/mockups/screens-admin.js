/* Business admin for the owner. Operations pages are read-only: work happens in the workspaces. */
const D = (s) => s === 'detail';
const orderDetail = () =>
  drawer(
    'ORD-000147',
    'Grand Cafe, taken by Adeola at 2:55 pm',
    `${facts([
      ['Where it is', chip('In Dispatch')],
      ['Payment', 'Part cash, part credit'],
    ])}<h3>Items</h3>${facts([
      ['40 Sandwich Loaf at ₦1,000.00', '₦40,000.00'],
      ['20 Butter Rolls at ₦900.00', '₦18,000.00'],
      ['Total', '₦58,000.00', 'sum'],
    ])}<h3>Payment</h3>${facts([
      ['Cash', '₦18,000.00'],
      ['On credit', '₦40,000.00'],
    ])}<h3>History</h3>${log([
      ['2:58 pm', 'Sent to Dispatch by Adeola'],
      ['2:55 pm', 'Order taken by Adeola'],
    ])}`,
    '',
    'admin/orders'
  );
def(
  'admin/inventory',
  'Stock',
  { ...LIST, detail: 'Movements open' },
  (s) =>
    head('Stock') +
    tabs(
      [
        ['Materials', 'admin/inventory'],
        ['Finished goods', 'admin/inventory'],
      ],
      'Materials'
    ) +
    panel(
      '',
      bar(search('Item name') + pick('Branch', ['All branches', 'Main Branch'])) +
        matTable('admin/inventory?detail')
    ) +
    (D(s)
      ? drawer('Flour', '344 kg on hand, Main Branch store', flour(), '', 'admin/inventory')
      : '')
);
def(
  'admin/procurement',
  'Purchasing',
  LIST,
  () =>
    head('Purchasing') +
    tabs(
      [
        ['Purchase orders', 'admin/procurement'],
        ['Deliveries', 'admin/procurement'],
      ],
      'Purchase orders'
    ) +
    panel(
      '',
      bar(search('Order number or supplier') + pick('Status', ['Any status', 'Open', 'Received'])) +
        poTable('admin/procurement')
    )
);
def(
  'admin/production',
  'Production',
  { ...LIST, detail: 'Batch open' },
  (s) =>
    head('Production') +
    panel(
      '',
      bar(search('Batch number or product') + pick('Date', ['Today', 'Last 7 days'])) +
        table(batchCols, batchRows('admin/production?detail'), {
          what: 'batches',
          empty: ['No batches yet', 'Production records them as they come out of the oven.'],
        })
    ) +
    (D(s) ? batchDetail('admin/production') : '')
);
def(
  'admin/credits',
  'Credit',
  { ...LIST, detail: 'Customer open' },
  (s) =>
    head('Credit', { p: 'Who owes the business, and for how long.' }) +
    (s && !D(s)
      ? ''
      : strip([
          ['Up to 7 days', '₦40,000.00'],
          ['8 to 14 days', '₦40,000.00', '+'],
          ['15 to 30 days', '₦0.00', '+'],
          ['Over 30 days', '₦0.00', '+'],
          ['Total owed', '₦80,000.00', '=', 'total'],
        ])) +
    panel(
      '',
      table(
        [
          { h: 'Customer', m: 't' },
          { h: 'Oldest unpaid', m: 's', p: 'Oldest:' },
          { h: 'Credit limit', n: 1, m: 'x' },
          { h: 'Owes', n: 1, m: 'v' },
        ],
        [
          {
            go: 'admin/credits?detail',
            cells: ['Grand Cafe', 'ORD-000098, 12 days', '₦100,000.00', '₦60,000.00'],
          },
          {
            go: 'admin/credits?detail',
            cells: ['Mama Ngozi Stores', 'ORD-000121, 9 days', '₦60,000.00', '₦20,000.00'],
          },
        ],
        {
          what: 'credit accounts',
          empty: [
            'Nobody owes anything',
            'Customers who buy on credit appear here until they repay.',
          ],
        }
      )
    ) +
    (D(s)
      ? drawer(
          'Grand Cafe',
          'Owes ₦60,000.00 of a ₦100,000.00 limit',
          ledgerTable(),
          '',
          'admin/credits',
          true
        )
      : '')
);
def('admin/catalogue', 'Catalogue', CAT_STATES, catalogue('admin/catalogue'));

const people = [
  ['Adeyinka', 'adeyinka@example.test', 'Manager', 'Store', chip('Active', 'ok')],
  ['Adeola', 'adeola@example.test', 'Receptionist', 'Reception', chip('Active', 'ok')],
  ['Tunde', 'tunde@example.test', 'Receptionist', 'Reception', chip('Active', 'ok')],
  ['Adedayo', 'adedayo@example.test', 'Production supervisor', 'Production', chip('Active', 'ok')],
  ['Kamal', 'kamal@example.test', 'Dispatch officer', 'Dispatch', chip('Active', 'ok')],
  ['Ngozi', 'ngozi@example.test', 'Manager', 'Store', chip('Active', 'ok')],
  ['Ife', 'ife@example.test', 'Receptionist', 'Reception', chip('Invited 28 Dec', 'wait')],
];

/* Round 2 */
const SALES = [
  ['24 Dec', 212600],
  ['25 Dec', 0, 'Closed'],
  ['26 Dec', 121300],
  ['27 Dec', 134800],
  ['28 Dec', 158900],
  ['29 Dec', 146100],
  ['30 Dec', 187200],
];
def(
  'admin/overview',
  'Overview',
  {
    '': 'Working day',
    day: 'Another day',
    empty: 'New business',
    loading: 'Loading',
    error: 'Failed to load',
  },
  (s) => {
    if (s === 'empty')
      return (
        head('Welcome to Cadence, Amaka', {
          p: 'Set up these four things and your staff can start.',
        }) +
        panel(
          '',
          `<ul class="todo">${[
            [
              'Add your products and prices',
              'Reception can’t take orders without them',
              'Add products',
              'admin/catalogue?form',
            ],
            [
              'Add your materials',
              'Production records what each batch uses',
              'Add materials',
              'admin/catalogue?materials',
            ],
            [
              'Invite your staff',
              'Each person signs in to their own department',
              'Invite staff',
              'admin/staff-new',
            ],
            [
              'Check your approval limits',
              'Spending above the limit waits for a manager',
              'Open settings',
              'admin/settings',
            ],
          ]
            .map(
              ([a, b, c, d], i) =>
                `<li><div class="grow"><b>${a}</b><span class="muted">${b}</span></div>${btn(c, d, i ? '' : 'primary')}</li>`
            )
            .join('')}</ul>`
        )
      );
    const past = s === 'day';
    const busy = s && !past;
    return (
      head(past ? 'Tuesday 29 December' : 'Today at Tally Artisan Bakery', {
        p: past ? 'All branches' : `${TODAY}, all branches`,
        acts: dayPick('admin/overview', past),
      }) +
      (busy
        ? ''
        : strip(
            past
              ? [
                  ['Order payments', '₦96,150.00'],
                  ['Repayments', '₦8,000.00', '+'],
                  ['Other income', '₦0.00', '+'],
                  ['Paid out', '₦4,000.00', '−'],
                  ['Net for the day', '₦100,150.00', '=', 'total'],
                ]
              : [
                  ['Order payments', '₦111,200.00'],
                  ['Repayments', '₦15,000.00', '+'],
                  ['Other income', '₦8,000.00', '+'],
                  ['Paid out', '₦10,500.00', '−'],
                  ['Net today', '₦123,700.00', '=', 'total'],
                ]
          )) +
      (past
        ? ''
        : panel(
            'Needs attention',
            busy
              ? table([{ h: 'Item', m: 't' }], [], { what: 'today’s figures' })
              : `<ul class="todo"><li><div class="grow"><b>₦12,000.00 is waiting for approval</b><span class="muted">Oven repair, asked by Adeola</span></div>${btn('Review', 'admin/finances?approve')}</li><li><div class="grow"><b>Nobody is on Production or Dispatch this evening</b><span class="muted">The evening shift starts at 5:00 pm</span></div>${btn('Assign', 'admin/shifts?assign')}</li><li><div class="grow"><b>Butter Rolls arrived 2 packs short</b><span class="muted">Sent 80, counted 78, today at 8:50 am</span></div>${btn('See batch', 'admin/production')}</li><li><div class="grow"><b>Chin Chin 500 g is out, Butter is low</b><span class="muted">Main Branch</span></div>${btn('See stock', 'admin/inventory')}</li></ul>`
          ) +
          panel(
            'On duty now',
            onDuty('admin/shifts'),
            '<a href="#admin/shifts">Manage shifts</a>'
          )) +
      panel(
        past ? 'Handovers that day' : 'Latest handovers',
        handovers('admin/shifts'),
        '<a href="#admin/shifts?handovers">All handovers</a>'
      ) +
      (s
        ? ''
        : `<div class="cols even" style="margin-top:16px">${panel(
            'Orders today',
            `<div class="pad">${facts([
              ['Taken', '7'],
              ['Awaiting payment', '1'],
              ['Ready to send', '1'],
              ['In Dispatch', '2'],
              ['Fulfilled', '2'],
              ['Cancelled', '1'],
            ])}</div>`,
            '<a href="#admin/orders">Orders</a>'
          )}${panel(
            'Made today',
            `<div class="pad">${facts([
              ['Family Loaf', '148 of 150'],
              ['Sandwich Loaf', '120 of 120'],
              ['Butter Rolls', '80 of 84'],
            ])}</div>`,
            '<a href="#admin/production">Production</a>'
          )}</div>`)
    );
  }
);
def(
  'admin/orders',
  'Orders',
  { ...LIST, detail: 'Order open' },
  (s) =>
    head('Orders', { p: 'Every order Reception has taken.' }) +
    tabs(
      ['All', 'Awaiting payment', 'Ready to send', 'In Dispatch', 'Fulfilled', 'Cancelled'].map(
        (t) => [t, 'admin/orders']
      ),
      'All'
    ) +
    panel(
      '',
      bar(
        dayPick('admin/orders') +
          search('Order number or customer') +
          pick('Branch', ['All branches', 'Main Branch'])
      ) +
        table(orderCols, orderRows(ORDERS, 'admin/orders?detail'), {
          what: 'orders',
          empty: ['No orders on this day', 'Orders appear here as Reception takes them.'],
        }) +
        (s && !D(s) ? '' : pager('1 to 7 of 7'))
    ) +
    (D(s) ? orderDetail() : '')
);
def(
  'admin/finances',
  'Finances',
  { ...LIST, day: 'Another day', approve: 'Approve spending' },
  (s) =>
    head('Finances', { p: 'All money in and out, day by day.' }) +
    moneyView(s, 'admin/finances') +
    (s === 'approve'
      ? drawer(
          'Oven repair',
          'EXP-000032, today at 3:55 pm',
          facts([
            ['Amount', '₦12,000.00'],
            ['Category', 'Repairs'],
            ['Asked by', 'Adeola'],
            ['Paid to', 'Femi Electricals'],
            ['Reason', 'Replace the oven thermostat'],
          ]),
          btn('Reject') + btn('Approve ₦12,000.00', 'admin/finances', 'primary'),
          'admin/finances'
        )
      : '')
);

/* Reports: one period, five views. Every figure links back to the records behind it. */
const REP = [
  ['Summary', 'admin/reports'],
  ['Sales', 'admin/reports?sales'],
  ['Production', 'admin/reports?production'],
  ['Stock', 'admin/reports?stock'],
  ['Cash and shifts', 'admin/reports?cash'],
];
const SOLD = [
  ['Family Loaf', 342, 1200],
  ['Sandwich Loaf', 265, 1000],
  ['Butter Rolls', 187, 900],
  ['Meat Pie', 116, 700],
  ['Chin Chin 500 g', 24, 1500],
];
const stats = (rows) =>
  `<dl class="stats">${rows.map(([l, v, d, k]) => `<div><dt>${l}</dt><dd>${v}</dd><dd class="was ${k ?? ''}">${d}</dd></div>`).join('')}</dl>`;
const finding = (title, text, to, kind = '') =>
  `<li>${ic(kind ? 'triangle-alert' : 'check')}<div class="grow"><b>${title}</b><span class="muted">${text}</span></div>${btn('See why', to, 'plain')}</li>`;
def(
  'admin/reports',
  'Reports',
  {
    '': 'Summary',
    sales: 'Sales',
    production: 'Production',
    stock: 'Stock',
    cash: 'Cash and shifts',
    day: 'One day',
    empty: 'No activity',
    loading: 'Loading',
    error: 'Failed to load',
  },
  (s) => {
    const on =
      { sales: 'Sales', production: 'Production', stock: 'Stock', cash: 'Cash and shifts' }[s] ??
      'Summary';
    const total = SALES.reduce((a, r) => a + r[1], 0);
    const top = head('Reports', {
      p: 'How the business is doing, and whether the counts match the records.',
      acts: btn('Download', '', '', 'download'),
    });
    const period =
      tabs(REP, on) +
      `<div class="bar loose">${
        s === 'day'
          ? dayPick('admin/reports', true)
          : `<div class="seg" role="group" aria-label="Period">${[
              ['Day', 'admin/reports?day'],
              ['7 days', 'admin/reports'],
              ['30 days', 'admin/reports'],
              ['Dates', 'admin/reports'],
            ]
              .map(
                ([t, to], i) => `<a href="#${to}"${i === 1 ? ' aria-current="true"' : ''}>${t}</a>`
              )
              .join('')}</div>`
      }${pick('Branch', ['All branches', 'Main Branch'])}<span class="muted">${s === 'day' ? 'Tuesday 29 December' : '24 to 30 December, against the 7 days before'}</span></div>`;
    if (['empty', 'loading', 'error'].includes(s))
      return (
        top +
        period +
        panel(
          '',
          table(
            [
              { h: 'Figure', m: 't' },
              { h: 'Amount', n: 1, m: 'v' },
            ],
            [],
            {
              what: 'the report',
              empty: [
                'Nothing happened in this period',
                'Choose other dates to see their figures.',
              ],
            }
          )
        )
      );
    const view = {
      Summary: () =>
        s === 'day'
          ? stats([
              ['Sales', '₦146,100.00', '10 orders'],
              ['Money in', '₦104,150.00', 'Payments and repayments'],
              ['Money out', '₦4,000.00', '1 payment'],
              ['Goods made', '312', '98% of expected'],
            ]) +
            cashTrail(true) +
            panel('Handovers', handovers('admin/shifts'))
          : stats([
              ['Sales', money(total), '8.7% more', 'up'],
              ['Money out', '₦312,400.00', '4.1% less', 'up'],
              ['Goods made', '2,184', '97% of expected'],
              ['Owed by customers', '₦80,000.00', '₦25,000.00 more', 'down'],
            ]) +
            `<div class="cols wideleft">${panel('Sales each day', chart('Sales each day', SALES))}${panel(
              'What stands out',
              `<ul class="todo find">${finding('Butter Rolls keep coming out short', 'Below expected in 4 of 5 batches: 19 packs, ₦17,100.00', 'admin/reports?production', 1)}${finding('Flour is going faster than recorded', '4 kg more than the batches used', 'admin/reports?stock', 1)}${finding('Reception’s cash is accurate', '₦500.00 short in 13 handovers', 'admin/reports?cash')}${finding('Family Loaf sells best', '43% of all sales', 'admin/reports?sales')}</ul>`
            )}</div>` +
            panel('Best sellers', soldTable(), '<a href="#admin/reports?sales">Sales report</a>'),
      Sales: () =>
        stats([
          ['Sales', money(total), '8.7% more', 'up'],
          ['Orders', '64', '5 more', 'up'],
          ['Average order', money(Math.round(total / 64)), '₦29.00 more', 'up'],
          ['Cancelled', '3', '1 fewer', 'up'],
        ]) +
        panel('Sales each day', chart('Sales each day', SALES)) +
        panel('By product', soldTable()) +
        `<div class="cols even" style="margin-top:16px">${panel(
          'How customers paid',
          `<div class="pad">${facts([
            ['Cash', '₦586,450.00'],
            ['Bank transfer', '₦248,500.00'],
            ['On credit', '₦89,950.00'],
            ['Not paid yet', '₦36,000.00'],
            ['Total', money(total), 'sum'],
          ])}</div>`
        )}${panel(
          'Top customers',
          `<div class="pad">${facts([
            ['Walk-in customers', '₦613,900.00'],
            ['Bluebird School', '₦135,000.00'],
            ['Grand Cafe', '₦116,000.00'],
            ['Mama Ngozi Stores', '₦96,000.00'],
            ['Total', money(total), 'sum'],
          ])}</div>`
        )}</div>`,
      Production: () =>
        stats([
          ['Goods made', '2,184', '97% of expected'],
          ['Batches', '21', '1 reversed'],
          ['Below expected', '68', '12 more', 'down'],
          ['Wasted', '31', '4 fewer', 'up'],
        ]) +
        panel(
          'Goods made each day',
          chart(
            'Goods made each day',
            [
              ['24 Dec', 468],
              ['25 Dec', 0, 'Closed'],
              ['26 Dec', 316],
              ['27 Dec', 352],
              ['28 Dec', 388],
              ['29 Dec', 312],
              ['30 Dec', 348],
            ],
            (v) => `${v} made`,
            (v) => v
          )
        ) +
        panel(
          'Made against expected',
          table(
            [
              { h: 'Product', m: 't' },
              { h: 'Expected', n: 1, m: 's', p: 'Expected' },
              { h: 'Made', n: 1, m: 'v' },
              { h: 'Wasted', n: 1, m: 'x' },
              { h: 'Difference', n: 1, m: 'c' },
            ],
            [
              ['Family Loaf', '900', '884', '14', '<span class="neg">−16</span>'],
              ['Sandwich Loaf', '690', '684', '9', '<span class="neg">−6</span>'],
              ['Butter Rolls', '402', '383', '5', '<span class="neg">−19</span>'],
              ['Meat Pie', '260', '233', '3', '<span class="neg">−27</span>'],
            ]
          )
        ),
      Stock: () =>
        stats([
          ['Items that match', '6 of 7', 'Counted 30 Dec'],
          ['Materials short', '1', 'Flour', 'down'],
          ['Goods short', '0', 'All counts match'],
          ['Low now', '1', 'Butter'],
        ]) +
        panel(
          'Does the shelf match the records?',
          table(
            [
              { h: 'Item', m: 't' },
              { h: 'Start', n: 1, m: 'x' },
              { h: 'In', n: 1, m: 'x' },
              { h: 'Out', n: 1, m: 'x' },
              { h: 'Should be', n: 1, m: 's', p: 'Should be' },
              { h: 'Counted', n: 1, m: 'v' },
              { h: 'Difference', n: 1, m: 'c' },
            ],
            [
              [
                'Flour',
                '612 kg',
                '+200 kg',
                '−468 kg',
                '344 kg',
                '340 kg',
                '<span class="neg">−4 kg</span>',
              ],
              ['Sugar', '88 kg', '0', '−34 kg', '54 kg', '54 kg', 'None'],
              ['Butter', '38 kg', '0', '−32 kg', '6 kg', '6 kg', 'None'],
              ['Yeast', '9.1 kg', '0', '−5.8 kg', '3.3 kg', '3.3 kg', 'None'],
              ['Bread nylon', '2,180', '0', '−1,580', '600', '600', 'None'],
              ['Sandwich Loaf', '96', '+684', '−575', '205', '205', 'None'],
              ['Butter Rolls', '22', '+381', '−375', '28', '28', 'None'],
            ]
          )
        ),
      'Cash and shifts': () =>
        stats([
          ['Money in', '₦884,950.00', '6.2% more', 'up'],
          ['Money out', '₦312,400.00', '4.1% less', 'up'],
          ['Cash short', '₦500.00', '1 of 13 handovers', 'down'],
          ['Given to managers', '₦462,300.00', 'All confirmed'],
        ]) +
        panel(
          'Shift cash',
          table(
            [
              { h: 'Shift', m: 't' },
              { h: 'Should be', n: 1, m: 's', p: 'Should be' },
              { h: 'Counted', n: 1, m: 'v' },
              { h: 'Given to', m: 'x' },
              { h: 'Difference', n: 1, m: 'c' },
            ],
            [
              [
                'Adeola, today',
                '₦96,700.00',
                '₦96,200.00',
                'Not yet',
                '<span class="neg">₦500.00 short</span>',
              ],
              ['Tunde, 29 Dec', '₦88,150.00', '₦88,150.00', 'Adeyinka', 'None'],
              ['Adeola, 28 Dec', '₦74,300.00', '₦74,300.00', 'Adeyinka', 'None'],
            ]
          )
        ) +
        panel(
          'Where the money went',
          table(
            [
              { h: 'Category', m: 't' },
              { h: '', m: 'x' },
              { h: 'Amount', n: 1, m: 'v' },
            ],
            [
              ['Supplier deliveries', 240000],
              ['Fuel', 31500],
              ['Transport', 22000],
              ['Supplies', 11400],
              ['Repairs', 7500],
            ].map(([a, v]) => [a, meter(v, 240000), money(v)]),
            { foot: ['Total', '', '₦312,400.00'] }
          )
        ),
    }[on];
    return top + period + view();
  }
);
const soldTable = () =>
  table(
    [
      { h: 'Product', m: 't' },
      { h: 'Sold', n: 1, m: 's', p: 'Sold' },
      { h: 'Share of sales', m: 'x' },
      { h: 'Sales', n: 1, m: 'v' },
    ],
    SOLD.map(([a, q, p]) => [
      a,
      String(q),
      meter(q * p, SOLD[0][1] * SOLD[0][2]) +
        `<span class="pct">${Math.round((q * p) / 9609)}%</span>`,
      money(q * p),
    ]),
    { foot: ['Total', '', '', money(SOLD.reduce((a, [, q, p]) => a + q * p, 0))] }
  );

/* Staff */
def(
  'admin/staff',
  'Staff',
  { ...LIST, detail: 'Person open', invited: 'Invitation open', remove: 'Remove access' },
  (s) =>
    head('Staff', {
      p: '7 of 20 seats used.',
      acts: btn('Invite staff', 'admin/staff-new', 'primary', 'plus'),
    }) +
    panel(
      '',
      bar(
        search('Name or email') +
          pick('Department', DEPTS) +
          pick('Status', ['Everyone', 'Active', 'Invited', 'Paused'])
      ) +
        table(
          [
            { h: 'Name', m: 't' },
            { h: 'Role', m: 's' },
            { h: 'Department', m: 'x' },
            { h: 'Last signed in', m: 'x' },
            { h: 'Status', n: 1, m: 'c' },
          ],
          people.map(([a, b, c, d, e], i) => ({
            go: `admin/staff?${a === 'Ife' ? 'invited' : 'detail'}`,
            cells: [sub(a, b), c, d, a === 'Ife' ? 'Never' : i === 2 ? 'Yesterday' : 'Today', e],
          })),
          {
            what: 'staff',
            empty: [
              'Only you so far',
              'Invite the people who run each department.',
              btn('Invite staff', 'admin/staff-new', 'primary'),
            ],
          }
        )
    ) +
    (D(s) || s === 'remove'
      ? drawer(
          'Tunde',
          'tunde@example.test, joined 4 November',
          `<div class="fields">${field('Role', 'Receptionist', { opts: ROLES.map((r) => r[0]) })}${field('Branch', 'Main Branch', { opts: ['Main Branch'] })}<fieldset class="plainset"><legend>Departments</legend>${['Reception', 'Production', 'Dispatch', 'Store'].map((x) => check(x, '', x === 'Reception')).join('')}</fieldset></div><h3>Shifts</h3>${facts([['Next shift', 'Today, 5:00 pm, Reception']])}<h3>Access</h3><div class="acts" style="flex-wrap:wrap">${btn('Send password link')}${btn('Pause access')}${btn('Remove access', 'admin/staff?remove')}</div>`,
          btn('Cancel', 'admin/staff') + btn('Save changes', 'admin/staff', 'primary'),
          'admin/staff'
        )
      : '') +
    (s === 'invited'
      ? drawer(
          'Ife',
          'ife@example.test, invited 28 December',
          facts([
            ['Role', 'Receptionist'],
            ['Department', 'Reception'],
            ['Invitation', chip('Not opened yet', 'wait')],
            ['Expires', '4 January'],
          ]),
          btn('Cancel invitation') + btn('Send again', 'admin/staff', 'primary'),
          'admin/staff'
        )
      : '') +
    (s === 'remove'
      ? dialog(
          'Remove Tunde’s access?',
          'Tunde is logged out now and can’t sign in again. Everything Tunde recorded stays. The evening shift today will need someone else.',
          '',
          btn('Keep access', 'admin/staff?detail') + btn('Remove access', '', 'danger'),
          'admin/staff?detail'
        )
      : '')
);
const ROLES = [
  ['Manager', 'Purchasing, stock, money, catalogue and shifts', 'Subscription', '2'],
  ['Receptionist', 'Orders, payments, credit and the cash drawer', 'Production and materials', '3'],
  ['Production supervisor', 'Batches and materials used', 'Sales, cash and customers', '1'],
  ['Dispatch officer', 'Incoming stock, fulfilment and counts', 'All money', '1'],
  ['Purchasing officer', 'Suppliers, purchase orders and deliveries', 'Sales and credit', '0'],
  ['Accountant', 'Sees all money and reports, records nothing', 'Production entry', '0'],
];
def(
  'admin/staff-new',
  'Invite staff',
  { '': 'Filled in', blank: 'Blank', invalid: 'With mistakes' },
  (s) => {
    const bad = s === 'invalid',
      blank = s === 'blank';
    const pickd = blank || bad ? '' : 'Receptionist';
    return (
      head('Invite staff', {
        back: ['Staff', 'admin/staff'],
        p: 'They get an email with a link to choose a username and password.',
      }) +
      `<div class="cols"><div>${panel(
        'Who',
        `<div class="pad fields two">${field('Name', blank ? '' : 'Ife')}${field('Email', blank ? '' : bad ? 'adeola@example.test' : 'ife@example.test', { type: 'email', ...(bad ? { err: 'Adeola already uses this email' } : {}) })}</div>`
      )}${panel(
        'Role',
        `<div class="choices" role="radiogroup" aria-label="Role">${ROLES.map(([r, can, not]) => `<label><input type="radio" name="role"${r === pickd ? ' checked' : ''}><span><b>${r}</b><span>${can}</span><span class="muted">Can’t see: ${not.toLowerCase()}</span></span></label>`).join('')}</div>${bad ? '<div class="pad" style="padding-top:0"><div class="msg" role="alert">Choose a role</div></div>' : ''}`,
        '<a href="#admin/role-new">Create a role</a>'
      )}${panel(
        'Where they work',
        `<div class="pad fields two">${field('Branch', 'Main Branch', { opts: ['Main Branch'] })}<fieldset class="plainset"><legend>Departments</legend>${['Reception', 'Production', 'Dispatch', 'Store'].map((x) => check(x, '', !blank && !bad && x === 'Reception')).join('')}</fieldset></div>`
      )}</div><div class="stick">${panel(
        'Invitation',
        `<div class="pad fields">${
          pickd
            ? facts([
                ['Name', 'Ife'],
                ['Role', pickd],
                ['Department', 'Reception'],
                ['Seats left after this', '13'],
              ])
            : '<p class="muted">Enter their details and choose a role.</p>'
        }${pickd ? btn('Send invitation', 'admin/staff', 'primary wide') : btn('Send invitation', 'admin/staff-new?invalid', 'primary wide')}</div>`
      )}</div></div>`
    );
  }
);

/* Roles */
def(
  'admin/roles',
  'Roles',
  { '': 'All roles', loading: 'Loading', error: 'Failed to load' },
  () =>
    head('Roles', {
      p: 'What each kind of staff member can see and do.',
      acts: btn('Create role', 'admin/role-new', 'primary', 'plus'),
    }) +
    panel(
      '',
      table(
        [
          { h: 'Role', m: 't' },
          { h: 'Can do', m: 's' },
          { h: 'Can’t see', m: 'x' },
          { h: 'People', n: 1, m: 'v', p: 'People' },
        ],
        [
          ['Owner', 'Everything, including the subscription', 'Nothing hidden', '1'],
          ...ROLES.map((c) => ({ go: 'admin/role-new?edit', cells: c })),
        ],
        { what: 'roles' }
      )
    )
);
/* Three levels per area. A closed level says why, so the owner is not left guessing. */
const POWERS = [
  ['Orders', 'Take, change and cancel orders', 1, 0],
  ['Payments and cash', 'Take payments, record cash taken out', 1, 0],
  ['Credit', 'Sell on credit, record repayments, set limits', 1, 0],
  ['Purchasing', 'Suppliers, purchase orders and deliveries', 1, 2],
  ['Materials', 'Stock of materials, corrections', 1, 1],
  ['Production', 'Record batches and waste', 1, 0],
  ['Finished goods', 'Count, accept and fulfil', 1, 0],
  ['Catalogue and prices', 'Products, materials and prices', 1, 1],
  ['Shifts', 'Assign shifts, see handovers', 1, 0],
  ['Reports and logs', 'Reports for their departments', 1, 1],
  ['Staff', 'Invite and manage people', 1, 0],
  ['Subscription', 'Only the owner can see or change this', 0, 0],
];
def(
  'admin/role-new',
  'Create a role',
  { '': 'Purchasing officer', invalid: 'With mistakes', edit: 'Edit a role' },
  (s) => {
    const bad = s === 'invalid',
      edit = s === 'edit';
    return (
      head(edit ? 'Purchasing officer' : 'Create role', { back: ['Roles', 'admin/roles'] }) +
      `<div class="cols"><div>${panel(
        'What they can do',
        `<div class="powers">${POWERS.map(([a, b, ok, lv]) => `<fieldset${ok ? '' : ' disabled'}><legend class="sr">${a}</legend><div class="grow"><b>${a}</b><span class="muted">${b}</span></div><div class="levels">${ok ? ['No access', 'See', 'See and do'].map((t, i) => `<label><input type="radio" name="p-${a}"${i === lv ? ' checked' : ''}><span>${t}</span></label>`).join('') : `<span class="muted">${ic('lock')}Owner only</span>`}</div></fieldset>`).join('')}</div>`
      )}</div><div class="stick">${panel(
        'Role',
        `<div class="pad fields">${field('Name', bad ? 'Manager' : 'Purchasing officer', bad ? { err: 'There is already a Manager role' } : {})}${field('Start from', 'Purchasing officer', { opts: ['Manager', 'Receptionist', 'Production supervisor', 'Dispatch officer', 'Purchasing officer', 'Accountant', 'Nothing'], hint: 'Fills in the levels. Change any of them.' })}${facts(
          [
            ['Can do', 'Purchasing'],
            ['Can see', 'Materials, prices, reports'],
          ]
        )}${btn(edit ? 'Save changes' : 'Create role', bad ? '' : edit ? 'admin/roles' : 'admin/role-new?invalid', 'primary wide')}${edit ? '<p class="hint">Changes apply the next time each person opens a page.</p>' : ''}</div>`
      )}</div></div>`
    );
  }
);

/* Departments: what each one is allowed to do, whatever the person's role says. */
const CAN = {
  Reception: [
    ['Take orders', 'Create and cancel orders', 1],
    ['Take payments', 'Cash and bank transfer', 1],
    ['Sell on credit', 'To customers with a limit', 1],
    ['Record repayments', '', 1],
    ['Record cash taken out', 'Spending, or cash given to someone', 1],
    ['Send orders before payment', 'Named customers only, within their credit limit', 1],
    ['Add customers', '', 1],
  ],
  never: 'production, materials and fulfilment',
};
def(
  'admin/departments',
  'Departments',
  { ...LIST, edit: 'Edit what it can do', form: 'Add department' },
  (s) =>
    head('Departments', {
      p: 'Choose what each department can do. A person also needs a role that allows it.',
      acts: btn('Add department', 'admin/departments?form', 'primary', 'plus'),
    }) +
    panel(
      '',
      bar(pick('Branch', ['Main Branch'])) +
        table(
          [
            { h: 'Department', m: 't' },
            { h: 'Can do', m: 's' },
            { h: 'Shifts', m: 'x' },
            { h: 'Staff', n: 1, m: 'v', p: 'Staff' },
            { h: 'Status', n: 1, m: 'c' },
          ],
          [
            [
              'Reception',
              'Orders, payments, credit, cash drawer',
              'Yes',
              '3',
              chip('Active', 'ok'),
            ],
            ['Production', 'Batches, waste, materials left', 'Yes', '1', chip('Active', 'ok')],
            ['Dispatch', 'Incoming stock, fulfilment, counts', 'Yes', '1', chip('Active', 'ok')],
            ['Store', 'Purchasing, stock, money, catalogue', 'Yes', '2', chip('Active', 'ok')],
          ].map((c) => ({ go: 'admin/departments?edit', cells: c })),
          {
            what: 'departments',
            empty: ['No departments', 'Add one so staff have somewhere to work.'],
          }
        )
    ) +
    (s === 'edit'
      ? drawer(
          'Reception',
          'Main Branch, 3 staff',
          `<div class="fields">${field('Name', 'Reception')}</div><h3>What it can do</h3>${CAN.Reception.map(([a, b, c]) => check(a, b, c)).join('')}<h3>Shifts</h3>${check('Staff must start a shift before they work', 'Needed for a department that holds cash', true)}<p class="hint" style="margin-top:12px">Reception never sees ${CAN.never}. This keeps the people who take money apart from the people who move goods.</p>`,
          btn('Turn off department') + btn('Save changes', 'admin/departments', 'primary'),
          'admin/departments'
        )
      : '') +
    (s === 'form'
      ? drawer(
          'Add department',
          '',
          `<div class="fields">${field('Name', '')}${field('Kind', '', { opts: ['Reception', 'Production', 'Dispatch', 'Store'], hint: 'Fills in what it can do. You can change it after.' })}${check('Staff must start a shift before they work', '', true)}</div>`,
          btn('Cancel', 'admin/departments') +
            btn('Add department', 'admin/departments?edit', 'primary'),
          'admin/departments'
        )
      : '')
);
const branchForm = (v, bad) =>
  `<div class="fields">${field('Name', bad ? '' : (v[0] ?? ''), bad ? { err: 'Enter a name for this branch' } : {})}${field('Address', v[1] ?? '', { opt: 1 })}${field('Phone', v[2] ?? '', { opt: 1 })}${field('Time zone', 'Lagos', { opts: ['Lagos'] })}</div>`;
def(
  'admin/branches',
  'Branches',
  {
    '': 'One branch',
    edit: 'Edit branch',
    invalid: 'Edit with mistakes',
    form: 'Add branch',
    loading: 'Loading',
    error: 'Failed to load',
  },
  (s) =>
    head('Branches', {
      p: '1 of 3 branches used.',
      acts: btn('Add branch', 'admin/branches?form', 'primary', 'plus'),
    }) +
    panel(
      '',
      table(
        [
          { h: 'Branch', m: 't' },
          { h: 'Address', m: 's' },
          { h: 'Phone', m: 'x' },
          { h: 'Departments', n: 1, m: 'x' },
          { h: 'Staff', n: 1, m: 'v', p: 'Staff' },
          { h: 'Status', n: 1, m: 'c' },
        ],
        [
          {
            go: 'admin/branches?edit',
            cells: [
              'Main Branch',
              '14 Allen Avenue, Ikeja',
              '0800 555 0100',
              '4',
              '7',
              chip('Active', 'ok'),
            ],
          },
        ],
        { what: 'branches' }
      )
    ) +
    (s === 'edit' || s === 'invalid'
      ? drawer(
          'Main Branch',
          '4 departments, 7 staff',
          branchForm(['Main Branch', '14 Allen Avenue, Ikeja', '0800 555 0100'], s === 'invalid') +
            '<p class="hint" style="margin-top:16px">This is your only branch, so it can’t be closed.</p>',
          btn('Cancel', 'admin/branches') +
            btn('Save changes', s === 'edit' ? 'admin/branches' : '', 'primary'),
          'admin/branches'
        )
      : '') +
    (s === 'form'
      ? drawer(
          'Add branch',
          'It starts with the standard departments.',
          branchForm([]),
          btn('Cancel', 'admin/branches') + btn('Add branch', 'admin/branches', 'primary'),
          'admin/branches'
        )
      : '')
);

def(
  'admin/profile',
  'Business profile',
  { '': 'Filled in', nologo: 'No logo yet', invalid: 'With mistakes', saved: 'Saved' },
  (s) => {
    const bad = s === 'invalid',
      none = s === 'nologo';
    return (
      head('Business profile') +
      `<div class="cols"><div>${panel(
        'Details',
        `<div class="pad fields two">${field('Business name', ORG, { ro: 1, span: 1, hint: 'The name can’t be changed here because it is on your records and invoices.' })}${field('Business type', 'Bakery', { opt: 1 })}${field('Registration number', '', { opt: 1 })}${field('Email', bad ? 'hello@' : 'hello@example.test', bad ? { err: 'This email address is not complete' } : {})}${field('Phone', '0800 555 0100')}${field('Address', '14 Allen Avenue, Ikeja', { span: 1 })}<div class="span">${btn('Save changes', 'admin/profile?saved', 'primary')}</div></div>`
      )}</div><div class="stick">${panel(
        'Logo',
        `<div class="pad fields"><div class="logo-now">${none ? `${ic('image')}<span class="muted">No logo yet</span>` : '<span class="orgmark big">TA</span>'}</div>${bad ? '<div class="msg" role="alert">That file is 4.2 MB. Choose one under 1 MB.</div>' : ''}<div class="acts">${btn(none ? 'Upload logo' : 'Replace logo', '', '', 'upload')}${none ? '' : btn('Remove', 'admin/profile?nologo', 'plain')}</div><p class="hint">PNG, JPG or WebP, under 1 MB. Your staff see it when they log in and in the menu.</p>${btn('See the login screen', 'shared/splash', 'plain')}</div>`
      )}</div></div>` +
      (s === 'saved' ? toast('Business profile saved') : '')
    );
  }
);

const rule = (title, text, control) =>
  `<div class="rule"><div><b>${title}</b><span class="muted">${text}</span></div>${control}</div>`;
def(
  'admin/settings',
  'Settings',
  { '': 'Filled in', changed: 'Unsaved change', invalid: 'With mistakes', saved: 'Saved' },
  (s) => {
    const bad = s === 'invalid';
    const f = (l, v, o) => field(l, v, { hide: 1, num: 1, ...o });
    return (
      head('Settings', { p: 'The rules Cadence applies for you, in every branch.' }) +
      panel(
        'Money',
        rule(
          'Spending that needs approval',
          'Anything above this waits for a manager or you.',
          f('Spending that needs approval', s === 'changed' ? '7500' : '5000', { pre: '₦' })
        ) +
          rule(
            'Cash difference to report',
            'A bigger difference at handover becomes an incident.',
            f('Cash difference to report', '500', { pre: '₦' })
          )
      ) +
      panel(
        'Customer credit',
        rule(
          'Limit for new customers',
          'A manager can raise it for one customer.',
          f('Limit for new customers', '0', { pre: '₦' })
        ) +
          rule(
            'Highest limit anyone can have',
            'Managers can’t go above this.',
            f('Highest limit anyone can have', bad ? '-1' : '200000', {
              pre: '₦',
              ...(bad ? { err: 'Enter ₦0.00 or more' } : {}),
            })
          ) +
          rule(
            'Sales over the limit',
            'What happens when a customer has no credit left.',
            field('Sales over the limit', 'Stop the sale', {
              hide: 1,
              opts: ['Stop the sale', 'Ask a manager'],
            })
          )
      ) +
      panel(
        'Stock',
        rule(
          'Stock difference to report',
          'A bigger gap between count and records becomes an incident.',
          f('Stock difference to report', '2', { unit: '%' })
        ) +
          rule(
            'Low material warnings',
            'Shown on the manager’s overview and yours.',
            field('Low material warnings', 'On', { hide: 1, opts: ['On', 'Off'] })
          )
      ) +
      panel(
        'Shifts',
        rule(
          'Morning shift',
          'Used when you assign shifts.',
          `<div class="times">${field('Morning starts', '07:00', { hide: 1, type: 'time' })}<span>to</span>${field('Morning ends', '17:00', { hide: 1, type: 'time' })}</div>`
        ) +
          rule(
            'Evening shift',
            '',
            `<div class="times">${field('Evening starts', '17:00', { hide: 1, type: 'time' })}<span>to</span>${field('Evening ends', '23:00', { hide: 1, type: 'time' })}</div>`
          )
      ) +
      `<div class="savebar">${s === 'changed' || bad ? `<span class="${bad ? 'neg' : 'muted'}">${bad ? 'Fix the credit limit to save.' : '1 change not saved'}</span>${btn('Undo', 'admin/settings')}${btn('Save settings', bad ? '' : 'admin/settings?saved', 'primary')}` : `<span class="muted">All changes saved</span>${off('Save settings')}`}</div>` +
      (s === 'saved' ? toast('Settings saved') : '')
    );
  }
);

const PLANS = [
  ['Starter', 'One shop', '45,000.00', '486,000.00', ['1 branch', '5 staff', '3 departments']],
  [
    'Growth',
    'Growing bakeries',
    '50,000.00',
    '540,000.00',
    ['3 branches', '20 staff', '15 departments'],
  ],
  [
    'Enterprise',
    'High-volume bakeries',
    '65,000.00',
    '702,000.00',
    ['10 branches', '100 staff', '100 departments'],
  ],
];
/* Tag and saving shown on a yearly plan. */
const DEAL = [
  ['10% off', '12 months is ₦540,000.00. You save ₦54,000.00.'],
  ['10% off', '12 months is ₦600,000.00. You save ₦60,000.00.'],
  ['10% off', '12 months is ₦780,000.00. You save ₦78,000.00.'],
];
const planCards = (year) =>
  `<div class="plans">${PLANS.map(([a, b, m, y, has], i) => `<section class="plan${i === 1 ? ' mine' : ''}"><header><h2>${a}</h2>${i === 1 ? chip('Your plan') : ''}</header><p class="muted">${b}</p><p class="cost"><b>₦${year ? y : m}</b> ${year ? 'a year' : 'a month'}${year ? ' ' + chip(DEAL[i][0], 'ok') : ''}</p>${year ? `<p class="hint">${DEAL[i][1]}</p>` : ''}<ul>${has.map((x) => `<li>${ic('check')}${x}</li>`).join('')}</ul>${i === 1 ? off('Current plan') : i ? btn(`Move up to ${a}`, 'admin/plans?confirm', 'primary') : `${off(`Move down to ${a}`)}<p class="hint">You have 7 staff. Starter allows 5.</p>`}</section>`).join('')}</div>`;
def(
  'admin/subscription',
  'Subscription',
  { '': 'Active', late: 'Payment failed', loading: 'Loading', error: 'Failed to load' },
  (s) =>
    head('Subscription', {
      p: 'Only you, the owner, can see this page.',
      acts: s === 'loading' || s === 'error' ? '' : btn('See all plans', 'admin/plans', 'primary'),
    }) +
    (s === 'loading' || s === 'error'
      ? panel('', table([{ h: 'Plan', m: 't' }], [], { what: 'your plan' }))
      : (s === 'late'
          ? note(
              'Your last payment did not go through',
              'Pay by 6 January to keep your staff working without a break.',
              'bad',
              btn('Pay ₦50,000.00')
            )
          : '') +
        `<div class="cols even">${panel(
          'Growth, monthly',
          `<div class="pad">${facts([
            ['Price', '₦50,000.00 a month'],
            [
              s === 'late' ? 'Was due' : 'Renews',
              s === 'late' ? '30 December 2026' : '30 January 2027',
            ],
          ])}</div>`,
          chip(s === 'late' ? 'Payment due' : 'Active', s === 'late' ? 'bad' : 'ok')
        )}${panel(
          'What you use',
          `<div class="pad usage">${[
            ['Branches', 1, 3],
            ['Departments', 4, 15],
            ['Staff', 7, 20],
          ]
            .map(([a, v, m]) => `<div><span>${a}</span><b>${v} of ${m}</b>${meter(v, m)}</div>`)
            .join('')}</div>`
        )}</div>` +
        panel(
          'Payments',
          table(
            [
              { h: 'Date', m: 't' },
              { h: 'Plan', m: 's' },
              { h: 'Status', m: 'c' },
              { h: 'Amount', n: 1, m: 'v' },
            ],
            [
              [
                '30 Dec 2026',
                'Growth, monthly',
                s === 'late' ? chip('Failed', 'bad') : chip('Paid', 'ok'),
                '₦50,000.00',
              ],
              ['30 Nov 2026', 'Growth, monthly', chip('Paid', 'ok'), '₦50,000.00'],
            ]
          )
        ))
);
def(
  'admin/plans',
  'Choose a plan',
  { '': 'Monthly', yearly: 'Yearly', confirm: 'Confirm a change', error: 'Failed to load' },
  (s) =>
    head('Choose a plan', { back: ['Subscription', 'admin/subscription'] }) +
    (s === 'error'
      ? panel('', table([], [], { what: 'the plans' }))
      : `<div class="bar loose"><div class="seg" role="group" aria-label="How often you pay"><a href="#admin/plans"${s === 'yearly' ? '' : ' aria-current="true"'}>Monthly</a><a href="#admin/plans?yearly"${s === 'yearly' ? ' aria-current="true"' : ''}>Yearly</a></div><span class="muted">Pay yearly and save 10%.</span></div>` +
        planCards(s === 'yearly')) +
    (s === 'confirm'
      ? dialog(
          'Move up to Enterprise?',
          'You go to the payment page to pay ₦65,000.00. The new limits start as soon as the payment is confirmed.',
          facts([
            ['Branches', '3 to 10'],
            ['Staff', '20 to 100'],
          ]),
          btn('Stay on Growth', 'admin/plans') + btn('Go to payment', '', 'primary'),
          'admin/plans'
        )
      : '')
);
