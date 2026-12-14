"use client";

import { useState } from "react";
import { Field, Input, Select } from "@/components/ui/Field";

// Same literal is read by createProject (src/lib/actions/projects.ts).
const OWNER_FROM_CUSTOMER = "__customer__";

/**
 * Internal customer record + client (Owner) of a new barrel. The owner is who the charges are
 * billed to; usually the same person as the customer, so picking a customer
 * preselects the owner with the same email (or creating one from the
 * customer's details when there is none).
 */
export function CustomerOwnerFields(props: {
  customers: { id: string; name: string; email: string }[];
  owners: { id: string; name: string; email: string | null }[];
  /** Only Dirección manages owners; for other roles the barrel is created without one. */
  withOwner: boolean;
  /** From a customer's page: the customer is fixed and not asked. */
  fixedCustomerId?: string;
}) {
  // Dirección picks one «Cliente» (existing or new); other roles, and a customer's
  // own page, keep the internal customer record pick.
  if (props.withOwner && !props.fixedCustomerId) return <ClientField owners={props.owners} />;
  return <CustomerAndOwnerFields {...props} />;
}

function CustomerAndOwnerFields({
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
          label="A quién se le cobra"
          htmlFor="ownerChoice"
          hint="Al crear la barrica se generan solos los cargos de la plantilla del primer año, con los precios especiales del cliente si los tiene o los generales si no."
        >
          <Select id="ownerChoice" name="ownerChoice" required value={ownerId} onChange={(e) => setOwnerId(e.target.value)} disabled={!customerId}>
            <option value="" disabled>
              Elegí primero el cliente
            </option>
            <option value={OWNER_FROM_CUSTOMER}>{customer ? `Nuevo: ${customer.name}` : "Nuevo, con los mismos datos"}</option>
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

// Same literal is read by createProject (src/lib/actions/projects.ts).
const NEW_CLIENT = "__new__";

/**
 * Dirección's «Cliente» of a new barrel: one person, picked from the clients
 * already loaded or created right here. The client is who the charges are
 * billed to and who gets the PIN link (createProject keeps the internal
 * customer record in step with it).
 */
function ClientField({ owners }: { owners: { id: string; name: string; email: string | null }[] }) {
  const [choice, setChoice] = useState("");
  return (
    <>
      <Field
        label="Cliente"
        htmlFor="clientChoice"
        hint="Al crear la barrica se generan solos los cargos de la plantilla del primer año, con los precios especiales del cliente si los tiene o los generales si no. Si la barrica tiene más clientes, agregalos después desde la barrica."
      >
        <Select id="clientChoice" name="clientChoice" required value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="" disabled>
            Elegí un cliente
          </option>
          <option value={NEW_CLIENT}>+ Nuevo cliente</option>
          {owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.email ? `${o.name} · ${o.email}` : o.name}
            </option>
          ))}
        </Select>
      </Field>
      {choice === NEW_CLIENT && (
        <div className="grid gap-3 border-l-2 border-brass pl-3">
          <Field label="Nombre del cliente" htmlFor="clientName">
            <Input id="clientName" name="clientName" required minLength={2} maxLength={80} autoComplete="off" />
          </Field>
          <Field label="Teléfono (WhatsApp)" htmlFor="clientPhone" hint="Con código de país, ej. 5492614000000">
            <Input id="clientPhone" name="clientPhone" inputMode="tel" autoComplete="off" />
          </Field>
          <Field label="Email (opcional)" htmlFor="clientEmail">
            <Input id="clientEmail" name="clientEmail" type="email" autoComplete="off" />
          </Field>
        </div>
      )}
    </>
  );
}
