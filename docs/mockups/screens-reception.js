/* Reception: Adeola's shift on Wednesday 30 December. All screens share one set of figures. */
const ORDERS = [
  [
    'ORD-000148',
    'Walk-in customer',
    '12 Family Loaf',
    '4:12 pm',
    '₦14,400.00',
    chip('Ready to send', 'wait'),
    'Paid',
  ],
  [
    'ORD-000147',
    'Grand Cafe',
    '40 Sandwich Loaf, 20 Butter Rolls',
    '2:55 pm',
    '₦58,000.00',
    chip('In Dispatch'),
    '₦40,000.00 on credit',
  ],
  [
    'ORD-000146',
    'Mama Ngozi Stores',
    '30 Family Loaf',
    '2:31 pm',
    '₦36,000.00',
    chip('Awaiting payment', 'wait'),
    'Unpaid',
  ],
  [
    'ORD-000145',
    'Walk-in customer',
    '6 Meat Pie',
    '12:05 pm',
    '₦4,200.00',
    chip('Fulfilled', 'ok'),
    'Paid',
  ],
  [
    'ORD-000144',
    'Bluebird School',
    '50 Butter Rolls',
    '11:20 am',
    '₦45,000.00',
    chip('In Dispatch'),
    'Paid',
  ],
  [
    'ORD-000143',
    'Walk-in customer',
    '20 Family Loaf, 8 Meat Pie',
    '9:40 am',
    '₦29,600.00',
    chip('Fulfilled', 'ok'),
    'Paid',
  ],
  [
    'ORD-000142',
    'Walk-in customer',
    '5 Family Loaf',
    '8:15 am',
    '₦6,000.00',
    chip('Cancelled', 'bad'),
    'Unpaid',
  ],
];
const orderCols = [
  { h: 'Order', m: 't' },
  { h: 'Items', m: 's' },
  { h: 'Taken', m: 'x' },
  { h: 'Payment', m: 'x' },
  { h: 'Status', m: 'c' },
  { h: 'Total', m: 'v', n: 1 },
];
const orderRows = (list, to) =>
  list.map(([no, who, items, at, total, st, pay]) => ({
    go: to,
    cells: [sub(no, who), items, at, pay, st, total],
  }));

def(
  'reception/overview',
  'Overview',
  {
    '': 'Shift open',
    available: 'What’s available',
    cashout: 'Cash taken out',
    given: 'Cash given to someone',
    cashbad: 'Cash with mistakes',
    noshift: 'No shift open',
    empty: 'New day',
    loading: 'Loading',
    error: 'Failed to load',
  },
  (s) => {
    const quiet = s === 'empty' || s === 'noshift';
    return (
      head('Good afternoon, Adeola', {
        p: 'Wednesday 30 December',
        acts:
          btn('See what’s available', 'reception/overview?available') +
          btn('Record cash taken out', 'reception/overview?cashout') +
          btn('New order', 'reception/order-new', 'primary', 'plus'),
      }) +
      (quiet
        ? note(
            'No shift is open',
            'Open one before you take a payment, so the cash is counted against your name.',
            'wait',
            btn('Open shift', 'reception/shift?open')
          )
        : strip([
            ['Opening float', '₦20,000.00'],
            ['Cash taken', '₦81,200.00', '+'],
            ['Cash paid out', '₦4,500.00', '−'],
            ['Should be in the drawer', '₦96,700.00', '=', 'total'],
          ])) +
      panel(
        'Waiting for you',
        quiet
          ? state(
              'Nothing is waiting',
              'Paid orders to send and unpaid orders to settle appear here.'
            )
          : `<ul class="todo">
            <li><div class="grow"><b>1 paid order to send to Dispatch</b><span class="muted">ORD-000148, walk-in customer, 12 Family Loaf</span></div>${btn('Review', 'reception/order?paid')}</li>
            <li><div class="grow"><b>1 order awaiting payment</b><span class="muted">ORD-000146, Mama Ngozi Stores, ₦36,000.00</span></div>${btn('Take payment', 'reception/order')}</li>
          </ul>`
      ) +
      panel(
        'Today’s orders',
        table(orderCols, orderRows(ORDERS.slice(0, 5), 'reception/order'), {
          what: 'orders',
          empty: ['No orders yet today', 'Orders you take will be listed here.'],
        }),
        `<a href="#reception/orders">All orders</a>`
      ) +
      (s === 'available' ? availableNow() : '') +
      (/^(cashout|given|cashbad)$/.test(s) ? cashOut(s, 'reception/overview') : '')
    );
  }
);

