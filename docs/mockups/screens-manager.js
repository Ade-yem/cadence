/* Manager. Runs purchasing, stock, money and the catalogue for one branch. */
const POS = [
  ['PO-000019', 'Sweetline Sugar', '100 kg Sugar', '2 Jan', '₦140,000.00', chip('Open', 'wait')],
  [
    'PO-000018',
    'Lagos Flour Mills',
    '400 kg Flour',
    'Today',
    '₦380,000.00',
    chip('200 kg still to come', 'wait'),
  ],
  ['PO-000017', 'PackRight', '2,000 Bread nylon', '22 Dec', '₦50,000.00', chip('Received', 'ok')],
];
const poTabs = (on) =>
  tabs(
    [
      ['Purchase orders', 'manager/orders'],
      ['Deliveries', 'manager/deliveries'],
    ],
    on
  );
const poTable = (to) =>
  table(
    [
      { h: 'Order', m: 't' },
      { h: 'Items', m: 's' },
      { h: 'Expected', m: 'x' },
      { h: 'Status', m: 'c' },
      { h: 'Total', n: 1, m: 'v' },
    ],
    POS.map(([a, b, c, d, e, f]) => ({ go: to, cells: [sub(a, b), c, d, f, e] })),
    {
      what: 'purchase orders',
      empty: [
        'No purchase orders yet',
        'Raise one when you order from a supplier, then receive deliveries against it.',
        to.startsWith('admin') ? '' : btn('Raise purchase order', 'manager/order-new', 'primary'),
      ],
    }
  );
const DELS = [
  [
    'RCV-000027',
    'Lagos Flour Mills',
    '200 kg Flour',
    'LFM-7731',
    'Today, 10:15 am',
    '₦190,000.00',
    chip('Received', 'ok'),
  ],
  [
    'RCV-000026',
    'PackRight',
    '2,000 Bread nylon',
    'PR-1180',
    '22 Dec, 9:30 am',
    '₦50,000.00',
    chip('Received', 'ok'),
  ],
  [
    'RCV-000025',
    'Dairyfield',
    '20 kg Butter',
    'DF-402',
    '20 Dec, 3:12 pm',
    '₦96,000.00',
    chip('Reversed', 'bad'),
  ],
];
const delTable = (to) =>
  table(
    [
      { h: 'Delivery', m: 't' },
      { h: 'Items', m: 's' },
      { h: 'Supplier’s reference', m: 'x' },
      { h: 'Received', m: 'x' },
      { h: 'Status', m: 'c' },
      { h: 'Total', n: 1, m: 'v' },
    ],
    DELS.map(([a, b, c, d, e, f, g]) => ({ go: to, cells: [sub(a, b), c, d, e, g, f] })),
    {
      what: 'deliveries',
      empty: [
        'No deliveries yet',
        'Record one when goods arrive. Stock goes up as soon as you save.',
      ],
    }
  );

const poLines = (bad) =>
  `<div class="lines"><div class="line l-po headrow"><span>Material</span><span>Quantity</span><span>Unit cost</span><span class="num">Amount</span><span></span></div><div class="line l-po">${field('Material', 'Flour', { hide: 1, opts: ['Flour', 'Sugar', 'Butter'] })}<div data-l="Quantity">${field('Quantity of Flour', bad ? '0' : '200', { hide: 1, num: 1, unit: 'kg', ...(bad ? { err: 'Must be above 0' } : {}) })}</div><div data-l="Unit cost">${field('Unit cost of Flour', '950', { hide: 1, num: 1, pre: '₦' })}</div><div class="cell num strong">${bad ? '–' : '₦190,000.00'}</div><button class="btn plain icon rm" aria-label="Remove Flour">${ic('x')}</button></div></div><div class="pad" style="padding-top:8px">${btn('Add material', '', 'plain', 'plus')}</div>`;
