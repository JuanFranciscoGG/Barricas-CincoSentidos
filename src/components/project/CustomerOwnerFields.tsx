"use client";

import { useState } from "react";
import { Field, Select } from "@/components/ui/Field";

// Same literal is read by createProject (src/lib/actions/projects.ts).
const OWNER_FROM_CUSTOMER = "__customer__";

/**
 * «Cliente» and «Dueño» of a new barrel. The owner is who the charges are
 * billed to; usually the same person as the customer, so picking a customer
 * preselects the owner with the same email (or creating one from the
 * customer's details when there is none).
 */
export function CustomerOwnerFields({
  customers,
  owners,
  withOwner,
  fixedCustomerId,
}: {
  customers: { id: string; name: string; email: string }[];
  owners: { id: string; name: string; email: string | null }[];
  /** Only Dirección manages owners; for other roles the barrel is created without one. */
  withOwner: boolean;
  /** From a customer's page: the customer is fixed and not asked. */
  fixedCustomerId?: string;
}) {
  const ownerFor = (id: string) => {
    const c = customers.find((x) => x.id === id);
    if (!c) return "";
    return owners.find((o) => o.email && o.email.toLowerCase() === c.email.toLowerCase())?.id ?? OWNER_FROM_CUSTOMER;
  };
  const [customerId, setCustomerId] = useState(fixedCustomerId ?? "");
  const [ownerId, setOwnerId] = useState(() => (fixedCustomerId ? ownerFor(fixedCustomerId) : ""));

  function chooseCustomer(id: string) {
    setCustomerId(id);
    setOwnerId(ownerFor(id));
  }

  const customer = customers.find((c) => c.id === customerId);
  return (
    <>
      {fixedCustomerId ? (
        <input type="hidden" name="customerId" value={fixedCustomerId} />
      ) : (
      <Field label="Cliente" htmlFor="customerId">
        <Select id="customerId" name="customerId" required value={customerId} onChange={(e) => chooseCustomer(e.target.value)}>
          <option value="" disabled>
            Elegí un cliente
          </option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      )}
      {withOwner && (
        <Field
          label="Dueño (a quién se le cobra)"
          htmlFor="ownerChoice"
          hint="Al crear la barrica se generan solos los cargos de la plantilla del primer año, con los precios especiales del dueño si los tiene o los generales si no."
        >
          <Select id="ownerChoice" name="ownerChoice" required value={ownerId} onChange={(e) => setOwnerId(e.target.value)} disabled={!customerId}>
            <option value="" disabled>
              Elegí primero el cliente
            </option>
            <option value={OWNER_FROM_CUSTOMER}>{customer ? `Nuevo dueño: ${customer.name} (datos del cliente)` : "Nuevo dueño con los datos del cliente"}</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.email ? `${o.name} · ${o.email}` : o.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </>
  );
}
