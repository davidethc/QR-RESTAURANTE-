import { requireRouteAccess } from "@/lib/auth/require-route-access";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getMyRestaurant } from "@/lib/queries/staff";
import { listCustomers } from "@/lib/queries/customers";
import { CustomersWorkspace } from "./_components/customers-workspace";

// Ver la nota en (dashboard)/layout.tsx.
export const instant = false;

export const metadata: Metadata = { title: "Clientes" };

export default async function CustomersPage() {
  await connection();
  const session = await getMyRestaurant();
  requireRouteAccess(session, "/customers");

  const customers = await listCustomers(session.restaurant.id);

  return (
    <CustomersWorkspace
      restaurantId={session.restaurant.id}
      timeZone={session.restaurant.timezone}
      customers={customers}
    />
  );
}