def(
  'manager/order-new',
  'Raise purchase order',
  { '': 'Filled in', invalid: 'With mistakes' },
  (s) =>
    head('Raise purchase order', { back: ['Purchasing', 'manager/orders'] }) +
    `<div class="cols"><div>${panel('Materials', poLines(s))}</div><div class="stick">${panel('Order', `<div class="pad fields">${field('Supplier', s ? '' : 'Lagos Flour Mills', { opts: ['Lagos Flour Mills', 'Sweetline Sugar', 'PackRight'], ...(s ? { err: 'Choose who you are buying from' } : {}) })}${field('Expected', '2027-01-04', { type: 'date', opt: 1 })}${field('Notes', '', { area: 1, opt: 1 })}${facts([['Total', s ? '–' : '₦190,000.00', 'sum']])}${btn('Raise purchase order', s ? '' : 'manager/orders', 'primary wide')}</div>`)}</div></div>`
);
def(
  'manager/deliveries',
  'Deliveries',
  { ...LIST, detail: 'Delivery open', reverse: 'Reverse' },
  (s) =>
    head('Purchasing', {
      acts:
        btn('Raise purchase order', 'manager/order-new') +
        btn('Record delivery', 'manager/delivery-new', 'primary'),
    }) +
    poTabs('Deliveries') +
    panel(
      '',
      bar(
        search('Delivery number, supplier or reference') +
          pick('Date', ['Last 30 days', 'Last 7 days', 'Today'])
      ) + delTable('manager/deliveries?detail')
    ) +
    (s === 'detail' || s === 'reverse'
      ? drawer(
          'RCV-000027',
          'Lagos Flour Mills, today at 10:15 am',
          `${facts([
            ['Purchase order', '<a href="#manager/orders?detail">PO-000018</a>'],
            ['Supplier’s reference', 'LFM-7731'],
            ['Received by', 'Adeyinka'],
          ])}<h3>Items</h3>${facts([
            ['Flour, 200 kg at ₦950.00', '₦190,000.00'],
            ['Total', '₦190,000.00', 'sum'],
          ])}`,
          btn('Reverse delivery', 'manager/deliveries?reverse'),
          'manager/deliveries'
        )
      : '') +
    (s === 'reverse'
      ? dialog(
          'Reverse RCV-000027?',
          '200 kg of Flour leaves the store. The delivery stays in the records, marked reversed.',
          field('Reason', '', { ph: 'For example: recorded twice' }),
          btn('Keep delivery', 'manager/deliveries?detail') + btn('Reverse delivery', '', 'danger'),
          'manager/deliveries?detail'
        )
      : '')
);
def(
  'manager/delivery-new',
  'Record delivery',
  { '': 'Against an order', invalid: 'With mistakes', saved: 'Saved' },
  (s) => {
    const bad = s === 'invalid';
    return (
      head('Record delivery', {
        back: ['Purchasing', 'manager/deliveries'],
        p: 'Enter what arrived, not what was ordered.',
      }) +
      `<div class="cols"><div>${panel('What arrived', poLines(bad))}</div><div class="stick">${panel('Delivery', `<div class="pad fields">${field('Purchase order', 'PO-000018, Lagos Flour Mills', { opts: ['PO-000018, Lagos Flour Mills', 'PO-000019, Sweetline Sugar', 'No purchase order'], hint: '200 kg of Flour still to come' })}${field('Supplier’s reference', bad ? '' : 'LFM-7731', bad ? { err: 'Enter the number on the supplier’s invoice or waybill' } : { hint: 'On the invoice or waybill' })}${field('Date received', '2026-12-30', { type: 'date' })}${facts([['Total', bad ? '–' : '₦190,000.00', 'sum']])}${btn('Record delivery', bad ? '' : 'manager/delivery-new?saved', 'primary wide')}</div>`)}</div></div>` +
      (s === 'saved' ? toast('RCV-000027 recorded. Flour is now 440 kg.') : '')
    );
  }
);

const matTable = (to) =>
  table(
    [
      { h: 'Material', m: 't' },
      { h: 'Last change', m: 's' },
      { h: 'Warn at', n: 1, m: 'x' },
      { h: '', m: 'c' },
      { h: 'On hand', n: 1, m: 'v' },
    ],
    [
      ['Flour', 'Used in BAT-000061, 1:10 pm', '100 kg', '', '344 kg'],
      ['Sugar', 'Used in BAT-000061, 1:10 pm', '20 kg', '', '54 kg'],
      ['Butter', 'Used in BAT-000059, 8:25 am', '10 kg', chip('Low', 'wait'), '6 kg'],
      ['Yeast', 'Used in BAT-000061, 1:10 pm', '2 kg', '', '3.3 kg'],
      ['Bread nylon', 'Used in BAT-000061, 1:10 pm', '500', '', '600'],
    ].map((c) => ({ go: to, cells: c })),
    { what: 'stock', empty: ['No stock yet', 'Record a delivery to bring materials in.'] }
  );
