import { requireStaff } from "@/features/admin/access";
import { Workspace } from "@/features/admin/components/layout";
import { OrdersTable } from "@/features/admin/components/order-list";
import { orderList } from "@/features/admin/orders";

export default async function OrdersPage() {
  const items = await orderList(await requireStaff());
  return <Workspace title="Orders"><OrdersTable items={items.map(({ id, product, size, state, isTest }) =>
    ({ id, product, size, state, isTest }))} /></Workspace>;
}
