// @vitest-environment jsdom
/**
 * @file The shared component set: labels, errors, table states and keyboard-reachable rows.
 */
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import {
  BalanceLine,
  Button,
  CheckField,
  ChoiceField,
  ButtonLink,
  ComboField,
  DataTable,
  DayField,
  FilterTabs,
  FormLine,
  FormLines,
  LineCell,
  MoneyField,
  Notice,
  PageHeader,
  PageTabs,
  Pager,
  Panel,
  PanelSplit,
  ProductLine,
  ProductLines,
  QuantityField,
  Roster,
  SelectField,
  ShiftLine,
  TextField,
  type Column,
} from '@repo/ui/kit';

afterEach(cleanup);

describe('Button', () => {
  it('does not submit a form unless asked to', () => {
    render(<Button>Add line</Button>);
    expect(screen.getByRole('button', { name: 'Add line' }).getAttribute('type')).toBe('button');
  });
  it('cannot be pressed twice while saving', () => {
    const press = vi.fn();
    render(
      <Button busy onClick={press}>
        Save
      </Button>
    );
    const button = screen.getByRole('button', { name: 'Saving…' });
    fireEvent.click(button);
    expect(press).not.toHaveBeenCalled();
    expect(button.getAttribute('aria-busy')).toBe('true');
  });
});

describe('fields', () => {
  it('ties the error to its input and replaces the hint', () => {
    const { rerender } = render(
      <TextField label="Reference" hint="On the invoice" value="" onChange={() => {}} />
    );
    const input = screen.getByLabelText('Reference');
    const note = () => document.getElementById(input.getAttribute('aria-describedby')!)!;
    expect(note().textContent).toBe('On the invoice');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    rerender(
      <TextField
        label="Reference"
        hint="On the invoice"
        error="Enter the reference"
        value=""
        onChange={() => {}}
      />
    );
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(note().textContent).toBe('Enter the reference');
  });
  it('passes money through as the text that was typed', () => {
    const change = vi.fn();
    render(<MoneyField label="Amount" symbol="₦" value="" onChange={change} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '100000000000.10' } });
    expect(change).toHaveBeenCalledWith('100000000000.10');
  });
  it('offers a placeholder and disabled options in a select', () => {
    render(
      <SelectField
        label="Product"
        placeholder="Choose a product"
        value=""
        onChange={() => {}}
        options={[{ value: 'a', label: 'Chin Chin (out of stock)', disabled: true }]}
      />
    );
    expect(screen.getByRole('option', { name: 'Choose a product' })).toBeTruthy();
    expect(
      (screen.getByRole('option', { name: /out of stock/ }) as HTMLOptionElement).disabled
    ).toBe(true);
  });
  it('toggles a checkbox from its label', () => {
    const change = vi.fn();
    render(<CheckField label="Cash" checked={false} onChange={change} />);
    fireEvent.click(screen.getByText('Cash'));
    expect(change).toHaveBeenCalledWith(true);
  });
});

describe('QuantityField', () => {
  function Quantity({ start = '' }) {
    const [value, setValue] = useState(start);
    return <QuantityField label="Family Loaf" value={value} onChange={setValue} />;
  }
  const box = () => screen.getByLabelText('Quantity of Family Loaf') as HTMLInputElement;

  it('takes a typed quantity, so 200 loaves is not 200 presses', () => {
    render(<Quantity />);
    fireEvent.change(box(), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'One more Family Loaf' }));
    expect(box().value).toBe('201');
  });
  it('never steps below zero', () => {
    render(<Quantity start="1" />);
    const less = screen.getByRole('button', { name: 'One less Family Loaf' }) as HTMLButtonElement;
    fireEvent.click(less);
    expect(box().value).toBe('');
    expect(less.disabled).toBe(true);
  });
  it('disables all three controls for something that cannot be sold', () => {
    render(<QuantityField label="Chin Chin" value="" onChange={() => {}} disabled />);
    expect(screen.getAllByRole('button').every((b) => (b as HTMLButtonElement).disabled)).toBe(
      true
    );
  });
});