const flour = () =>
  moves([
    ['Used in BAT-000061', 'Today, 1:10 pm', '−64 kg', '344 kg left'],
    ['Used in BAT-000060', 'Today, 10:40 am', '−32 kg', '408 kg left'],
    ['Delivery RCV-000027', 'Today, 10:15 am', '+200 kg', '440 kg left'],
    ['Used in BAT-000055', '29 Dec, 2:20 pm', '−60 kg', '240 kg left'],
  ]);

const MONEY = [
  ['Order ORD-000148', 'Cash, taken by Adeola', '4:12 pm', '+₦14,400.00', ''],
  ['Repayment from Grand Cafe', 'Cash, taken by Adeola', '3:40 pm', '+₦15,000.00', ''],
  ['Order ORD-000147', 'Cash, taken by Adeola', '2:55 pm', '+₦18,000.00', ''],
  ['Empty flour sacks sold', 'Other income, Adeyinka', '2:10 pm', '+₦8,000.00', ''],
  ['Generator diesel', 'Fuel, paid by Adeola', '1:30 pm', '−₦4,500.00', ''],
  ['Order ORD-000145', 'Cash, taken by Adeola', '12:05 pm', '+₦4,200.00', ''],
  ['Order ORD-000144', 'Transfer GTB-88213, taken by Adeola', '11:20 am', '+₦45,000.00', ''],
  ['Flour delivery transport', 'Transport, paid by Adeyinka', '10:15 am', '−₦6,000.00', ''],
  ['Order ORD-000143', 'Cash, taken by Adeola', '9:40 am', '+₦29,600.00', ''],
];
const PAST_MONEY = [
  [
    'Cash given to Adeyinka',
    'From the Reception drawer, by Tunde. Not income or spending',
    '10:52 pm',
    '₦68,150.00',
  ],
  ['Orders ORD-000131 to 000141', 'Cash, taken by Adeola and Tunde', 'All day', '+₦64,150.00'],
  ['Orders ORD-000134 and 000139', 'Transfer, taken by Adeola', '1:15 pm', '+₦32,000.00'],
  ['Repayment from Mama Ngozi Stores', 'Cash, taken by Tunde', '6:20 pm', '+₦8,000.00'],
  ['Cleaning supplies', 'Supplies, paid by Adeola', '9:30 am', '−₦4,000.00'],
];
/** Follows Reception's cash from the opening float to whoever took it at the end of the day. */
const cashTrail = (past) =>
  panel(
    'Where Reception’s cash went',
    `<div class="pad">${strip(
      past
        ? [
            ['Opening float', '₦20,000.00'],
            ['Cash taken', '₦72,150.00', '+'],
            ['Paid out', '₦4,000.00', '−'],
            ['Given to Adeyinka', '₦68,150.00', '−'],
            ['Left as float', '₦20,000.00', '=', 'total'],
          ]
        : [
            ['Opening float', '₦20,000.00'],
            ['Cash taken', '₦81,200.00', '+'],
            ['Paid out', '₦4,500.00', '−'],
            ['Given to someone', '₦0.00', '−'],
            ['In the drawer', '₦96,700.00', '=', 'total'],
          ]
    )}</div>`
  );
const moneyView = (s, to) =>
  bar(dayPick(to, s === 'day') + `<b>${s === 'day' ? 'Tuesday 29 December' : 'Today'}</b>`).replace(
    'class="bar"',
    'class="bar loose"'
  ) +
  (s === 'empty' || s === 'error' || s === 'loading'
    ? ''
    : strip(
        s === 'day'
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
      ) + cashTrail(s === 'day')) +
  panel(
    'Every movement',
    bar(
      pick('Type', ['Money in and out', 'Money in', 'Money out']) +
        pick('Method', ['Cash and transfer', 'Cash', 'Transfer'])
    ) +
      table(
        [
          { h: 'What', m: 't' },
          { h: 'Details', m: 's' },
          { h: 'Time', m: 'c' },
          { h: 'Amount', n: 1, m: 'v' },
        ],
        [
          ...(s !== 'day'
            ? [
                {
                  go: `${to}?approve`,
                  cells: [
                    'Oven repair',
                    'Repairs, asked by Adeola. Not counted yet',
                    chip('Needs approval', 'wait'),
                    '₦12,000.00',
                  ],
                },
              ]
            : []),
          ...(s === 'day' ? PAST_MONEY : MONEY).map(([a, b, c, d]) => [a, b, c, d]),
        ],
        {
          what: 'the money records',
          empty: [
            'No money recorded on this day',
            'Order payments, repayments, income and spending all appear here.',
          ],
        }
      )
  );
