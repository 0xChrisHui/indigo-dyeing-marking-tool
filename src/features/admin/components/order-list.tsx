"use client";

import Link from "next/link";
import { useState } from "react";

type Order = { id: string; product: string; size: string; state: string; isTest: boolean };

export function OrdersTable({ items }: { items: Order[] }) {
  const [testOrders, setTestOrders] = useState(false);
  const visible = testOrders ? items.filter((order) => order.isTest) : items;
  return <div className="space-y-4">
    <label className="flex w-fit items-center gap-2">
      <input type="checkbox" checked={testOrders} onChange={(event) => setTestOrders(event.target.checked)} /> Test orders
    </label>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead><tr><th scope="col">Order</th><th scope="col">Product</th><th scope="col">State</th></tr></thead>
        <tbody>{visible.map((item) => <tr key={item.id} className="border-t">
          <td className="py-3 pr-4"><Link href={"/admin/orders/" + item.id} className="break-all underline">{item.id}</Link></td>
          <td className="py-3 pr-4">{item.product} · {item.size}</td>
          <td className="py-3">{item.state}{item.isTest && <span className="block text-xs">Test order: will not ship</span>}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {visible.length === 0 && <p>No orders in this view.</p>}
  </div>;
}