describe('DataTable', () => {
  interface Order {
    id: string;
    total: string;
  }
  const columns: Column<Order>[] = [
    { key: 'id', header: 'Order', phone: 'title', cell: (o) => o.id },
    { key: 'total', header: 'Total', phone: 'value', numeric: true, cell: (o) => o.total },
  ];
  const base = {
    label: 'Orders',
    columns,
    rowKey: (o: Order) => o.id,
    empty: { title: 'No orders yet', text: 'Take the first one.' },
  };

  it('says it is loading', () => {
    render(<DataTable {...base} rows={null} />);
    expect(screen.getByRole('status').textContent).toBe('Loading orders…');
    expect(screen.getByRole('table', { name: 'Orders' }).getAttribute('aria-busy')).toBe('true');
  });
  it('explains an empty list', () => {
    render(<DataTable {...base} rows={[]} />);
    expect(screen.getByText('No orders yet')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
  it('stops loading and offers a retry when the list fails', () => {
    const retry = vi.fn();
    render(<DataTable {...base} rows={null} error="No connection." onRetry={retry} />);
    expect(screen.queryByText(/loading/i)).toBeNull();
    expect(within(screen.getByRole('alert')).getByText('No connection.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
  });
  it('opens a row from its first cell', () => {
    const open = vi.fn();
    const rows = [{ id: 'ORD-1', total: '₦100.00' }];
    const { unmount } = render(<DataTable {...base} rows={rows} onOpen={open} />);
    fireEvent.click(screen.getByRole('button', { name: 'ORD-1' }));
    expect(open).toHaveBeenCalledWith(rows[0]);
    unmount();
    render(
      <MemoryRouter>
        <DataTable {...base} rows={rows} rowLink={(o) => `/orders/${o.id}`} />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: 'ORD-1' }).getAttribute('href')).toBe('/orders/ORD-1');
  });
});

describe('Pager', () => {
  it('stops at both ends', () => {
    const go = vi.fn();
    const { rerender } = render(<Pager page={1} pageSize={25} total={30} onPage={go} />);
    const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
    expect(screen.getByText('1 to 25 of 30')).toBeTruthy();
    expect(button('Previous').disabled).toBe(true);
    fireEvent.click(button('Next'));
    expect(go).toHaveBeenCalledWith(2);
    rerender(<Pager page={2} pageSize={25} total={30} onPage={go} />);
    expect(screen.getByText('26 to 30 of 30')).toBeTruthy();
    expect(button('Next').disabled).toBe(true);
  });
});

describe('page pieces', () => {
  it('names panels by their heading and gives the page one h1', () => {
    render(
      <MemoryRouter>
        <PageHeader title="Orders" back={{ to: '/home', label: 'Overview' }} />
        <Panel title="Today">Content</Panel>
      </MemoryRouter>
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Today' })).toBeTruthy();
  });
  it('marks the chosen tab', () => {
    const change = vi.fn();
    render(
      <FilterTabs
        label="Status"
        value="all"
        onChange={change}
        items={[
          { value: 'all', label: 'All' },
          { value: 'paid', label: 'Paid', count: 2 },
        ]}
      />
    );
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Paid/ }));
    expect(change).toHaveBeenCalledWith('paid');
  });
  it('reads the balance line as a sum', () => {
    render(
      <BalanceLine
        parts={[
          { label: 'Float', value: '₦20' },
          { label: 'Sales', value: '₦5', sign: '+' },
          { label: 'In the drawer', value: '₦25', sign: '=', kind: 'total' },
        ]}
      />
    );
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual([
      'Float',
      '+plus Sales',
      '=equals In the drawer',
    ]);
  });
  it('interrupts only for a problem', () => {
    render(
      <>
        <Notice title="You are offline" tone="waiting" />
        <Notice title="Not saved" tone="problem" />
      </>
    );
    expect(screen.getByRole('alert').textContent).toBe('Not saved');
    expect(screen.getByRole('status').textContent).toBe('You are offline');
  });
});

describe('ChoiceField', () => {
  it('is a named group of radios', () => {
    const onChange = vi.fn();
    render(
      <ChoiceField
        label="How they paid"
        value="CASH"
        onChange={onChange}
        options={[
          { value: 'CASH', label: 'Cash' },
          { value: 'TRANSFER', label: 'Bank transfer' },
        ]}
      />
    );
    const group = within(screen.getByRole('group', { name: 'How they paid' }));
    expect(group.getByRole<HTMLInputElement>('radio', { name: 'Cash' }).checked).toBe(true);
    fireEvent.click(group.getByRole('radio', { name: 'Bank transfer' }));
    expect(onChange).toHaveBeenCalledWith('TRANSFER');
  });
});

describe('ComboField', () => {
  const options = [
    { value: 'a', label: 'Ade Stores', detail: '0800' },
    { value: 'b', label: 'Bola Foods' },
  ];
  const show = (onSelect = vi.fn()) => {
    render(
      <ComboField
        label="Customer"
        value=""
        onChange={() => {}}
        options={options}
        onSelect={onSelect}
      />
    );
    return { onSelect, input: screen.getByRole('combobox', { name: 'Customer' }) };
  };

  it('names the highlighted option for screen readers and wraps round', () => {
    const { input, onSelect } = show();
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    const last = screen.getByRole('option', { name: 'Bola Foods' });
    expect(input.getAttribute('aria-activedescendant')).toBe(last.id);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(options[0]);
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('leaves Enter to the form until an option is highlighted', () => {
    const { input, onSelect } = show();
    fireEvent.focus(input);
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('ProductLine and totals', () => {
  it('steps from a typed decimal to a whole number', () => {
    const onChange = vi.fn();
    render(<QuantityField label="Flour" value="2.5" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'One more Flour' }));
    fireEvent.click(screen.getByRole('button', { name: 'One less Flour' }));
    expect(onChange.mock.calls).toEqual([['3'], ['1']]);
  });

  it('lists products without reading the column headings twice', () => {
    render(
      <ProductLines headings={['Product', 'Price', 'Quantity', 'Amount']}>
        <ProductLine name="Family Loaf" price="₦1,200.00" amount="₦2,400.00">
          <span>2</span>
        </ProductLine>
      </ProductLines>
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Quantity').closest('[aria-hidden]')).toBeTruthy();
  });

  it('rules off a table total only once the rows are in', () => {
    const table = (rows: { id: string }[] | null) => (
      <DataTable
        label="Items"
        rows={rows}
        rowKey={(row) => row.id}
        empty={{ title: 'None' }}
        total={{ label: 'Total', value: '₦5.00' }}
        columns={[
          { key: 'id', header: 'Item', cell: (row) => row.id },
          { key: 'n', header: 'Amount', numeric: true, cell: () => '₦5.00' },
        ]}
      />
    );
    const { rerender } = render(table(null));
    expect(screen.queryByText('Total')).toBeNull();
    rerender(table([{ id: 'loaf' }]));
    expect(screen.getByRole('row', { name: /Total/ }).textContent).toBe('Total₦5.00');
  });

  it('hides the pager while everything fits on one page', () => {
    const { container } = render(<Pager page={1} pageSize={25} total={25} onPage={() => {}} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('FormLines', () => {
  it('removes the line whose button was pressed and names it', () => {
    const remove = vi.fn();
    render(
      <FormLines layout="make" headings={[{ label: 'Product' }, { label: 'Made', numeric: true }]}>
        <FormLine>
          <strong>Family Loaf</strong>
          <LineCell heading="Made" figure>
            148
          </LineCell>
        </FormLine>
        <FormLine onRemove={remove} removeLabel="Remove Meat Pie">
          <strong>Meat Pie</strong>
        </FormLine>
      </FormLines>
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    // The heading row is a visual aid; each field carries its own label.
    expect(screen.getAllByText('Made')[0]!.closest('[aria-hidden]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe('Remove Meat Pie');
    expect(remove).toHaveBeenCalledOnce();
  });
});

it('ShiftLine says who is on shift beside its action', () => {
  render(<ShiftLine action={<Button>Hand over</Button>}>On shift since 6:00 am</ShiftLine>);
  expect(screen.getByText('On shift since 6:00 am')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Hand over' })).toBeTruthy();
});

it('PanelSplit reads the lines first, then what to do about them', () => {
  render(
    <PanelSplit side={<Button>Accept</Button>}>
      <FormLines layout="check">
        <FormLine>
          <strong>Family Loaf</strong>
          <LineCell heading="Quantity" figure numeric strong>
            40
          </LineCell>
        </FormLine>
      </FormLines>
    </PanelSplit>
  );
  const position = screen
    .getByText('40')
    .compareDocumentPosition(screen.getByRole('button', { name: 'Accept' }));
  expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('a link that looks like a button can say more to a screen reader', () => {
  render(
    <MemoryRouter>
      <ButtonLink to="/order" aria-label="Order Flour">
        Order
      </ButtonLink>
    </MemoryRouter>
  );
  expect(screen.getByRole('link', { name: 'Order Flour' }).textContent).toBe('Order');
});

it('DataTable links the rows that have somewhere to go and leaves the rest plain', () => {
  render(
    <MemoryRouter>
      <DataTable
        label="Logs"
        rows={[{ id: 'delivery' }, { id: 'order' }]}
        rowKey={(row) => row.id}
        rowLink={(row) => (row.id === 'delivery' ? '/deliveries' : null)}
        empty={{ title: 'None' }}
        columns={[{ key: 'id', header: 'What', cell: (row) => row.id }]}
      />
    </MemoryRouter>
  );
  expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['delivery']);
  expect(screen.getByText('order')).toBeTruthy();
});

it('PageTabs marks the page that is open', () => {
  render(
    <MemoryRouter>
      <PageTabs
        label="Purchasing"
        current="/deliveries"
        items={[
          { to: '/orders', label: 'Purchase orders' },
          { to: '/deliveries', label: 'Deliveries' },
        ]}
      />
    </MemoryRouter>
  );
  expect(screen.getByRole('link', { name: 'Deliveries' }).getAttribute('aria-current')).toBe(
    'page'
  );
  expect(
    screen.getByRole('link', { name: 'Purchase orders' }).getAttribute('aria-current')
  ).toBeNull();
});

describe('DayField', () => {
  const show = (value: string, max?: string) => {
    const onChange = vi.fn();
    render(<DayField value={value} today="2026-12-22" max={max} onChange={onChange} />);
    return onChange;
  };
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  it('steps a day at a time, across months, and back to today', () => {
    const onChange = show('2026-12-01');
    press('Previous day');
    press('Next day');
    press('Today');
    expect(onChange.mock.calls).toEqual([['2026-11-30'], ['2026-12-02'], ['2026-12-22']]);
  });
  it('stops at the last day and offers no way to a later one', () => {
    const onChange = show('2026-12-22', '2026-12-22');
    expect((screen.getByRole('button', { name: 'Next day' }) as HTMLButtonElement).disabled).toBe(
      true
    );
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Day', { selector: 'input' }), {
      target: { value: '2026-12-23' },
    });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Roster', () => {
  const roster = (onOpen?: (row: string, column: string) => void) =>
    render(
      <Roster
        label="Schedule"
        rowHeading="Department"
        columns={[
          { key: 'MORNING', label: 'Morning' },
          { key: 'EVENING', label: 'Evening' },
        ]}
        rows={[{ id: 'rec', label: 'Reception', people: { MORNING: 'Adeola' } }]}
        onOpen={onOpen}
      />
    );
  it('names each shift, and says which one was pressed', () => {
    const onOpen = vi.fn();
    roster(onOpen);
    fireEvent.click(screen.getByRole('button', { name: 'Change Reception, morning: Adeola' }));
    fireEvent.click(screen.getByRole('button', { name: 'Assign Reception, evening' }));
    expect(onOpen.mock.calls).toEqual([
      ['rec', 'MORNING'],
      ['rec', 'EVENING'],
    ]);
  });
  it('only shows who works when it cannot be changed', () => {
    roster();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Nobody yet')).toBeTruthy();
  });
});

it('FormLines for an order keep a label on every field', () => {
  render(
    <FormLines layout="order" headings={[{ label: 'Material' }, { label: 'Unit cost' }]}>
      <FormLine>
        <strong>Flour</strong>
        <LineCell heading="Unit cost">
          <MoneyField
            label="Unit cost of Flour"
            hideLabel
            symbol="₦"
            value="900"
            onChange={() => {}}
          />
        </LineCell>
      </FormLine>
    </FormLines>
  );
  expect((screen.getByLabelText('Unit cost of Flour') as HTMLInputElement).value).toBe('900');
});
