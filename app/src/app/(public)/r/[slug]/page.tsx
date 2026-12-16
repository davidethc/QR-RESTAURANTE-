import type { Metadata } from "next";
import { getCustomerOrdersEnabled, getPublicMenu } from "@/lib/queries/menu";
import { getPublicProductDetails } from "@/lib/queries/public-product-details";
import { MenuHeader } from "./[mesa]/_components/menu-header";
import { MenuBrowser } from "./[mesa]/_components/menu-browser";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return { title: slug };
}

/**
 * Carta para compartir: /r/<slug>. Es el link que el restaurante pone
 * en Instagram, Google Maps o manda por WhatsApp a quien está fuera del
 * local. Misma carta que en la mesa, pero SIEMPRE en modo carta: el
 * pedido se arma aquí y se envía por WhatsApp, nunca a una mesa.
 *
 * No lee la cookie de sesión a propósito: aunque quien lo abra tenga
 * una sesión de mesa viva, este link nunca puede mandar pedidos a
 * cocina. Para pedir a la mesa está el QR impreso (/scan/<token>).
 */
export default async function CartaPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [menu, customerOrders] = await Promise.all([getPublicMenu(slug), getCustomerOrdersEnabled(slug)]);
  const productDetails = await getPublicProductDetails(menu.restaurant.id, slug);

  return (
    <main className="min-h-dvh bg-background">
      <MenuHeader restaurant={menu.restaurant} tableNumber={null} />
      <MenuBrowser
        categories={menu.categories}
        productDetails={productDetails}
        slug={slug}
        tableNumber={null}
        restaurantName={menu.restaurant.name}
        whatsappPhone={menu.restaurant.phone}
        whatsappOnly={!customerOrders}
      />
    </main>
  );
}
