/* Production and Dispatch. Production shows no sales or cash; Dispatch shows no money at all. */
const BATCHES = [
  [
    'BAT-000061',
    '148 Family Loaf',
    '−2',
    '3 loaves',
    chip('Waiting for Dispatch', 'wait'),
    'Today, 1:10 pm',
  ],
  ['BAT-000060', '120 Sandwich Loaf', '0', 'None', chip('Accepted', 'ok'), 'Today, 10:40 am'],
  [
    'BAT-000059',
    '80 Butter Rolls',
    '−4',
    '1 pack',
    chip('Accepted, 2 short', 'bad'),
    'Today, 8:25 am',
  ],
  ['BAT-000058', '60 Meat Pie', '0', 'None', chip('Reversed'), 'Yesterday, 4:02 pm'],
];
const batchCols = [
  { h: 'Batch', m: 't' },
  { h: 'Made', m: 's' },
  { h: 'Against expected', n: 1, m: 'x' },
  { h: 'Waste', m: 'x' },
  { h: 'Dispatch', m: 'c' },
  { h: 'Recorded', n: 1, m: 'v' },
];
const batchRows = (to) => BATCHES.map((b) => ({ go: to, cells: b }));
const batchDetail = (back, foot = '') =>
  drawer(
    'BAT-000061',
    'Recorded by Adedayo, today at 1:10 pm',
    `
  ${facts([
    ['Dispatch', chip('Waiting for Dispatch', 'wait')],
    ['Transfer', 'TRF-000061'],
  ])}
  <h3>Made</h3>${facts([
    ['Family Loaf', '148'],
    ['Expected', '150'],
    ['Difference', '<span class="neg">2 fewer</span>'],
  ])}
  <h3>Materials used</h3>${facts([
    ['Flour', '64 kg'],
    ['Sugar', '4 kg'],
    ['Yeast', '0.8 kg'],
    ['Bread nylon', '148'],
  ])}
  <h3>Waste</h3>${facts([['Family Loaf', '3, burnt']])}`,
    foot,
    back
  );

const need = (item, q, have) =>
  `<div class="line l-count"><div>${item}<span class="muted small" style="display:block">${have} in stock</span></div><div class="num strong" style="font-size:18px">${q}</div></div>`;
const stockTable = (to) =>
  table(
    [
      { h: 'Product', m: 't' },
      { h: 'Last change', m: 's' },
      { h: '', m: 'c' },
      { h: 'On hand', n: 1, m: 'v' },
    ],
    [
      ['Family Loaf', 'Fulfilled ORD-000143, 9:58 am', '', '64'],
      ['Sandwich Loaf', 'Accepted TRF-000060, 11:02 am', '', '205'],
      ['Butter Rolls', 'Fulfilled ORD-000141, 9:15 am', '', '28'],
      ['Meat Pie', 'Fulfilled ORD-000145, 12:20 pm', '', '46'],
      ['Chin Chin 500 g', 'Counted, 29 Dec', chip('Out', 'bad'), '0'],
    ].map((c) => (to ? { go: to, cells: c } : c)),
    { what: 'stock', empty: ['No stock yet', 'Accept a batch from Production to bring stock in.'] }
  );

def(
  'dispatch/fulfil',
  'Orders to fulfil',
  {
    '': 'Two orders',
    confirm: 'Confirm',
    done: 'Fulfilled',
    taken: 'Already fulfilled',
    empty: 'Empty',
    error: 'Failed to load',
  },
  (s) => {
    if (s === 'empty' || s === 'error')
      return (
        head('Orders to fulfil') +
        panel(
          '',
          s === 'empty'
            ? state('No orders waiting', 'Orders appear here when Reception sends them.')
            : table([], [], { what: 'orders' })
        )
      );
    const a = panel(
      'ORD-000147',
      `<div class="lines">${need('Sandwich Loaf', 40, 205)}${need('Butter Rolls', 20, 28)}</div>` +
        `<div class="pad">${btn('Mark as fulfilled', 'dispatch/fulfil?confirm', 'primary')}</div>`,
      '<span class="muted small">Grand Cafe, sent 2:58 pm</span>'
    );
    return (
      head('Orders to fulfil', { p: 'Oldest first.' }) +
      (s === 'taken'
        ? note(
            'ORD-000147 was already fulfilled',
            'It was completed on another device. Stock went down once.',
            'wait'
          )
        : '') +
      `<div class="cols even"><div>${panel('ORD-000144', `<div class="lines">${need('Butter Rolls', 50, '<span class="neg">Only 28</span>')}</div>` + `<div class="pad">${off('Mark as fulfilled')}<p class="hint">22 packs short. Accept or wait for the next batch first.</p></div>`, '<span class="muted small">Bluebird School, sent 11:26 am</span>')}</div>${s === 'done' || s === 'taken' ? '' : `<div>${a}</div>`}</div>` +
      (s === 'confirm'
        ? dialog(
            'Fulfil ORD-000147?',
            '40 Sandwich Loaf and 20 Butter Rolls will leave Dispatch stock.',
            '',
            btn('Not yet', 'dispatch/fulfil') +
              btn('Mark as fulfilled', 'dispatch/fulfil?done', 'primary'),
            'dispatch/fulfil'
          )
        : '') +
      (s === 'done' ? toast('ORD-000147 fulfilled') : '')
    );
  }
);

