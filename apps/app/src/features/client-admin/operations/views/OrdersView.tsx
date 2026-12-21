import { OrderPanels } from './OrderPanels';

export default function OrdersView() {
  return (
    <div className="grid gap-gutter-lg">
      <OrderPanels mode="orders" />
    </div>
  );
}