def(
  'reception/orders',
  'Orders',
  { ...LIST, filtered: 'No match' },
  (s) =>
    head('Orders', { acts: btn('New order', 'reception/order-new', 'primary', 'plus') }) +
    tabs(
      [
        ['All', 'reception/orders'],
        ['Awaiting payment', 'reception/orders'],
        ['Ready to send', 'reception/orders'],
        ['In Dispatch', 'reception/orders'],
        ['Fulfilled', 'reception/orders'],
        ['Cancelled', 'reception/orders'],
      ],
      'All'
    ) +
    panel(
      '',
      bar(
        search('Order number or customer') + pick('Date', ['Today', 'Last 7 days', 'Last 30 days']),
        s ? '' : '7 orders'
      ) +
        (s === 'filtered'
          ? state(
              'No orders match “Bluebrid”',
              'Check the spelling, or search all dates.',
              btn('Clear search', 'reception/orders')
            )
          : table(orderCols, orderRows(ORDERS, 'reception/order'), {
              what: 'orders',
              empty: [
                'No orders yet',
                'Take the first order of the day to start this list.',
                btn('New order', 'reception/order-new', 'primary'),
              ],
            }) + (s ? '' : pager('1 to 7 of 7')))
    )
);

/* name, price, quantity in the sample order, sold by, left in Dispatch */
const PRODUCTS = [
  ['Family Loaf', 1200, 12, 'each', 64],
  ['Sandwich Loaf', 1000, 0, 'each', 205],
  ['Butter Rolls', 900, 0, 'pack of 6', 28],
  ['Meat Pie', 700, 4, 'each', 46],
  ['Chin Chin 500 g', 1500, 0, 'each', 0],
];
/** What can be sold right now. Reception sees finished goods and prices only. */
const availableNow = () =>
  drawer(
    'What’s available',
    'Finished goods ready to sell, as of 4:20 pm.',
    `<div style="margin-bottom:12px">${search('Product name')}</div>` +
      table(
        [
          { h: 'Product', m: 't' },
          { h: 'Price', n: 1, m: 's' },
          { h: 'Left', n: 1, m: 'v' },
        ],
        PRODUCTS.map(([n1, p, , u, left]) =>
          left
            ? [sub(n1, u), naira(p), `<b>${left}</b>`]
            : [
                `<span class="muted">${n1}</span><span class="sub">${u}</span>`,
                `<span class="muted">${naira(p)}</span>`,
                chip('Out', 'bad'),
              ]
        )
      ),
    btn('Open catalogue', 'reception/catalogue') +
      btn('New order', 'reception/order-new', 'primary'),
    'reception/overview'
  );
