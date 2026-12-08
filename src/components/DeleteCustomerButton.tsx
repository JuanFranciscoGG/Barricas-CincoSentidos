"use client";

import { deleteCustomer } from "@/lib/actions/customers";
import { Button } from "@/components/ui/Button";

/** Shown only to Dirección, and only for a customer without wines (see lib/customer-delete.ts). */
export function DeleteCustomerButton({ id, name }: { id: string; name: string }) {
  return (
    <form
      action={deleteCustomer}
      onSubmit={(e) => {
        if (!confirm(`¿Eliminar definitivamente a "${name}"? Esta acción no se puede deshacer.`)) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="danger" size="sm">
        Eliminar cliente
      </Button>
    </form>
  );
}
