export const products = [
  { id: 'BR-001', name: 'Family loaf', size: '500 g', price: 1200 },
  { id: 'BR-002', name: 'Sandwich loaf', size: '800 g', price: 1800 },
  { id: 'BR-003', name: 'Whole wheat loaf', size: '500 g', price: 1500 },
  { id: 'BN-001', name: 'Burger buns', size: '6 pack', price: 1600 },
  { id: 'RL-001', name: 'Dinner rolls', size: '4 pack', price: 900 },
  { id: 'BR-004', name: 'Banana bread', size: '400 g', price: 2400 },
];

export const customers = [
  {
    id: 'grand', name: 'Grand Café', phone: '0800 555 0142', limit: 80000,
    ledger: [
      { date: '22 Dec 2026', label: 'Order REC-1048', amount: 12000 },
      { date: '16 Dec 2026', label: 'Order REC-0984', amount: 30000 },
      { date: '10 Dec 2026', label: 'Transfer repayment', reference: 'TRF-821004', amount: -10000 },
      { date: '10 Dec 2026', label: 'Order REC-0921', amount: 18000 },
    ],
  },
  {
    id: 'maple', name: 'Maple Kitchen', phone: '0800 555 0156', limit: 50000,
    ledger: [{ date: '18 Dec 2026', label: 'Order REC-1002', amount: 18400 }],
  },
  {
    id: 'park', name: 'Parkside Hotel', phone: '0800 555 0162', limit: 60000,
    ledger: [{ date: '22 Dec 2026', label: 'Order REC-1047', amount: 6000 }],
  },
];

function order(id, time, customer, status, item, quantity, ...payments) {
  return {
    id, time, customer, status,
    lines: [{ ...products[item], quantity }],
    payments: payments.map(([method, amount, reference]) => ({ method, amount, reference })),
  };
}

export const orders = [
  order(1048, '11:42 am', 'grand', 'At Reception', 0, 10, ['Customer credit', 12000]),
  order(1047, '11:36 am', 'park', 'At Reception', 2, 12, ['Cash', 12000], ['Customer credit', 6000]),
  order(1046, '11:29 am', '', 'Awaiting payment', 1, 5, ['Cash', 4000]),
  order(1045, '11:22 am', '', 'In dispatch', 0, 6, ['Bank transfer', 7200, 'TRF-861043']),
  order(1044, '11:08 am', 'maple', 'Fulfilled', 3, 8, ['Bank transfer', 12800, 'TRF-860115']),
  order(1043, '10:54 am', '', 'Fulfilled', 4, 4, ['Cash', 3600]),
  order(1042, '10:35 am', '', 'Fulfilled', 5, 2, ['Cash', 4800]),
  order(1041, '10:18 am', '', 'Fulfilled', 1, 2, ['Cash', 3600]),
];
