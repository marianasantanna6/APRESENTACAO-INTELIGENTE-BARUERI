import { canAccessAdminModules, canCreatePresentations } from "./accessControl";
import type { AuthSessionUser } from "../types/auth";
import { ROUTE_PATHS } from "../router/paths";

export function getDefaultRouteForUser(_user: AuthSessionUser) {
  // Todos os perfis começam em "Meus Times": escolhem o time e a função que vão exercer nele
  // (criar, aprovar ou gerenciar). Antes, quem só aprovava ia direto para a fila.
  return ROUTE_PATHS.presentations;
}

export function getPresentationsRouteForUser(_user: AuthSessionUser | null) {
  return ROUTE_PATHS.presentations;
}

export function canAccessPathForUser(
  user: AuthSessionUser,
  requestedPath: string,
) {
  if (
    requestedPath.startsWith(ROUTE_PATHS.presentations)
    || requestedPath.startsWith(ROUTE_PATHS.myAccount)
    || requestedPath.startsWith(ROUTE_PATHS.settings)
    || requestedPath.startsWith(ROUTE_PATHS.generatedPresentation)
    || requestedPath.startsWith(ROUTE_PATHS.adminProjects)
  ) {
    return true;
  }

  if (requestedPath.startsWith(ROUTE_PATHS.createPresentation)) {
    return canCreatePresentations(user);
  }

  if (
    requestedPath.startsWith(ROUTE_PATHS.adminAdministration)
    || requestedPath === ROUTE_PATHS.adminRoot
  ) {
    return canAccessAdminModules(user);
  }

  return false;
}
