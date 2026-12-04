/**
 * Rascunho do formulário "Criar apresentação".
 *
 * Fica no navegador (localStorage), um por usuário. Quem começa a preencher e sai da tela
 * encontra tudo como deixou ao voltar. O rascunho é apagado quando a apresentação é gerada.
 */

import type { EventType } from "../types/institutionalPresentation";
import type { InstitutionalProject } from "../types/project";

export type CreateDraftProject = Pick<
  InstitutionalProject,
  | "name"
  | "shortDescription"
  | "fullDescription"
  | "implementationDate"
  | "categories"
  | "governmentArea"
  | "mainDepartment"
  | "relatedDepartments"
  | "technologies"
  | "keywords"
  | "indicators"
  | "ods"
  | "officialLinks"
  | "awards"
>;

export type CreateDraft = {
  version: 1;
  search: string;
  eventName: string;
  eventType: EventType | "";
  audience: string;
  teamId: string;
  project: CreateDraftProject;
};

const keyFor = (userId: string) => `barueri:create-draft:${userId}`;

export function loadCreateDraft(userId: string): CreateDraft | null {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CreateDraft;
    return parsed?.version === 1 && parsed.project ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCreateDraft(userId: string, draft: CreateDraft): void {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(draft));
  } catch {
    // Sem armazenamento (aba anônima, cota cheia): o formulário segue funcionando sem rascunho.
  }
}

export function clearCreateDraft(userId: string): void {
  try {
    localStorage.removeItem(keyFor(userId));
  } catch {
    // idem
  }
}

// ─── Rascunhos prontos (public/rascunhos) ────────────────────────────────────
// public/rascunhos/usuarios.json associa um usuário a um rascunho pronto, ex.: { "2": "forum-…" }.
// Quem tem um rascunho associado e ainda não tem rascunho neste navegador já encontra o formulário
// preenchido ao abrir "Criar", em qualquer navegador e sem link especial.

const dismissedKeyFor = (userId: string) => `barueri:create-draft-dismissed:${userId}`;

export async function fetchPresetDraft(slug: string): Promise<CreateDraft | null> {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  try {
    const res = await fetch(`/rascunhos/${slug}.json`, { cache: "no-store" });
    if (!res.ok) return null;
    const draft = (await res.json()) as CreateDraft;
    return draft?.version === 1 && draft.project ? draft : null;
  } catch {
    return null;
  }
}

export async function fetchAssignedPresetDraft(userId: string): Promise<CreateDraft | null> {
  if (isPresetDismissed(userId)) return null;
  try {
    const res = await fetch("/rascunhos/usuarios.json", { cache: "no-store" });
    if (!res.ok) return null;
    const map = (await res.json()) as Record<string, unknown>;
    const slug = map?.[userId];
    return typeof slug === "string" ? fetchPresetDraft(slug) : null;
  } catch {
    return null;
  }
}

/** "Limpar formulário": não recarrega o rascunho pronto até a próxima apresentação gerada. */
export function dismissPresetDraft(userId: string): void {
  try {
    localStorage.setItem(dismissedKeyFor(userId), "1");
  } catch {
    // idem
  }
}

export function resetPresetDraft(userId: string): void {
  try {
    localStorage.removeItem(dismissedKeyFor(userId));
  } catch {
    // idem
  }
}

function isPresetDismissed(userId: string): boolean {
  try {
    return localStorage.getItem(dismissedKeyFor(userId)) === "1";
  } catch {
    return false;
  }
}

/** True quando o rascunho não tem nada digitado (não vale a pena guardar). */
export function isEmptyCreateDraft(draft: CreateDraft): boolean {
  const p = draft.project;
  return (
    !draft.search.trim() && !draft.eventName.trim() && !draft.eventType && !draft.audience.trim() &&
    !p.name.trim() && !p.shortDescription.trim() && !p.fullDescription.trim() &&
    p.categories.length + p.technologies.length + p.keywords.length + p.indicators.length +
      p.ods.length + p.officialLinks.length + p.awards.length === 0
  );
}