def(
  'manager/finances',
  'Finances',
  {
    ...LIST,
    day: 'Another day',
    receive: 'Confirm cash from Reception',
    in: 'Record money in',
    out: 'Record money out',
    invalid: 'With mistakes',
    approve: 'Approve spending',
    own: 'Own spending',
  },
  (s) => {
    const inn = s === 'in',
      bad = s === 'invalid';
    return (
      head('Finances', {
        p: 'All money in and out of Main Branch.',
        acts:
          btn('Record money in', 'manager/finances?in') +
          btn('Record money out', 'manager/finances?out', 'primary'),
      }) +
      moneyView(s, 'manager/finances') +
      (s === 'receive'
        ? drawer(
            'Confirm cash from Reception',
            'Adeola gave you this at 4:35 pm',
            `${facts([
              ['Amount', '₦50,000.00'],
              ['Reason', 'To bank'],
            ])}<div class="fields" style="margin-top:12px">${field('Amount you counted', '50000', { num: 1, pre: '₦' })}</div><p class="hint" style="margin-top:12px">This moves cash between people. It does not change income or spending.</p>`,
            btn('I didn’t receive this') + btn('Confirm ₦50,000.00', 'manager/finances', 'primary'),
            'manager/finances'
          )
        : '') +
      (inn || s === 'out' || bad
        ? drawer(
            inn ? 'Record money in' : 'Record money out',
            inn
              ? 'For income that is not an order or a repayment. Reception records those.'
              : 'For spending that is not a supplier delivery.',
            `<div class="fields">${field('Amount', bad ? '0' : '', { num: 1, pre: '₦', ...(bad ? { err: 'Enter an amount above ₦0.00' } : {}) })}${field(inn ? 'Where it came from' : 'Category', '', { opts: inn ? ['Scrap and packaging sold', 'Refund from supplier', 'Owner’s money', 'Other'] : ['Fuel', 'Repairs', 'Transport', 'Utilities', 'Supplies', 'Wages', 'Other'], ...(bad ? { err: 'Choose a category' } : {}) })}${seg(
              'Method',
              [
                ['Cash', `manager/finances?${s}`],
                ['Bank transfer', `manager/finances?${s}`],
              ],
              'Cash'
            )}${field('Reason', bad ? 'Diesel' : '', { ph: inn ? 'For example: 40 empty flour sacks' : 'For example: diesel for the generator' })}${field(inn ? 'Received from' : 'Paid to', '', { opt: 1 })}</div>${inn ? '' : '<p class="hint" style="margin-top:16px">Over ₦5,000.00 needs approval from someone else.</p>'}`,
            btn('Cancel', 'manager/finances') +
              btn(
                inn ? 'Save money in' : 'Save money out',
                inn ? 'manager/finances' : 'manager/finances?invalid',
                'primary'
              ),
            'manager/finances'
          )
        : '') +
      (s === 'approve' || s === 'own'
        ? drawer(
            'Oven repair',
            'EXP-000032, today at 3:55 pm',
            facts([
              ['Amount', '₦12,000.00'],
              ['Category', 'Repairs'],
              ['Asked by', s === 'own' ? 'You' : 'Adeola'],
              ['Paid to', 'Femi Electricals'],
              ['Reason', 'Replace the oven thermostat'],
            ]) +
              (s === 'own'
                ? '<p class="hint" style="margin-top:12px">You recorded this, so someone else has to approve it. The owner can see it.</p>'
                : ''),
            s === 'own'
              ? ''
              : btn('Reject', '') + btn('Approve ₦12,000.00', 'manager/finances', 'primary'),
            'manager/finances'
          )
        : '')
    );
  }
);