def(
  'reception/catalogue',
  'Catalogue',
  { ...LIST, filtered: 'No match' },
  (s) =>
    head('Catalogue', {
      p: 'What you can sell today, and for how much. A manager sets the prices.',
      acts: btn('New order', 'reception/order-new', 'primary', 'plus'),
    }) +
    panel(
      '',
      bar(
        search('Product name or code') +
          pick('Show', ['All products', 'Available now', 'Out of stock']),
        s ? '' : '5 products, as of 4:20 pm'
      ) +
        (s === 'filtered'
          ? state(
              'No products match “Donut”',
              'Check the spelling, or ask a manager to add it.',
              btn('Clear search', 'reception/catalogue')
            )
          : table(
              [
                { h: 'Product', m: 't' },
                { h: 'Sold by', m: 'x' },
                { h: 'Left', n: 1, m: 's', p: 'Left:' },
                { h: 'Status', m: 'c' },
                { h: 'Price', n: 1, m: 'v' },
              ],
              PRODUCTS.map(([name, price, , unit, left]) =>
                left
                  ? [name, unit, left, chip('Available', 'ok'), naira(price)]
                  : [
                      `<span class="muted">${name}</span>`,
                      unit,
                      '0',
                      chip('Out of stock', 'bad'),
                      `<span class="muted">${naira(price)}</span>`,
                    ]
              ),
              {
                what: 'the catalogue',
                empty: ['No products yet', 'Products appear here once a manager adds them.'],
              }
            ))
    )
);
/** Cash leaving the drawer: spent on something, or handed to a named person. */
const cashOut = (s, back) => {
  const given = s === 'given' || s === 'cashbad';
  const bad = s === 'cashbad';
  return drawer(
    'Record cash taken out',
    'It leaves this drawer as soon as you save.',
    `<div class="fields">${seg(
      'What is it for?',
      [
        ['Spending', `${back}?cashout`],
        ['Give to someone', `${back}?given`],
      ],
      given ? 'Give to someone' : 'Spending'
    )}${field('Amount', bad ? '120000' : given ? '50000' : '', { num: 1, pre: '₦', ...(bad ? { err: 'The drawer has ₦96,700.00' } : {}) })}${
      given
        ? field('Given to', bad ? '' : 'Adeyinka, Manager', {
            opts: ['Adeyinka, Manager', 'Amaka, Owner', 'Someone else'],
            ph: 'Choose who took it',
            ...(bad
              ? { err: 'Choose who took the cash' }
              : { hint: 'They are asked to confirm they received it.' }),
          }) + field('Reason', bad ? '' : 'To bank', { opt: 1 })
        : field('Category', '', {
            opts: ['Fuel', 'Repairs', 'Transport', 'Utilities', 'Supplies', 'Wages', 'Other'],
          }) +
          field('What it was for', '', { ph: 'For example: diesel for the generator' }) +
          field('Paid to', '')
    }</div>${facts([
      ['In the drawer now', '₦96,700.00'],
      ['After this', bad || !given ? '–' : '₦46,700.00', 'sum'],
    ])}${given ? '' : '<p class="hint">Amounts over ₦5,000.00 wait for a manager’s approval.</p>'}`,
    btn('Cancel', back) + btn('Save', given && !bad ? back : `${back}?cashbad`, 'primary'),
    back
  );
};
const naira = (v) => `₦${v.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;

/** An unpaid order may go out only for a named customer with enough credit left. */
const later = (s) =>
  s === ''
    ? `<div>${btn('Send now, take payment later', 'reception/order?owing', 'wide')}<p class="hint">Uses ₦36,000.00 of the ₦40,000.00 credit they have left.</p></div>`
    : s === 'overlimit' || s === 'walkin'
      ? `<div>${off('Send now, take payment later').replace('class="btn"', 'class="btn wide"')}<p class="hint">${s === 'walkin' ? 'Walk-in customers pay before the order is sent.' : 'They have ₦30,000.00 of credit left and this order is ₦36,000.00.'}</p></div>`
      : '';

def(
  'reception/order',
  'Order and payment',
  {
    '': 'Awaiting payment',
    walkin: 'Walk-in, not paid',
    split: 'Split payment',
    invalid: 'With mistakes',
    overlimit: 'Over credit limit',
    paid: 'Paid, ready to send',
    cancel: 'Cancel order',
    sent: 'Sent',
    owing: 'In Dispatch, not paid',
    owed: 'In Dispatch, now paid',
    error: 'Failed to load',
  },
  (s) => {
    const owing = s === 'owing',
      walkin = s === 'walkin';
    if (s === 'error')
      return (
        head('Order', { back: ['Orders', 'reception/orders'] }) +
        panel('', table([], [], { what: 'this order' }))
      );
    const paid = s === 'paid' || s === 'sent' || s === 'owed';
    const rows = [['Family Loaf', '30', '₦1,200.00', '₦36,000.00']];
    const pay = {
      '': field('Cash', '36000', { num: 1, pre: '₦' }),
      walkin: field('Cash', '14400', { num: 1, pre: '₦' }),
      owing: field('Cash', '36000', { num: 1, pre: '₦' }),
      cancel: field('Cash', '36000', { num: 1, pre: '₦' }),
      split:
        field('Cash', '10000', { num: 1, pre: '₦' }) +
        field('Bank transfer', '26000', { num: 1, pre: '₦' }) +
        field('Transfer reference', 'GTB-88240'),
      invalid:
        field('Cash', '10000', { num: 1, pre: '₦' }) +
        field('Bank transfer', '20000', { num: 1, pre: '₦' }) +
        field('Transfer reference', '', { err: 'Enter the reference from the bank alert' }),
      overlimit:
        field('Cash', '0', { num: 1, pre: '₦' }) +
        field('On credit', '36000', {
          num: 1,
          pre: '₦',
          err: 'This would take Mama Ngozi Stores ₦6,000.00 over their limit. Take at least ₦6,000.00 now.',
        }),
    }[s];
    const left = { invalid: '₦6,000.00' }[s] ?? '₦0.00';
    return (
      head(paid || walkin ? 'Order ORD-000148' : 'Order ORD-000146', {
        back: ['Orders', 'reception/orders'],
        p:
          paid || walkin
            ? 'Walk-in customer, taken by Adeola at 4:12 pm'
            : 'Mama Ngozi Stores, taken by Adeola at 2:31 pm',
        acts:
          s === 'sent' || owing || s === 'owed'
            ? ''
            : btn('Cancel order', 'reception/order?cancel'),
      }) +
      (owing
        ? note(
            'This order was sent before it was paid',
            '₦36,000.00 counts against Mama Ngozi Stores’ credit limit until you record the payment. They have ₦4,000.00 left.',
            'wait'
          )
        : '') +
      `<div class="cols"><div>` +
      panel(
        'Items',
        table(
          [
            { h: 'Product', m: 't' },
            { h: 'Quantity', n: 1, m: 's', p: 'Quantity' },
            { h: 'Price', n: 1, m: 'x' },
            { h: 'Amount', n: 1, m: 'v' },
          ],
          paid || walkin ? [['Family Loaf', '12', '₦1,200.00', '₦14,400.00']] : rows,
          { foot: ['Total', '', '', paid || walkin ? '₦14,400.00' : '₦36,000.00'] }
        ),
        owing
          ? `<span class="acts">${chip('In Dispatch')}${chip('Not paid', 'wait')}</span>`
          : chip(
              s === 'sent' || s === 'owed'
                ? 'In Dispatch'
                : paid
                  ? 'Ready to send'
                  : 'Awaiting payment',
              s === 'sent' || s === 'owed' ? '' : 'wait'
            )
      ) +
      panel(
        'History',
        `<div class="pad">${log([
          ...(s === 'sent' || s === 'owed' ? [['4:15 pm', 'Sent to Dispatch by Adeola']] : []),
          ...(owing ? [['2:40 pm', 'Sent to Dispatch before payment by Adeola']] : []),
          ...(paid
            ? [
                ['4:13 pm', 'Cash payment of ₦14,400.00, Adeola'],
                ['4:12 pm', 'Order taken by Adeola'],
              ]
            : [[walkin ? '4:12 pm' : '2:31 pm', 'Order taken by Adeola']]),
        ])}</div>`
      ) +
      `</div><div class="stick">` +
      (paid
        ? panel(
            'Payment',
            `<div class="pad">${facts([
              ['Cash', '₦14,400.00'],
              ['Balance due', '₦0.00', 'sum'],
            ])}${s === 'sent' || s === 'owed' ? '<p class="hint">Sent to Dispatch. It can no longer be changed or cancelled here.</p>' : `<p class="hint" style="margin-bottom:12px">Once sent, the order can’t be changed or cancelled.</p>${btn('Send to Dispatch', 'reception/order?sent', 'primary wide')}`}</div>`
          )
        : panel(
            'Take payment',
            `<div class="pad fields">
          <div>${check('Cash', '', true)}${check('Bank transfer', '', s === 'split' || s === 'invalid')}${walkin ? '' : check('On credit', s === 'overlimit' ? 'Owes ₦30,000.00 of a ₦60,000.00 limit' : owing ? 'This order already counts against their limit' : '₦40,000.00 left of their limit', s === 'overlimit')}</div>
          ${pay}
          ${facts([
            ['Order total', walkin ? '₦14,400.00' : '₦36,000.00'],
            ['Still to record', left, 'sum'],
          ])}
          ${s === 'invalid' ? '<div class="msg" role="alert">The amounts are ₦6,000.00 short of the total, and the transfer needs a reference.</div>' : ''}
          ${btn('Save payment', owing ? 'reception/order?owed' : s === '' || s === 'split' ? 'reception/order?paid' : '', 'primary wide')}${later(s)}</div>`
          )) +
      `</div></div>` +
      (s === 'cancel'
        ? dialog(
            'Cancel ORD-000146?',
            'The order stays in the records as cancelled. Any payment on it is reversed.',
            field('Reason', '', { area: 1 }),
            btn('Keep order', 'reception/order') + btn('Cancel order', '', 'danger'),
            'reception/order'
          )
        : '') +
      (s === 'sent' ? toast('ORD-000148 sent to Dispatch') : '') +
      (s === 'owed' ? toast('Payment saved') : '')
    );
  }
);

const CUST = [
  ['Grand Cafe', '0803 555 0142', '₦100,000.00', '₦60,000.00', '₦40,000.00'],
  ['Mama Ngozi Stores', '0806 555 0117', '₦60,000.00', '₦20,000.00', '₦40,000.00'],
  ['Bluebird School', '0809 555 0163', '₦150,000.00', '₦0.00', '₦150,000.00'],
  ['Corner Kiosk', '0812 555 0190', '₦0.00', '₦0.00', 'No credit'],
];
def(
  'reception/customers',
  'Customers',
  { ...LIST, form: 'Add customer', invalid: 'With mistakes' },
  (s) => {
    const f = s === 'form' || s === 'invalid';
    return (
      head('Customers', {
        acts: btn('Add customer', 'reception/customers?form', 'primary', 'plus'),
      }) +
      panel(
        '',
        bar(search('Name or phone'), S && !f ? '' : '4 customers') +
          table(
            [
              { h: 'Customer', m: 't' },
              { h: 'Phone', m: 's' },
              { h: 'Credit limit', n: 1, m: 'x' },
              { h: 'Can still use', n: 1, m: 'x' },
              { h: 'Owes', n: 1, m: 'v' },
            ],
            CUST.map(([a, b, c, d, e]) => ({ go: 'reception/customer', cells: [a, b, c, e, d] })),
            {
              what: 'customers',
              empty: [
                'No customers yet',
                'Add the shops and cafes that order often or buy on credit.',
                btn('Add customer', 'reception/customers?form', 'primary'),
              ],
            }
          )
      ) +
      (f
        ? drawer(
            'Add customer',
            '',
            `<div class="fields">${field('Name', '', s === 'invalid' ? { err: 'Enter the customer’s name' } : {})}${field('Phone', s === 'invalid' ? '0803' : '', { opt: 1, ...(s === 'invalid' ? { err: 'This number is too short' } : {}) })}${field('Email', '', { opt: 1, type: 'email' })}</div><p class="hint" style="margin-top:16px">New customers start with the default credit limit. A manager can change it.</p>`,
            btn('Cancel', 'reception/customers') +
              btn('Add customer', s ? 'reception/customers?invalid' : '', 'primary'),
            'reception/customers'
          )
        : '')
    );
  }
);

const LEDGER = [
  ['30 Dec, 3:40 pm', 'Repayment, cash', '', '₦15,000.00', '₦60,000.00'],
  ['30 Dec, 2:55 pm', 'ORD-000147', '₦40,000.00', '', '₦75,000.00'],
  ['18 Dec, 10:12 am', 'ORD-000098', '₦35,000.00', '', '₦35,000.00'],
];
const ledgerTable = () =>
  table(
    [
      { h: 'Entry', m: 't' },
      { h: 'Date', m: 's' },
      { h: 'Charged', n: 1, m: 'x' },
      { h: 'Repaid', n: 1, m: 'x' },
      { h: 'Balance', n: 1, m: 'v' },
    ],
    LEDGER.map(([d, e, c, r, b]) => [e, d, c, r, b]),
    {
      what: 'the credit history',
      empty: ['No credit used', 'Credit sales and repayments appear here.'],
    }
  );
def(
  'reception/customer',
  'Customer profile',
  { ...LIST },
  (s) =>
    head('Grand Cafe', {
      back: ['Customers', 'reception/customers'],
      p: '0803 555 0142',
      acts:
        btn('Record repayment', 'reception/repayment') +
        btn('New order', 'reception/order-new?credit', 'primary'),
    }) +
    strip([
      ['Credit limit', '₦100,000.00'],
      ['Owes', '₦60,000.00', '−'],
      ['Sent, not yet paid', '₦0.00', '−'],
      ['Can still use', '₦40,000.00', '=', 'total'],
    ]) +
    panel('Credit history', ledgerTable()) +
    panel(
      'Orders',
      table(
        orderCols,
        orderRows(
          [
            ORDERS[1],
            [
              'ORD-000098',
              'Grand Cafe',
              '35 Sandwich Loaf',
              '18 Dec',
              '₦35,000.00',
              chip('Fulfilled', 'ok'),
              'On credit',
            ],
          ],
          'reception/order'
        ),
        { what: 'orders', empty: ['No orders yet', 'This customer has not ordered.'] }
      )
    )
);

def(
  'reception/credit',
  'Credit',
  LIST,
  (s) =>
    head('Credit', {
      p: 'Who owes the business, and for how long.',
      acts: btn('Record repayment', 'reception/repayment', 'primary'),
    }) +
    strip([
      ['Up to 7 days', '₦40,000.00'],
      ['8 to 14 days', '₦40,000.00', '+'],
      ['15 to 30 days', '₦0.00', '+'],
      ['Over 30 days', '₦0.00', '+'],
      ['Total owed', '₦80,000.00', '=', 'total'],
    ]) +
    panel(
      '',
      bar(search('Customer name'), s ? '' : '2 customers owe') +
        table(
          [
            { h: 'Customer', m: 't' },
            { h: 'Oldest unpaid', m: 's', p: 'Oldest:' },
            { h: 'Credit limit', n: 1, m: 'x' },
            { h: 'Owes', n: 1, m: 'v' },
          ],
          [
            {
              go: 'reception/customer',
              cells: ['Grand Cafe', 'ORD-000098, 12 days', '₦100,000.00', '₦60,000.00'],
            },
            {
              go: 'reception/customer',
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
    )
);

def(
  'reception/repayment',
  'Record repayment',
  { '': 'Filled in', invalid: 'With mistakes', saved: 'Saved' },
  (s) =>
    head('Record repayment', { back: ['Credit', 'reception/credit'] }) +
    `<div class="cols"><div>${panel(
      '',
      `<div class="pad fields">${field('Customer', 'Mama Ngozi Stores', { opts: ['Grand Cafe', 'Mama Ngozi Stores'] })}
    ${field('Amount received', s === 'invalid' ? '25000' : '12000', { num: 1, pre: '₦', ...(s === 'invalid' ? { err: 'This is more than the ₦20,000.00 they owe' } : { hint: 'Up to ₦20,000.00' }) })}
    ${seg(
      'How they paid',
      [
        ['Cash', 'reception/repayment'],
        ['Bank transfer', 'reception/repayment'],
      ],
      'Cash'
    )}</div>`
    )}</div>
  <div class="stick">${panel(
    'Balance',
    `<div class="pad">${facts([
      ['Owes now', '₦20,000.00'],
      ['This repayment', s === 'invalid' ? '₦25,000.00' : '₦12,000.00'],
      ['Will owe', s === 'invalid' ? '–' : '₦8,000.00', 'sum'],
    ])}<div style="margin-top:12px">${btn('Save repayment', 'reception/repayment?saved', 'primary wide')}</div></div>`
  )}</div></div>` +
    (s === 'saved' ? toast('Repayment of ₦12,000.00 saved') : '')
);

const outflows = () =>
  table(
    [
      { h: 'Reason', m: 't' },
      { h: 'Category', m: 's' },
      { h: 'Status', m: 'c' },
      { h: 'Amount', n: 1, m: 'v' },
    ],
    [['Generator diesel', 'Fuel, 1:30 pm', chip('Approved', 'ok'), '₦4,500.00']]
  );
def(
  'reception/shift',
  'Shift handover',
  {
    '': 'Count does not match',
    balanced: 'Count matches',
    invalid: 'No explanation',
    open: 'Open a shift',
    payout: 'Record cash paid out',
    waiting: 'Waiting for the next lead',
    incoming: 'Tunde checks and accepts',
    closed: 'Closed',
  },
  (s) => {
    if (s === 'open' || s === 'closed')
      return (
        head('Shift', {
          p:
            s === 'closed'
              ? 'Adeola’s shift closed at 5:04 pm and was accepted by Tunde.'
              : 'No shift is open.',
        }) +
        panel(
          'Open a shift',
          `<div class="pad fields" style="max-width:360px">${field('Cash in the drawer now', s === 'closed' ? '96200' : '', { num: 1, pre: '₦', hint: s === 'closed' ? 'Carried over from the last count. Check it before you open.' : 'Count the float before your first sale.' })}${btn('Open shift', 'reception/overview', 'primary')}</div>`
        )
      );
    const inc = s === 'incoming',
      wait = s === 'waiting';
    const ok = s === 'balanced';
    return (
      head('Shift', {
        p: inc ? 'Adeola is handing over to you, Tunde.' : 'Opened by Adeola at 7:02 am',
        acts: inc || wait ? '' : btn('Record cash taken out', 'reception/shift?payout'),
      }) +
      (wait
        ? note(
            'Waiting for the next lead to count and accept',
            'Your shift stays open until they do.',
            'wait'
          )
        : '') +
      strip([
        ['Opening float', '₦20,000.00'],
        ['Cash sales', '₦66,200.00', '+'],
        ['Cash repayments', '₦15,000.00', '+'],
        ['Cash paid out', '₦4,500.00', '−'],
        ['Should be in the drawer', '₦96,700.00', '=', 'total'],
      ]) +
      `<div class="cols"><div>` +
      panel(
        'Also recorded this shift',
        `<div class="pad">${facts([
          ['Bank transfers', '₦45,000.00'],
          ['Sold on credit', '₦40,000.00'],
          ['Orders still unpaid', '₦36,000.00'],
        ])}</div>`
      ) +
      panel('Cash paid out', outflows()) +
      `</div><div class="stick">` +
      panel(
        inc ? 'Your count' : wait ? 'Your count' : 'Count and hand over',
        `<div class="pad fields">` +
          (wait
            ? facts([
                ['Counted', '₦96,200.00'],
                ['Difference', '<span class="neg">₦500.00 short</span>'],
                ['Explanation', 'Gave wrong change on a walk-in sale'],
              ])
            : inc
              ? facts([
                  ['Adeola counted', '₦96,200.00'],
                  ['Difference', '<span class="neg">₦500.00 short</span>'],
                  ['Explanation', 'Gave wrong change on a walk-in sale'],
                ]) +
                field('Cash you counted', '96200', {
                  num: 1,
                  pre: '₦',
                  hint: 'Count the drawer yourself. Your count must match Adeola’s to accept.',
                }) +
                btn('Accept and close shift', 'reception/shift?closed', 'primary wide') +
                btn('Report a problem', '', 'wide')
              : field('Cash you counted', ok ? '96700' : '96200', { num: 1, pre: '₦' }) +
                facts([
                  ['Should be', '₦96,700.00'],
                  [
                    'Difference',
                    ok
                      ? '<span style="color:var(--ok)">None</span>'
                      : '<span class="neg">₦500.00 short</span>',
                    'sum',
                  ],
                ]) +
                (ok
                  ? ''
                  : field(
                      'What happened?',
                      s === 'invalid' ? '' : 'Gave wrong change on a walk-in sale',
                      {
                        area: 1,
                        ...(s === 'invalid'
                          ? { err: 'Explain the ₦500.00 difference before you hand over' }
                          : {}),
                      }
                    )) +
                btn('Hand over', 'reception/shift?waiting', 'primary wide')) +
          `</div>`
      ) +
      `</div></div>` +
      (s === 'payout'
        ? cashOut('given', 'reception/shift')
            .replaceAll('reception/shift?given', 'reception/shift?payout')
            .replaceAll('reception/shift?cashout', 'reception/shift?payout')
        : '')
    );
  }
);

def(
  'reception/logs',
  'Logs',
  LIST,
  (s) =>
    head('Logs', { p: 'What Reception recorded, newest first.' }) +
    panel(
      '',
      bar(search('Order, customer or person') + pick('Date', ['Today', 'Last 7 days'])) +
        table(
          [
            { h: 'What happened', m: 't' },
            { h: 'By', m: 's' },
            { h: 'Time', n: 1, m: 'v' },
          ],
          [
            ['Took payment of ₦14,400.00 for ORD-000148', 'Adeola', '4:13 pm'],
            ['Recorded ₦15,000.00 repayment from Grand Cafe', 'Adeola', '3:40 pm'],
            ['Sent ORD-000147 to Dispatch', 'Adeola', '2:58 pm'],
            ['Paid out ₦4,500.00 for generator diesel', 'Adeola', '1:30 pm'],
            ['Cancelled ORD-000142: customer changed their mind', 'Adeola', '8:20 am'],
            ['Opened the shift with ₦20,000.00', 'Adeola', '7:02 am'],
          ],
          {
            what: 'logs',
            empty: ['Nothing recorded yet', 'Orders, payments and shift changes appear here.'],
          }
        )
    )
);

/* Only Reception takes orders. Items with nothing left are greyed out. */
const orderNew = (s) => {
  const qty = (q) => (s === 'blank' ? 0 : q);
  const bad = s === 'invalid';
  SCREENS['reception/order-new'].live = () => {
    const sum = () => {
      let all = 0,
        count = 0;
      document.querySelectorAll('[data-price]').forEach((r) => {
        const v = Math.max(0, parseInt(r.querySelector('input').value, 10) || 0);
        all += v * r.dataset.price;
        count += v;
        const amt = r.querySelector('.amt');
        amt.textContent = v ? naira(v * r.dataset.price) : '–';
        amt.classList.toggle('none', !v);
      });
      document.querySelectorAll('.total').forEach((t) => (t.textContent = naira(all)));
      document.getElementById('count').textContent = `${count} item${count === 1 ? '' : 's'}`;
    };
    document.querySelectorAll('[data-price]').forEach((r) => {
      const i = r.querySelector('input');
      i.oninput = sum;
      r.querySelectorAll('button').forEach(
        (b, k) =>
          (b.onclick = () => {
            i.value = Math.max(0, (parseInt(i.value, 10) || 0) + (k ? 1 : -1));
            sum();
          })
      );
    });
    sum();
  };
  return (
    head('New order', { back: ['Orders', 'reception/orders'] }) +
    `<div class="cols"><div>` +
    panel(
      'Products',
      bar(search('Product name or code')) +
        `<div class="lines"><div class="line l-order headrow"><span>Product</span><span class="num">Price</span><span>Quantity</span><span class="num">Amount</span></div>` +
        PRODUCTS.map(([name, price, q, u, left], i) => {
          const err = bad && i === 1;
          const gone = !left;
          const d = gone ? ' disabled' : '';
          return `<div class="line l-order${gone ? ' gone' : ''}" data-price="${price}"><div class="cell"><b class="strong">${name}</b><span class="sub small"> ${gone ? 'Not available today' : `${u}, ${left} left`}</span></div><div class="cell num price">${naira(price)}</div><div class="f ${err ? 'err' : ''}"><div class="qty"><button type="button" aria-label="One less ${name}"${d}>${ic('minus')}</button><input inputmode="numeric" aria-label="Quantity of ${name}" value="${err ? '2.5' : gone ? '' : qty(q) || ''}" placeholder="${gone ? '–' : '0'}"${d}><button type="button" aria-label="One more ${name}"${d}>${ic('plus')}</button></div>${err ? '<div class="msg">Whole loaves only</div>' : ''}</div><div class="cell num amt"></div></div>`;
        }).join('') +
        `</div>`
    ) +
    `</div><div class="stick">` +
    panel(
      'Order',
      `<div class="pad fields">${s === 'credit' ? field('Customer', 'Grand Cafe', { opt: 1, hint: 'Owes ₦60,000.00 of a ₦100,000.00 limit. ₦40,000.00 left to use.' }) : field('Customer', '', { opt: 1, ph: 'Search by name or phone', hint: 'Leave blank for a walk-in. Only named customers can buy on credit.' })}
      ${facts([
        ['Items', '<span id="count"></span>'],
        ['Total', '<span class="total"></span>', 'sum'],
      ])}
      ${bad ? `<div class="msg" role="alert">Fix the quantity for Sandwich Loaf to continue.</div>` : ''}
      ${s === 'blank' ? `<div>${off('Continue to payment').replace('class="btn"', 'class="btn wide"')}<div class="hint">Add at least one product.</div></div>` : btn('Continue to payment', 'reception/order', 'primary wide')}</div>`
    ) +
    `</div></div><div class="sum-bar"><span>Total</span><b class="total"></b></div>`
  );
};
const ORDER_STATES = {
  '': 'Filled in',
  blank: 'Blank',
  invalid: 'With mistakes',
  credit: 'Named customer',
};
def('reception/order-new', 'New order', ORDER_STATES, orderNew);
