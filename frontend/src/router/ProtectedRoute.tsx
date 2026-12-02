import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context";
import {
  canAccessAdminModules,
  canCreatePresentations,
} from "../lib/accessControl";
import { ROUTE_PATHS } from "./paths";
import { canSeeSectorProjects, useActiveTeam } from "../lib/activeTeam";

function isApproverInAnyTeam(user: ReturnType<typeof useAuth>["user"]) {
  if (!user) return false;
  if (user.teams && user.teams.length > 0) return user.teams.some((t) => t.approver);
  return !!user.approver;
}

export function ProtectedRoute() {
  const location = useLocation();
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return (
      <Navigate
        to={ROUTE_PATHS.login}
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <Outlet />;
}

export function AdminRoute() {
  const { user } = useAuth();
  const { role } = useActiveTeam(user);

  if (!user) {
    return <Navigate to={ROUTE_PATHS.login} replace />;
  }

  // Administração: como gerente do time escolhido em "Meus Times", ou head-manager (sempre).
  if (!canAccessAdminModules(user) || (role !== "manager" && !user.head_manager)) {
    return <Navigate to={ROUTE_PATHS.presentations} replace />;
  }

  return <Outlet />;
}

/** "Todos os projetos do setor": gestor do setor do time ativo ou head-manager. */
export function SectorProjectsRoute() {
  const { user } = useAuth();
  const { team } = useActiveTeam(user);

  if (!user) {
    return <Navigate to={ROUTE_PATHS.login} replace />;
  }
  if (!canSeeSectorProjects(user, team)) {
    return <Navigate to={ROUTE_PATHS.presentations} replace />;
  }
  return <Outlet />;
}

export function CreatePresentationRoute() {
  const { user } = useAuth();
  const { role } = useActiveTeam(user);

  if (!user) {
    return <Navigate to={ROUTE_PATHS.login} replace />;
  }

  // Cria quem é membro ou gerente do time ativo; como aprovador do time, não.
  if (!canCreatePresentations(user) || role === "approver") {
    return <Navigate to={ROUTE_PATHS.presentations} replace />;
  }

  return <Outlet />;
}

/** Approvers and managers can access the Teams screen */
export function ApproverRoute() {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to={ROUTE_PATHS.login} replace />;
  }

  if (!isApproverInAnyTeam(user) && !canAccessAdminModules(user)) {
    return <Navigate to={ROUTE_PATHS.presentations} replace />;
  }

  return <Outlet />;
}