const moves = (rows) =>
  table(
    [
      { h: 'Movement', m: 't' },
      { h: 'When', m: 's' },
      { h: 'Change', n: 1, m: 'v' },
      { h: 'Balance', n: 1, m: 'c' },
    ],
    rows
  );
def(
  'dispatch/stock',
  'Stock',
  { ...LIST, detail: 'Movements open' },
  (s) =>
    head('Stock', {
      p: 'Finished goods in Dispatch.',
      acts: btn('Count stock', 'dispatch/count'),
    }) +
    panel('', bar(search('Product name')) + stockTable('dispatch/stock?detail')) +
    (s === 'detail'
      ? drawer(
          'Butter Rolls',
          '28 packs on hand in Dispatch',
          moves([
            ['Fulfilled ORD-000141', 'Today, 9:15 am', '−50', '28 left'],
            ['Accepted TRF-000059', 'Today, 8:50 am', '+78', '78 left'],
            ['Fulfilled ORD-000137', 'Yesterday, 5:10 pm', '−36', '0 left'],
          ]),
          '',
          'dispatch/stock'
        )
      : '')
);

def(
  'dispatch/count',
  'Stock count',
  {
    '': 'Counting',
    invalid: 'Nothing entered',
    saved: 'Saved',
    loading: 'Loading',
    error: 'Failed to load',
  },
  (s) => {
    if (s === 'loading' || s === 'error')
      return (
        head('Stock count') +
        panel(
          '',
          table(
            [
              { h: 'Product', m: 't' },
              { h: 'Counted', n: 1, m: 'v' },
            ],
            [],
            { what: 'products' }
          )
        )
      );
    const v = s === 'invalid' || s === 'saved' ? ['', '', '', '', ''] : ['64', '204', '28', '', ''];
    return (
      head('Stock count', {
        p: 'Count the shelf. The expected figure is hidden so your count is independent.',
      }) +
      `<div class="cols"><div>${panel('', `<div class="lines">${['Family Loaf', 'Sandwich Loaf', 'Butter Rolls', 'Meat Pie', 'Chin Chin 500 g'].map((p, i) => `<div class="line l-count"><div class="strong">${p}</div>${field(`${p} counted`, v[i], { hide: 1, num: 1, ph: 'Not counted' })}</div>`).join('')}</div>`)}</div>
    <div class="stick">${panel('Save the count', `<div class="pad fields">${facts([['Counted', v[0] ? '3 of 5' : '0 of 5']])}${field('Notes', '', { opt: 1, area: 1 })}${s === 'invalid' ? '<div class="msg" role="alert">Count at least one product first.</div>' : '<p class="hint">Saving does not change stock. A manager reviews any difference.</p>'}${btn('Save count', s === 'invalid' ? '' : 'dispatch/count?saved', 'primary wide')}</div>`)}</div></div>` +
      (s === 'saved' ? toast('Count of 3 products saved') : '')
    );
  }
);

/* Round 2 */
const shiftLine = (area, text) =>
  `<div class="onshift">${ic('clock')}<div class="grow">${text}</div>${btn('Hand over', `${area}/shift`)}</div>`;
const batchesNow = (to, sent) =>
  BATCHES.map((b, i) => ({
    go: to,
    cells: i || sent ? b : [...b.slice(0, 4), chip('Not sent yet', 'wait'), b[5]],
  }));
