import { createElement, type ReactNode } from "react";
import { RiceOption } from "./method";
export { RiceReturnNotice } from "./return-notice";

export function RiceMethod({ region, orderId }: { region: string; orderId?: string }): ReactNode {
  return region === "cn" ? createElement(RiceOption, { orderId }) : null;
}
