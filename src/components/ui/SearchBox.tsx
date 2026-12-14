import Link from "next/link";
import { Input } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";

/**
 * Plain GET search (?q=) for admin lists: the page filters on the server, so it
 * works without client JS and the filtered view can be shared or reloaded.
 */
export function SearchBox({ action, q, placeholder }: { action: string; q: string; placeholder: string }) {
  return (
    <form action={action} method="get" role="search" className="flex flex-wrap items-center gap-2 max-w-xl">
      <Input name="q" type="search" defaultValue={q} placeholder={placeholder} aria-label={placeholder} className="flex-1 min-w-[12rem]" />
      <Button type="submit" size="sm">Buscar</Button>
      {q && (
        <Link href={action} className="text-sm text-ink-faint hover:text-brass-strong underline underline-offset-2">
          Ver todos
        </Link>
      )}
    </form>
  );
}

/** Case- and accent-insensitive "contains" for the search filters. */
export function matchesQuery(q: string, ...values: (string | null | undefined)[]) {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const needle = norm(q.trim());
  if (!needle) return true;
  return values.some((v) => v && norm(v).includes(needle));
}
