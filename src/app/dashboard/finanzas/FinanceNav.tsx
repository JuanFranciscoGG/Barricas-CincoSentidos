"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS: { href: string; label: string; perm: string }[] = [
  { href: "/dashboard/finanzas", label: "Resumen", perm: "view" },
  { href: "/dashboard/finanzas/cuentas", label: "Cuentas", perm: "view" },
  { href: "/dashboard/finanzas/movimientos", label: "Cargos", perm: "view" },
  { href: "/dashboard/finanzas/pagos", label: "Cobros", perm: "view" },
  { href: "/dashboard/finanzas/solicitudes", label: "Solicitudes", perm: "view" },
  { href: "/dashboard/finanzas/proyeccion", label: "Proyección", perm: "view" },
  { href: "/dashboard/finanzas/catalogo", label: "Precios", perm: "view" },
  { href: "/dashboard/finanzas/plantillas", label: "Plantillas", perm: "view" },
  { href: "/dashboard/finanzas/auditoria", label: "Auditoría", perm: "audit" },
];

export function FinanceNav({ perms }: { perms: string[] }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-wrap gap-x-1 gap-y-1 border-b border-line">
      {LINKS.filter((l) => perms.includes(l.perm)).map((l) => {
        const active = l.href === "/dashboard/finanzas" ? pathname === l.href : pathname.startsWith(l.href);
        return (
          <Link key={l.href} href={l.href} className={`px-3 py-2 text-[0.68rem] uppercase tracking-[0.14em] font-[family-name:var(--font-archivo)] border-b-2 -mb-px transition-colors ${active ? "border-brass text-ink" : "border-transparent text-ink-faint hover:text-ink"}`}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