def(
  'manager/batches',
  'Batches',
  { ...LIST, detail: 'Batch open', reverse: 'Reverse' },
  (s) =>
    head('Batches', { p: 'What Production made, what it used, and whether Dispatch agreed.' }) +
    panel(
      '',
      bar(
        search('Batch number or product') +
          pick('Status', ['Any status', 'Waiting for Dispatch', 'Accepted', 'Reversed'])
      ) +
        table(batchCols, batchRows('manager/batches?detail'), {
          what: 'batches',
          empty: ['No batches yet', 'Production records them as they come out of the oven.'],
        })
    ) +
    (s === 'detail' || s === 'reverse'
      ? batchDetail('manager/batches', btn('Reverse batch', 'manager/batches?reverse'))
      : '') +
    (s === 'reverse'
      ? dialog(
          'Reverse BAT-000061?',
          'The materials go back into the store and Dispatch no longer sees the transfer. The batch stays in the records, marked reversed.',
          field('Reason', '', { ph: 'For example: wrong product chosen' }),
          btn('Keep batch', 'manager/batches?detail') + btn('Reverse batch', '', 'danger'),
          'manager/batches?detail'
        )
      : '')
);

const PROD_ROWS = [
  ['Family Loaf', 'LOAF-FAM', 'each', '₦1,200.00', chip('On sale', 'ok')],
  ['Sandwich Loaf', 'LOAF-SAN', 'each', '₦1,000.00', chip('On sale', 'ok')],
  ['Butter Rolls', 'ROLL-06', 'pack', '₦900.00', chip('On sale', 'ok')],
  ['Meat Pie', 'PIE-MEAT', 'each', '₦700.00', chip('On sale', 'ok')],
  ['Chin Chin 500 g', 'CHIN-500', 'each', '₦1,500.00', chip('On sale', 'ok')],
  ['Coconut Bread', 'LOAF-COC', 'each', 'No price', chip('Can’t be sold yet', 'wait')],
];
const catalogue = (base) => (s) => {
  const f = s === 'form' || s === 'invalid' || s === 'price';
  const bad = s === 'invalid',
    ed = s === 'price';
  return (
    head('Catalogue', {
      p: 'What you sell and what you make it from.',
      acts: btn('Add product', `${base}?form`, 'primary', 'plus'),
    }) +
    tabs(
      [
        ['Products', base],
        ['Materials', `${base}?materials`],
      ],
      s === 'materials' ? 'Materials' : 'Products'
    ) +
    panel(
      '',
      bar(search('Name or code') + pick('Show', ['Active', 'Archived', 'All'])) +
        (s === 'materials'
          ? table(
              [
                { h: 'Material', m: 't' },
                { h: 'Code', m: 's' },
                { h: 'Measured in', m: 'c' },
                { h: 'Warn at', n: 1, m: 'v', p: 'Warn at' },
              ],
              [
                ['Flour', 'MAT-FLOUR', 'kg', '100 kg'],
                ['Sugar', 'MAT-SUGAR', 'kg', '20 kg'],
                ['Butter', 'MAT-BUTTER', 'kg', '10 kg'],
                ['Yeast', 'MAT-YEAST', 'kg', '2 kg'],
                ['Bread nylon', 'PKG-NYLON', 'each', '500'],
              ]
            )
          : table(
              [
                { h: 'Product', m: 't' },
                { h: 'Code', m: 's' },
                { h: 'Sold by', m: 'x' },
                { h: 'Status', m: 'c' },
                { h: 'Price', n: 1, m: 'v' },
              ],
              PROD_ROWS.map((c) => ({
                go: `${base}?price`,
                cells: [c[0], c[1], c[2], c[4], c[3]],
              })),
              {
                what: 'the catalogue',
                empty: [
                  'No products yet',
                  'Reception can’t take an order until you add a product with a price.',
                  btn('Add product', `${base}?form`, 'primary'),
                ],
              }
            ))
    ) +
    (f
      ? drawer(
          ed ? 'Family Loaf' : 'Add product',
          '',
          `<div class="fields">${field('Name', ed ? 'Family Loaf' : bad ? 'Family Loaf' : '')}${field('Code', ed || bad ? 'LOAF-FAM' : '', bad ? { err: 'Family Loaf already uses this code' } : {})}${field('Sold by', ed || bad ? 'each' : '', { opts: ['each', 'pack', 'kg'] })}${field('Price', ed ? '1250' : bad ? '-5' : '', { num: 1, pre: '₦', opt: !bad && !ed, ...(bad ? { err: 'Enter a price of ₦0.01 or more' } : { hint: ed ? 'Was ₦1,200.00. Orders already taken keep the old price.' : 'You can add the price later, but it can’t be sold without one.' }) })}${field('Warn me when stock falls to', ed ? '20' : '', { num: 1, opt: 1 })}</div>`,
          (ed ? btn('Archive', '') : btn('Cancel', base)) +
            btn(ed ? 'Save changes' : 'Add product', ed ? base : `${base}?invalid`, 'primary'),
          base
        )
      : '')
  );
};
const CAT_STATES = {
  ...LIST,
  materials: 'Materials',
  form: 'Add product',
  invalid: 'With mistakes',
  price: 'Change a price',
};
def('manager/catalogue', 'Catalogue', CAT_STATES, catalogue('manager/catalogue'));

