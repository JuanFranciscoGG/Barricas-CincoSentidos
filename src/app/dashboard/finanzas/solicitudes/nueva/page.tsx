import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { getSetting } from "@/lib/finance/queries";
import { RequestForm } from "@/components/finance/RequestForm";
import { SectionTitle } from "@/components/finance/ui";

export default async function NewRequestPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireFinance("request");
  const sp = await searchParams;
  const [owners, instructions] = await Promise.all([prisma.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }), getSetting("payment_instructions")]);
  return (
    <div className="flex flex-col gap-4">
      <SectionTitle>Nueva solicitud de pago</SectionTitle>
      <RequestForm owners={owners} initialOwnerId={sp.owner} defaultInstructions={instructions ?? ""} />
    </div>
  );
}