def(
  'production/overview',
  'Overview',
  {
    '': 'On shift',
    noshift: 'Not on shift',
    empty: 'New day',
    loading: 'Loading',
    error: 'Failed to load',
  },
  (s) =>
    head('Good afternoon, Adedayo', {
      p: TODAY,
      acts: btn('Record batch', 'production/batch', 'primary', 'plus'),
    }) +
    (s === 'noshift'
      ? note(
          'You have not started your shift',
          'You are assigned to this morning, 7:00 am to 5:00 pm.',
          'wait',
          btn('Start shift', 'production/shift?open')
        )
      : shiftLine('production', '<b>On shift since 6:00 am</b>')) +
    (s && s !== 'noshift'
      ? ''
      : panel(
          'Ready to send',
          `<ul class="todo"><li><div class="grow"><b>148 Family Loaf</b><span class="muted">BAT-000061, recorded at 1:10 pm</span></div>${btn('Send to Dispatch', 'production/batches?send', 'primary')}</li></ul>`
        )) +
    `<div class="cols even" style="margin-top:16px">` +
    panel(
      'Made today',
      table(
        [
          { h: 'Product', m: 't' },
          { h: 'Expected', n: 1, m: 's', p: 'Expected' },
          { h: 'Made', n: 1, m: 'v' },
          { h: 'Difference', n: 1, m: 'c' },
        ],
        [
          ['Family Loaf', '150', '148', '<span class="neg">−2</span>'],
          ['Sandwich Loaf', '120', '120', '0'],
          ['Butter Rolls', '84', '80', '<span class="neg">−4</span>'],
        ],
        {
          what: 'today’s batches',
          empty: ['No batches yet today', 'Record the first one when it comes out of the oven.'],
        }
      )
    ) +
    panel(
      'Materials left',
      table(
        [
          { h: 'Material', m: 't' },
          { h: '', m: 'c' },
          { h: 'On hand', n: 1, m: 'v' },
        ],
        [
          ['Flour', '', '344 kg'],
          ['Sugar', '', '54 kg'],
          ['Butter', chip('Low', 'wait'), '6 kg'],
          ['Yeast', '', '3.3 kg'],
          ['Bread nylon', '', '600'],
        ],
        {
          what: 'materials',
          empty: ['No materials set up', 'Ask your manager to add them to the catalogue.'],
        }
      )
    ) +
    `</div>`
);
def(
  'production/batch',
  'Record batch',
  {
    '': 'Filled in',
    blank: 'Blank',
    differs: 'Less left than expected',
    invalid: 'Not enough material',
    loading: 'Saving',
  },
  (s) => {
    const blank = s === 'blank',
      bad = s === 'invalid',
      short = s === 'differs';
    const rm = (x) =>
      `<button class="btn plain icon rm" type="button" aria-label="Remove ${x}">${ic('x')}</button>`;
    const mats = blank
      ? [['', '', '', '']]
      : [
          ['Flour', bad ? '640' : '64', 'kg', 408],
          ['Sugar', '4', 'kg', 58],
          ['Yeast', '0.8', 'kg', 4.1],
          ['Bread nylon', '148', '', 748],
        ];
    return (
      head('Record batch', {
        p: 'Enter what you used and count what is left. Saving takes the materials out of stock.',
      }) +
      `<div class="cols"><div>` +
      panel(
        'Materials',
        `<div class="lines"><div class="line l-mat headrow"><span>Material</span><span>Used</span><span>Should be left</span><span>Counted left</span><span></span></div>${mats
          .map(([m, q, u, h], i) => {
            const left = m ? +(h - q).toFixed(1) : '';
            const over = bad && !i;
            const off4 = short && !i;
            return `<div class="line l-mat">${field('Material', m, { hide: 1, opts: ['Flour', 'Sugar', 'Butter', 'Yeast', 'Bread nylon'], ph: 'Choose a material' })}<div data-l="Used">${field(`${m || 'Material'} used`, q, { hide: 1, num: 1, unit: u, ph: '0', ...(over ? { err: 'Only 408 kg in store' } : {}) })}</div><div class="cell muted" data-l="Should be left">${m ? (over ? '–' : `${left}${u ? ` ${u}` : ''}`) : ''}</div><div data-l="Counted left">${field(`${m || 'Material'} counted left`, over || !m ? '' : off4 ? '340' : String(left), { hide: 1, num: 1, unit: u, ph: 'Count' })}${off4 ? '<p class="hint neg">4 kg short</p>' : ''}</div>${rm(m || 'line')}</div>`;
          })
          .join(
            ''
          )}</div><div class="pad" style="padding-top:8px">${btn('Add material', '', 'plain', 'plus')}</div>`
      ) +
      panel(
        'Goods made',
        `<div class="lines"><div class="line l-out headrow"><span>Product</span><span>Made</span><span>Expected</span><span></span></div><div class="line l-out">${field('Product', blank ? '' : 'Family Loaf', { hide: 1, opts: ['Family Loaf', 'Sandwich Loaf', 'Butter Rolls', 'Meat Pie'], ph: 'Choose a product' })}<div data-l="Made">${field('Made', blank ? '' : '148', { hide: 1, num: 1, ph: '0' })}</div><div data-l="Expected">${field('Expected', blank ? '' : '150', { hide: 1, num: 1, ph: '0' })}</div>${rm('product')}</div></div><div class="pad" style="padding-top:8px">${btn('Add product', '', 'plain', 'plus')}</div>`
      ) +
      panel(
        'Waste',
        blank
          ? `<div class="pad">${btn('Add waste', '', 'plain', 'plus')}</div>`
          : `<div class="lines"><div class="line l-out headrow"><span>What was wasted</span><span>Quantity</span><span>Reason</span><span></span></div><div class="line l-out">${field('Wasted item', 'Family Loaf', { hide: 1, opts: ['Family Loaf', 'Flour'] })}<div data-l="Quantity">${field('Wasted quantity', '3', { hide: 1, num: 1 })}</div><div data-l="Reason">${field('Reason', 'Burnt', { hide: 1 })}</div>${rm('waste')}</div></div>`
      ) +
      `</div><div class="stick">` +
      panel(
        'Batch',
        `<div class="pad fields">${
          blank
            ? ''
            : facts([
                ['Made', '148'],
                ['Against expected', '<span class="neg">2 fewer</span>'],
                ['Wasted', '3'],
                ...(short ? [['Materials', '<span class="neg">4 kg Flour short</span>']] : []),
              ])
        }${short ? field('What happened to the flour?', '', { ph: 'For example: bag split', hint: 'Your manager sees this with the difference.' }) : ''}${field('Notes', '', { opt: 1, area: 1 })}
      ${bad ? '<div class="msg" role="alert">Nothing was saved. The store has 408 kg of flour and this batch asks for 640 kg.</div>' : ''}
      ${s === 'loading' ? off('Saving…').replace('"btn"', '"btn wide"') : btn('Record batch', blank || bad ? '' : 'production/batches?saved', 'primary wide')}<p class="hint">The goods stay in Production until you send them to Dispatch.</p></div>`
      ) +
      `</div></div>`
    );
  }
);
def(
  'production/batches',
  'Batch records',
  {
    '': 'One to send',
    saved: 'Just recorded',
    detail: 'Batch open',
    send: 'Send to Dispatch',
    sent: 'Sent',
    empty: 'Empty',
    loading: 'Loading',
    error: 'Failed to load',
  },
  (s) => {
    const sent = s === 'sent';
    const list = !LIST[s] || !s;
    return (
      head('Batch records', { acts: btn('Record batch', 'production/batch', 'primary', 'plus') }) +
      (list && !sent
        ? panel(
            'Ready to send',
            `<ul class="todo"><li><div class="grow"><b>148 Family Loaf</b><span class="muted">BAT-000061, recorded at 1:10 pm</span></div>${btn('Send to Dispatch', 'production/batches?send', 'primary')}</li></ul>`
          )
        : '') +
      panel(
        list ? 'All batches' : '',
        bar(
          search('Batch number or product') +
            pick('Status', [
              'Any status',
              'Not sent yet',
              'Waiting for Dispatch',
              'Accepted',
              'Reversed',
            ])
        ) +
          table(batchCols, batchesNow('production/batches?detail', sent), {
            what: 'batches',
            empty: [
              'No batches yet',
              'Record a batch and it will be listed here.',
              btn('Record batch', 'production/batch', 'primary'),
            ],
          })
      ) +
      (s === 'detail'
        ? batchDetail(
            'production/batches',
            btn('Send to Dispatch', 'production/batches?send', 'primary')
          )
            .replace('Waiting for Dispatch', 'Not sent yet')
            .replace('TRF-000061', 'Made when you send it')
        : '') +
      (s === 'send'
        ? dialog(
            'Send BAT-000061 to Dispatch?',
            'Kamal will count it without seeing your figure.',
            facts([['Family Loaf', '148']]),
            btn('Not yet', 'production/batches') +
              btn('Send to Dispatch', 'production/batches?sent', 'primary'),
            'production/batches'
          )
        : '') +
      (s === 'saved' ? toast('BAT-000061 recorded') : '') +
      (sent ? toast('BAT-000061 sent to Dispatch') : '')
    );
  }
);
def(
  'dispatch/overview',
  'Overview',
  {
    '': 'On shift',
    noshift: 'Not on shift',
    empty: 'Nothing waiting',
    loading: 'Loading',
    error: 'Failed to load',
  },
  (s) =>
    head('Good afternoon, Kamal', { p: TODAY }) +
    (s === 'noshift'
      ? note(
          'You have not started your shift',
          'You are assigned to this morning, 7:00 am to 5:00 pm.',
          'wait',
          btn('Start shift', 'dispatch/shift?open')
        )
      : shiftLine('dispatch', '<b>On shift since 7:30 am</b>')) +
    panel(
      'Waiting for you',
      s === 'empty'
        ? state(
            'Nothing is waiting',
            'Batches from Production and orders from Reception appear here.'
          )
        : s === 'error' || s === 'loading'
          ? table([{ h: 'Work', m: 't' }], [], { what: 'your work' })
          : `<ul class="todo">
    <li><div class="grow"><b>1 batch to count</b><span class="muted">TRF-000061, sent at 1:25 pm</span></div>${btn('Count', 'dispatch/incoming')}</li>
    <li><div class="grow"><b>2 orders to fulfil</b><span class="muted">Oldest has waited since 11:26 am</span></div>${btn('Open', 'dispatch/fulfil')}</li></ul>`
    ) +
    panel('Stock in Dispatch', stockTable(), `<a href="#dispatch/stock">Movements</a>`) +
    (s && s !== 'noshift'
      ? ''
      : panel(
          'Latest records',
          table(
            [
              { h: 'What happened', m: 't' },
              { h: 'Time', n: 1, m: 'v' },
            ],
            LOGS.filter((l) => l[1] === 'Dispatch').map(([t, , , w]) => [w, t])
          ),
          '<a href="#dispatch/logs">All logs</a>'
        ))
);
def(
  'dispatch/incoming',
  'Incoming stock',
  {
    '': 'To count',
    invalid: 'Blank count',
    mismatch: 'Count differs',
    accepted: 'Accepted',
    empty: 'Empty',
    loading: 'Loading',
    error: 'Failed to load',
  },
  (s) => {
    const mis = s === 'mismatch';
    const none = s === 'empty' || s === 'accepted';
    const past = panel(
      'Accepted today',
      table(
        [
          { h: 'Transfer', m: 't' },
          { h: 'Counted', m: 's' },
          { h: 'Accepted', m: 'x' },
          { h: 'Result', n: 1, m: 'v' },
        ],
        [
          ...(s === 'accepted'
            ? [
                [
                  'TRF-000061',
                  '146 Family Loaf',
                  'Kamal, 4:40 pm',
                  chip('Accepted, 2 short', 'bad'),
                ],
              ]
            : []),
          ['TRF-000060', '120 Sandwich Loaf', 'Kamal, 11:02 am', chip('Accepted', 'ok')],
          ['TRF-000059', '78 Butter Rolls', 'Kamal, 8:50 am', chip('Accepted, 2 short', 'bad')],
        ]
      )
    );
    return (
      head('Incoming stock', { p: 'Count what arrived before you accept it.' }) +
      (none
        ? panel(
            'To count',
            state('Nothing to count', 'Batches appear here as soon as Production sends them.')
          )
        : s === 'error' || s === 'loading'
          ? panel(
              '',
              table(
                [
                  { h: 'Transfer', m: 't' },
                  { h: 'Counted', m: 'v' },
                ],
                [],
                { what: 'incoming stock' }
              )
            )
          : panel(
              'TRF-000061',
              `<div class="incoming"><div class="lines"><div class="line l-count headrow"><span>Product</span><span>Your count</span></div><div class="line l-count"><div class="strong">Family Loaf</div>${field('Family Loaf counted', mis ? '146' : '', { hide: 1, num: 1, ro: mis, ph: 'Count', ...(s === 'invalid' ? { err: 'Enter 0 if none came' } : {}) })}</div></div>
      <div class="pad fields">${
        mis
          ? note(
              'Your count is different from what Production sent',
              'Your count of 146 is locked. Say why it might differ and the manager will look into it.',
              'wait'
            ) + field('Reason', '', { ph: 'For example: two were crushed' })
          : facts([
              ['Batch', 'BAT-000061'],
              ['Sent by', 'Adedayo, Production'],
              ['Sent at', '1:25 pm today'],
            ])
      }${btn(mis ? 'Accept with a difference' : 'Accept', mis ? 'dispatch/incoming?accepted' : 'dispatch/incoming?mismatch', 'primary wide')}</div></div>`
            )) +
      (LIST[s] && s && s !== 'empty' ? '' : past) +
      (s === 'accepted' ? toast('146 Family Loaf added to stock') : '')
    );
  }
);
