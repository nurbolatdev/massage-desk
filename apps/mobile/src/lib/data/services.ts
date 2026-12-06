import type { components } from "@massage-desk/api-types";

import type { createApi } from "@/lib/api/client";
import { unwrap } from "@/lib/api/client";
import { NBSP } from "@/lib/format";

import type { ServiceResponse } from "./booking";
import { serviceMeta } from "./newBooking";

export type Service = ServiceResponse;
export type CreateServiceBody = components["schemas"]["CreateServiceRequest"];
export type UpdateServiceBody = components["schemas"]["UpdateServiceRequest"];

type Api = ReturnType<typeof createApi>;

/**
 * "8 000", "1 500,5": up to 2 decimals, thousands grouped by a non-breaking space, no ICU needed.
 * Returns "—" for a non-finite number. Half-cent rounding differs from Intl (1.005 -> "1", 2.675 -> "2,67"),
 * which does not matter for API prices (at most 2 decimals).
 */
export function formatAmount(price: number): string {
  if (!Number.isFinite(price)) return "—";
  const [whole = "0", fraction = ""] = price.toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, NBSP);
  const tail = fraction.replace(/0+$/, "");
  return tail ? `${grouped},${tail}` : grouped;
}

/** "8 000 ₸". */
export function formatPrice(price: number): string {
  return `${formatAmount(price)}${NBSP}₸`;
}

/** "60 мин · 8 000 ₸". */
export function serviceLine(service: Pick<Service, "durationMin" | "price">): string {
  return `${serviceMeta(service.durationMin)} · ${formatPrice(service.price)}`;
}

/** Creates a service (POST /services). */
export function createService(api: Api, body: CreateServiceBody): Promise<Service> {
  return unwrap(api.POST("/services", { body }));
}

/** Updates, hides or restores a service (PATCH /services/{id}). */
export function updateService(api: Api, id: string, body: UpdateServiceBody): Promise<Service> {
  return unwrap(api.PATCH("/services/{id}", { params: { path: { id } }, body }));
}

/** Puts a saved service into a cached list: a new one goes last, an existing one is replaced in place. */
export function upsertService(list: Service[] | undefined, saved: Service): Service[] | undefined {
  if (!list) return list;
  if (!list.some((s) => s.id === saved.id)) return [...list, saved];
  return list.map((s) => (s.id === saved.id ? saved : s));
}