def(
  'manager/suppliers',
  'Suppliers',
  { ...LIST, form: 'Edit supplier', invalid: 'With mistakes' },
  (s) =>
    head('Suppliers', { acts: btn('Add supplier', 'manager/suppliers?form', 'primary', 'plus') }) +
    panel(
      '',
      bar(search('Supplier or contact')) +
        table(
          [
            { h: 'Supplier', m: 't' },
            { h: 'Contact', m: 's' },
            { h: 'Phone', m: 'x' },
            { h: 'Last delivery', n: 1, m: 'v' },
          ],
          [
            ['Lagos Flour Mills', 'Sales desk', '0801 555 0111', 'Today'],
            ['PackRight', 'Bisi', '0802 555 0122', '22 Dec'],
            ['Dairyfield', 'Order line', '0803 555 0133', '20 Dec'],
            ['Sweetline Sugar', 'Chidi', '0805 555 0144', '11 Dec'],
          ].map((c) => ({ go: 'manager/suppliers?form', cells: c })),
          {
            what: 'suppliers',
            empty: [
              'No suppliers yet',
              'Add who you buy from, then raise a purchase order.',
              btn('Add supplier', 'manager/suppliers?form', 'primary'),
            ],
          }
        )
    ) +
    (s === 'form' || s === 'invalid'
      ? drawer(
          'Lagos Flour Mills',
          '',
          `<div class="fields">${field('Name', s === 'invalid' ? '' : 'Lagos Flour Mills', s === 'invalid' ? { err: 'Enter the supplier’s name' } : {})}${field('Contact', 'Sales desk', { opt: 1 })}${field('Phone', '0801 555 0111', { opt: 1 })}${field('Email', s === 'invalid' ? 'orders@' : '', { opt: 1, ...(s === 'invalid' ? { err: 'This email address is not complete' } : {}) })}</div>`,
          btn('Archive') + btn('Save changes', 'manager/suppliers', 'primary'),
          'manager/suppliers'
        )
      : '')
);
def(
  'manager/customers',
  'Customers and credit limits',
  { ...LIST, limit: 'Change credit limit', invalid: 'Above the maximum' },
  (s) =>
    head('Customers', { p: 'Set how much each customer may owe.' }) +
    panel(
      '',
      bar(search('Name or phone')) +
        table(
          [
            { h: 'Customer', m: 't' },
            { h: 'Phone', m: 's' },
            { h: 'Owes', n: 1, m: 'c', p: 'Owes' },
            { h: 'Can still use', n: 1, m: 'x' },
            { h: 'Credit limit', n: 1, m: 'v', p: 'Limit' },
          ],
          CUST.map(([a, b, c, d, e]) => ({
            go: 'manager/customers?limit',
            cells: [a, b, d, e, c],
          })),
          { what: 'customers', empty: ['No customers yet', 'Reception adds them when they order.'] }
        )
    ) +
    (s === 'limit' || s === 'invalid'
      ? drawer(
          'Grand Cafe',
          '0803 555 0142',
          `${facts([
            ['Limit now', '₦100,000.00'],
            ['Owes', '₦60,000.00'],
          ])}<div class="fields" style="margin-top:16px">${field('New credit limit', s === 'invalid' ? '500000' : '150000', { num: 1, pre: '₦', ...(s === 'invalid' ? { err: 'The most your business allows is ₦200,000.00. The owner can change that in Settings.' } : { hint: 'Up to ₦200,000.00' }) })}</div>${s === 'invalid' ? '' : facts([['Can still use', '₦90,000.00', 'sum']])}`,
          btn('Cancel', 'manager/customers') + btn('Save limit', 'manager/customers', 'primary'),
          'manager/customers'
        )
      : '')
);

