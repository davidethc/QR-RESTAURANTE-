"use client";

import { useMemo } from "react";
import { SPLIT_MODE } from "@/config/constants";
import { roundCents, splitItemAmount } from "@/lib/promotions";
import type { Bill } from "@/types/billing";

export interface ChargeAmounts {
  remainingByItem: Record<string, number>;
  paymentItems: { order_item_id: string; quantity: number }[] | undefined;
  suggestedAmount: number;
}

/**
 * Pure part of the charge sheet math (tested without React). Separate
 * accounts value each line by its NET subtotal (after promotions): a unit is
 * worth subtotal / quantity and the last unit absorbs the rounding to the
 * cent. Manual discounts are shared: one on a line lowers that line, one on
 * the whole bill lowers everybody in proportion. Whoever takes everything that
 * is left pays the balance, so no cent is ever lost between people. It does
 * not decide money: record_payment validates the payment.
 */
export function computeChargeAmounts(bill: Bill | null, selectedUnits: Record<string, number>): ChargeAmounts {
  const remainingByItem: Record<string, number> = {};
  if (!bill) return { remainingByItem, paymentItems: undefined, suggestedAmount: 0 };

  for (const order of bill.orders) {
    if (!order.billable) continue;
    for (const item of order.items) {
      remainingByItem[item.id] = item.cancelled ? 0 : item.quantity - (bill.items_paid_qty[item.id] ?? 0);
    }
  }

  if (bill.split_mode !== SPLIT_MODE.ITEMS) {
    const suggestedAmount = bill.split_mode === SPLIT_MODE.EQUAL ? (bill.next_equal_share ?? bill.balance) : bill.balance;
    return { remainingByItem, paymentItems: undefined, suggestedAmount };
  }

  const lineDiscount = new Map<string, number>();
  let lineDiscounts = 0;
  for (const d of bill.discounts ?? []) {
    if (!d.order_item_id) continue;
    lineDiscount.set(d.order_item_id, (lineDiscount.get(d.order_item_id) ?? 0) + d.amount);
    lineDiscounts += d.amount;
  }
  const beforeBillDiscount = (bill.subtotal ?? 0) - lineDiscounts;
  const billFactor = (bill.discounts ?? []).length > 0 && beforeBillDiscount > 0 ? bill.total / beforeBillDiscount : 1;

  const list: { order_item_id: string; quantity: number }[] = [];
  let sum = 0;
  let takesAll = true;
  for (const order of bill.orders) {
    for (const item of order.items) {
      const remaining = remainingByItem[item.id] ?? 0;
      if (remaining <= 0) continue;
      const units = Math.min(Math.max(0, Math.trunc(selectedUnits[item.id] ?? 0)), remaining);
      if (units < remaining) takesAll = false;
      if (units === 0) continue;
      list.push({ order_item_id: item.id, quantity: units });
      const net = { quantity: item.quantity, subtotal: item.subtotal - (lineDiscount.get(item.id) ?? 0) };
      sum += splitItemAmount(net, item.quantity - remaining, units);
    }
  }
  if (list.length === 0) return { remainingByItem, paymentItems: undefined, suggestedAmount: 0 };
  const suggestedAmount = takesAll ? bill.balance : Math.min(roundCents(sum * billFactor), bill.balance);
  return { remainingByItem, paymentItems: list, suggestedAmount };
}

/** Charge sheet amounts derived from the bill returned by the RPC and the chosen units. */
export function useChargeAmounts(bill: Bill | null, selectedUnits: Record<string, number>): ChargeAmounts {
  return useMemo(() => computeChargeAmounts(bill, selectedUnits), [bill, selectedUnits]);
}
