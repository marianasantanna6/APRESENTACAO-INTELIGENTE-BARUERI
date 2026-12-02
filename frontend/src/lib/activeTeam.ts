/**
 * Time ativo: o nível de acesso é definido por TIME. A pessoa escolhe o time em
 * "Meus Times" e o sistema mostra as telas do papel dela naquele time:
 *  - aprovador → fila de aprovação do time;
 *  - gerente   → projetos do time, Projetos Institucionais e Administração;
 *  - membro    → os próprios projetos e a criação de apresentações.
 */
import { useEffect, useState } from "react";
import type { AuthSessionUser } from "../types/auth";

const STORAGE_KEY = "barueri:time-ativo";
const EVENT = "barueri:time-ativo-mudou";

export type TeamRole = "approver" | "manager" | "member";
export type UserTeam = NonNullable<AuthSessionUser["teams"]>[number];

export function getActiveTeamId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setActiveTeamId(teamId: string | null) {
  try {
    if (teamId) localStorage.setItem(STORAGE_KEY, teamId);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sem armazenamento: o time ativo vale só até recarregar a página.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Papel da pessoa no time (head-manager e gestor do setor do time contam como gerente). */
export function roleInTeam(user: AuthSessionUser | null, team: UserTeam | null | undefined): TeamRole | null {
  if (!user || !team) return null;
  if (team.approver && !team.areaManager) return "approver";
  if (
    team.areaManager ||
    user.head_manager ||
    (user.sectorManagerTeamIds ?? []).includes(team.id)
  ) {
    return "manager";
  }
  return "member";
}

/**
 * "Todos os projetos do setor": só para quem gerencia o setor do time ativo (ou head-manager).
 * Gestor apenas do time usa "Projetos do time", que já mostra tudo o que ele gerencia.
 */
export function canSeeSectorProjects(user: AuthSessionUser | null, team: UserTeam | null | undefined): boolean {
  if (!user) return false;
  if (user.head_manager) return true;
  return !!team && (user.sectorManagerTeamIds ?? []).includes(team.id) && roleInTeam(user, team) === "manager";
}

/** Time ativo (válido para o usuário logado) e o papel nele; atualiza ao trocar de time. */
export function useActiveTeam(user: AuthSessionUser | null) {
  const [teamId, setTeamId] = useState<string | null>(getActiveTeamId);

  useEffect(() => {
    const sync = () => setTeamId(getActiveTeamId());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const team = user?.teams?.find((t) => t.id === teamId) ?? null;
  return { team, role: roleInTeam(user, team) };
}