const INC = [
  [
    'Butter Rolls 2 packs short',
    'BAT-000059: sent 80, counted 78',
    'Today, 8:50 am',
    chip('Dispatch count', 'wait'),
  ],
  [
    'Butter Rolls below expected',
    'BAT-000059: made 80 of 84',
    'Today, 8:25 am',
    chip('Production', 'wait'),
  ],
];
def(
  'manager/incidents',
  'Incidents',
  { ...LIST, detail: 'Incident open' },
  (s) =>
    head('Incidents', { p: 'Counts and yields that did not match.' }) +
    panel(
      '',
      bar(
        pick('Type', ['All types', 'Dispatch count', 'Production', 'Shift cash']) +
          pick('Date', ['Last 7 days', 'Last 30 days'])
      ) +
        table(
          [
            { h: 'What happened', m: 't' },
            { h: 'Figures', m: 's' },
            { h: 'When', m: 'x' },
            { h: 'From', n: 1, m: 'v' },
          ],
          INC.map((c) => ({ go: 'manager/incidents?detail', cells: c })),
          {
            what: 'incidents',
            empty: ['No incidents', 'Every count and handover has matched so far.'],
          }
        )
    ) +
    (s === 'detail'
      ? drawer(
          'Butter Rolls 2 packs short',
          'Today at 8:50 am',
          `${strip([
            ['Sent', '80'],
            ['Counted', '78', '−'],
            ['Missing', '2', '=', 'off'],
          ])}${facts([
            ['Batch', '<a href="#manager/batches?detail">BAT-000059</a>'],
            ['Made by', 'Adedayo'],
            ['Counted by', 'Kamal'],
            ['Reason given', 'Two packs crushed in the crate'],
          ])}`,
          '',
          'manager/incidents'
        )
      : '')
);

/* Round 2 */
def(
  'manager/overview',
  'Overview',
  { '': 'Working day', empty: 'Nothing waiting', loading: 'Loading', error: 'Failed to load' },
  (s) =>
    head('Good afternoon, Adeyinka', {
      p: TODAY,
      acts:
        btn('Record money', 'manager/finances?out') +
        btn('Record delivery', 'manager/delivery-new', 'primary'),
    }) +
    panel(
      'Waiting for you',
      s === 'empty'
        ? state('Nothing is waiting', 'Approvals, stock differences and low materials appear here.')
        : s
          ? table([{ h: 'Work', m: 't' }], [], { what: 'your work' })
          : `<ul class="todo">
    <li><div class="grow"><b>Confirm ₦50,000.00 from Reception</b><span class="muted">Adeola gave it to you at 4:35 pm</span></div>${btn('Confirm', 'manager/finances?receive')}</li>
    <li><div class="grow"><b>Approve ₦12,000.00 for oven repair</b><span class="muted">Asked by Adeola at 3:55 pm</span></div>${btn('Review', 'manager/finances?approve')}</li>
    <li><div class="grow"><b>Butter Rolls arrived 2 packs short</b><span class="muted">BAT-000059: Production sent 80, Dispatch counted 78</span></div>${btn('Review', 'manager/incidents?detail')}</li>
    <li><div class="grow"><b>Butter is low: 6 kg left</b><span class="muted">You asked to be told at 10 kg</span></div>${btn('Order', 'manager/order-new')}</li></ul>`
    ) +
    panel('On duty now', onDuty('manager/shifts'), '<a href="#manager/shifts">Manage shifts</a>') +
    `<div class="cols even" style="margin-top:16px">${panel(
      'Money today',
      `<div class="pad">${facts([
        ['In', '₦134,200.00'],
        ['Out', '₦10,500.00'],
        ['Net', '₦123,700.00', 'sum'],
      ])}</div>`,
      '<a href="#manager/finances">Finances</a>'
    )}${panel('Still to be delivered', toCome(), '<a href="#manager/orders">Purchasing</a>')}</div>` +
    panel(
      'Latest handovers',
      handovers('manager/shifts'),
      '<a href="#manager/shifts?handovers">All handovers</a>'
    )
);
const toCome = () =>
  table(
    [
      { h: 'Material', m: 't' },
      { h: 'Supplier', m: 's' },
      { h: 'Expected', m: 'c' },
      { h: 'Still to come', n: 1, m: 'v' },
    ],
    [
      ['Flour', 'Lagos Flour Mills', chip('Due today', 'wait'), '200 kg'],
      ['Sugar', 'Sweetline Sugar', '2 Jan', '100 kg'],
    ],
    { what: 'deliveries', empty: ['Nothing to come', 'Every order has been delivered.'] }
  );
