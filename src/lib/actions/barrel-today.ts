"use server";

import { getBarrelAccess } from "@/lib/owner-session";
import { getMomentsFeed } from "@/lib/moments";
import { getLatestNote } from "@/lib/barrel-notes";
import { buildBarrelToday, type BarrelTodayData } from "@/lib/barrel-today";
import { resolveBarrelByToken } from "@/lib/productions";

/**
 * Fresh data for the "Mi barrica hoy" image, read at the moment the visitor
 * asks for it. The barrel is resolved from the URL token (the same barrel the
 * page shows) and the caller must hold a valid PIN session for THAT barrel, so
 * it can never return another barrel's data to an unauthenticated caller.
 */
export async function getBarrelToday(token: string): Promise<{ ok: true; data: BarrelTodayData } | { ok: false; error: string }> {
  try {
    // The token names the barrel; the image always describes its CURRENT wine.
    const barrel = await resolveBarrelByToken(token);
    const project = barrel?.project;
    if (!project || !barrel) return { ok: false, error: "No encontramos esta barrica." };
    if (!(await getBarrelAccess(barrel.id))) return { ok: false, error: "Tu sesión venció. Ingresá el PIN de nuevo." };

    const [moments, latestNote] = await Promise.all([getMomentsFeed(project.id), getLatestNote(barrel.id)]);
    // Same inputs as the "Lo último" section: newest moment vs. newest note.
    const m = moments[0] ?? null;
    return {
      ok: true,
      data: buildBarrelToday({
        barrel,
        project,
        latestMoment: m ? { date: m.date, title: m.title, note: m.note ?? null } : null,
        latestNote,
      }),
    };
  } catch (e) {
    console.error("barrel today failed", e instanceof Error ? e.message : "unknown error");
    return { ok: false, error: "No pudimos preparar la imagen. Probá de nuevo." };
  }
}