def(
  'manager/orders',
  'Purchase orders',
  { ...LIST, detail: 'Order open' },
  (s) =>
    head('Purchasing', {
      acts:
        btn('Record delivery', 'manager/delivery-new') +
        btn('Raise purchase order', 'manager/order-new', 'primary'),
    }) +
    poTabs('Purchase orders') +
    (s && !D(s)
      ? ''
      : strip([
          ['Ordered this month, 3 orders', '₦570,000.00'],
          ['Delivered, 2 deliveries', '₦240,000.00', '−'],
          ['Still to be delivered, 2 orders', '₦330,000.00', '=', 'total'],
        ]) + panel('Still to be delivered', toCome())) +
    panel(
      'All orders',
      bar(
        search('Order number or supplier') +
          pick('Status', ['Any status', 'Open', 'Partly received', 'Received', 'Cancelled'])
      ) + poTable('manager/orders?detail')
    ) +
    (s === 'detail'
      ? drawer(
          'PO-000018',
          'Lagos Flour Mills, raised by Adeyinka on 28 Dec',
          `${facts([
            ['Ordered', '400 kg'],
            ['Received', '200 kg'],
            ['Still to come', '200 kg', 'sum'],
          ])}<h3>Items</h3>${facts([
            ['Flour, 400 kg at ₦950.00', '₦380,000.00'],
            ['Total', '₦380,000.00', 'sum'],
          ])}<h3>Deliveries</h3>${facts([['RCV-000027, today', '200 kg, ₦190,000.00']])}`,
          btn('Cancel the rest') + btn('Record delivery', 'manager/delivery-new', 'primary'),
          'manager/orders'
        )
      : '')
);
def(
  'manager/stock',
  'Stock',
  { ...LIST, detail: 'Movements open', adjust: 'Adjust stock', invalid: 'Adjust with mistakes' },
  (s) =>
    head('Stock', {
      p: 'Materials in the store.',
      acts:
        btn('Adjust stock', 'manager/stock?adjust') +
        btn('Record delivery', 'manager/delivery-new', 'primary'),
    }) +
    panel('', bar(search('Material name')) + matTable('manager/stock?detail')) +
    (s === 'detail'
      ? drawer(
          'Flour',
          '344 kg on hand in the store',
          flour(),
          btn('Adjust', 'manager/stock?adjust'),
          'manager/stock'
        )
      : '') +
    (s === 'adjust' || s === 'invalid'
      ? drawer(
          'Adjust stock',
          'Use this when the shelf and the records disagree. It adds a correction; nothing is overwritten.',
          `<div class="fields">${field('Material', 'Flour', { opts: ['Flour', 'Sugar', 'Butter'] })}${field('Counted on the shelf', s === 'invalid' ? '-4' : '340', { num: 1, unit: 'kg', ...(s === 'invalid' ? { err: 'Enter 0 or more' } : {}) })}${facts(
            [
              ['In the records', '344 kg'],
              ['Correction', s === 'invalid' ? '–' : '<span class="neg">−4 kg</span>', 'sum'],
            ]
          )}${field('Reason', s === 'invalid' ? '' : 'Bag split in the store', s === 'invalid' ? { err: 'Say why the figures differ' } : {})}</div>`,
          btn('Cancel', 'manager/stock') +
            btn('Save correction', s === 'invalid' ? '' : 'manager/stock', 'primary'),
          'manager/stock'
        )
      : '')
);
