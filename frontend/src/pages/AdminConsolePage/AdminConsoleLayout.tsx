import { useEffect, useState } from "react";
import type { IconType } from "react-icons";
import {
  FiFolder,
  FiGrid,
  FiHelpCircle,
  FiLayers,
  FiLogOut,
  FiMenu,
  FiSettings,
  FiShield,
  FiX,
} from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import AuthenticatedHeader from "../../components/AuthenticatedHeader";
import {
  useAuth,
  useSystemPreferences,
} from "../../context";
import {
  canAccessAdminModules,
  canCreatePresentations,
} from "../../lib/accessControl";
import { ROUTE_PATHS } from "../../router/paths";
import { useNotifications } from "../../hooks/useNotifications";
import { canSeeSectorProjects, type TeamRole, useActiveTeam } from "../../lib/activeTeam";

type SidebarItemDef = {
  labelKey: string;
  path: string;
  icon: IconType;
  requiresAdmin: boolean;
};

const ROLE_LABEL: Record<TeamRole, string> = {
  manager: "Gerente",
  approver: "Aprovador",
  member: "Membro",
};

/** Itens do menu conforme o papel no time ativo (o acesso é definido por time). */
function sidebarDefsForRole(teamId: string | null, role: TeamRole | null, sectorProjects: boolean, headManager = false): SidebarItemDef[] {
  const defs: SidebarItemDef[] = [
    { labelKey: "Meus Times", path: ROUTE_PATHS.presentations, icon: FiGrid, requiresAdmin: false },
  ];
  if (teamId && (role === "manager" || role === "member")) {
    defs.push({
      labelKey: role === "manager" ? "Projetos do time" : "Meus projetos",
      path: ROUTE_PATHS.teamDetail.replace(":teamId", teamId),
      icon: FiFolder,
      requiresAdmin: false,
    });
  }
  if ((role === "manager" || headManager) && sectorProjects) {
    defs.push({ labelKey: "Todos os projetos do setor", path: ROUTE_PATHS.institutionalProjects, icon: FiLayers, requiresAdmin: true });
  }
  // Head-manager administra o sistema todo: vê a Administração mesmo sem time escolhido.
  if (role === "manager" || headManager) {
    defs.push({ labelKey: "nav.administracao", path: ROUTE_PATHS.adminAdministration, icon: FiShield, requiresAdmin: true });
  }
  return defs;
}

const settingsSidebarDef: SidebarItemDef = {
  labelKey: "nav.configuracoes",
  path: ROUTE_PATHS.settings,
  icon: FiSettings,
  requiresAdmin: false,
};

function getSidebarLinkClass(isActive: boolean) {
  return `flex items-center gap-3 rounded-full px-4 py-3 text-[0.95rem] font-medium transition-all ${
    isActive
      ? "bg-[linear-gradient(90deg,#7fb4db_0%,#6fa8d6_100%)] !text-white shadow-[0_8px_20px_rgba(97,159,208,0.28)] [&_*]:!text-white"
      : "text-[#7a7a7a] hover:bg-white/70 hover:text-[#1e1e1e]"
  }`;
}

function SidebarLink({
  def,
  onNavigate,
}: {
  def: SidebarItemDef;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const Icon = def.icon;

  return (
    <NavLink
      to={def.path}
      end
      onClick={onNavigate}
      className={({ isActive }) => getSidebarLinkClass(isActive)}
    >
      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
      {t(def.labelKey)}
    </NavLink>
  );
}

function SidebarContent({
  onNavigate,
  onLogout,
}: {
  canSeeAdminModules?: boolean;
  onNavigate?: () => void;
  onLogout?: () => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { team, role } = useActiveTeam(user);
  const visiblePrimaryDefs = sidebarDefsForRole(
    team?.id ?? null,
    role,
    canSeeSectorProjects(user, team),
    !!user?.head_manager,
  );

  return (
    <>
      <nav
        className="flex-1 px-4 py-6"
        aria-label={t("accessibility.sidebarNav")}
      >
        {team && role && (
          <div className="mb-4 rounded-2xl border border-[#dbe7f3] bg-white px-4 py-3">
            <p className="text-[0.7rem] font-semibold uppercase tracking-wider text-[#8a8a8a]">Time atual</p>
            <p className="mt-0.5 text-[0.92rem] font-bold leading-tight text-[#1e1e1e]">{team.name}</p>
            <p className="mt-0.5 text-[0.78rem] font-semibold text-[#1675b8]">{ROLE_LABEL[role]}</p>
          </div>
        )}
        <div className="space-y-3">
          {visiblePrimaryDefs.map((def) => (
            <SidebarLink key={def.path} def={def} onNavigate={onNavigate} />
          ))}
        </div>
      </nav>

      <div className="border-t border-[#d7d7d7] px-4 py-5 space-y-2">
        <SidebarLink def={settingsSidebarDef} onNavigate={onNavigate} />
        <Link
          to={ROUTE_PATHS.help}
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-full px-4 py-3 text-[0.95rem] font-medium text-[#7a7a7a] transition-all hover:bg-white/70 hover:text-[#1e1e1e]"
        >
          <FiHelpCircle className="h-4.5 w-4.5" aria-hidden="true" />
          {t("landing.help")}
        </Link>
        {onLogout && (
          <button
            type="button"
            onClick={() => { onNavigate?.(); onLogout(); }}
            className="flex w-full items-center gap-3 rounded-full px-4 py-3 text-[0.95rem] font-medium text-[#7a7a7a] transition-all hover:bg-white/70 hover:text-[#1e1e1e]"
          >
            <FiLogOut className="h-4.5 w-4.5" aria-hidden="true" />
            Sair
          </button>
        )}
      </div>
    </>
  );
}

function MobileSidebar({
  canSeeAdminModules,
  isOpen,
  onClose,
  onLogout,
}: {
  canSeeAdminModules: boolean;
  isOpen: boolean;
  onClose: () => void;
  onLogout?: () => void;
}) {
  const { t } = useTranslation();

  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-30 md:hidden">
      <button
        type="button"
        aria-label={t("accessibility.closeMenu")}
        onClick={onClose}
        className="absolute inset-0 bg-[#142133]/40 backdrop-blur-[2px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("accessibility.sidebarNav")}
        className="absolute inset-y-0 left-0 flex w-[min(18rem,calc(100vw-2rem))] flex-col border-r border-[#d7d7d7] bg-[#f4f5f7] shadow-[0_20px_48px_rgba(20,33,51,0.24)]"
      >
        <div className="flex items-center justify-between border-b border-[#d7d7d7] px-4 py-4">
          <div>
            <p className="text-[0.82rem] font-semibold uppercase tracking-[0.08em] text-[#8a8a8a]">
              {t("accessibility.sidebarNav")}
            </p>
            <p className="mt-1 text-[1rem] font-bold text-[#1e1e1e]">Menu</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#4f6475] shadow-[0_10px_24px_rgba(20,33,51,0.12)] transition hover:-translate-y-0.5"
            aria-label={t("accessibility.closeMenu")}
          >
            <FiX className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <SidebarContent
          canSeeAdminModules={canSeeAdminModules}
          onNavigate={onClose}
          onLogout={onLogout}
        />
      </div>
    </div>
  );
}

// ─── Nav central do approver (reutilizada do TeamsPage) ──────────────────────

const approverNavPillClass =
  "flex h-10 items-center justify-center rounded-[50px] border border-transparent px-3 text-[1rem] font-semibold whitespace-nowrap !text-white transition-all hover:-translate-y-0.5 hover:border-[#1675b8] hover:bg-[rgba(22,117,184,0.5)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.12)] focus:outline-none focus:ring-4 focus:ring-white/25 lg:h-11 lg:px-3.5 lg:text-[1.05rem]";
const approverActivePillClass = "border-[#1675b8] bg-[rgba(22,117,184,0.5)] shadow-[0_4px_12px_rgba(0,0,0,0.12)]";

function ApproverCenterNav({ isSettings }: { isSettings: boolean }) {
  return (
    <>
      <NavLink
        to={ROUTE_PATHS.presentations}
        end
        className={({ isActive }) => `${approverNavPillClass} ${isActive ? approverActivePillClass : ""}`}
      >
        Meus Times
      </NavLink>
      <div aria-hidden="true" className="h-6 w-0.5 bg-white/30" />
      <NavLink
        to={ROUTE_PATHS.teams}
        className={({ isActive }) => `${approverNavPillClass} ${isActive ? approverActivePillClass : ""}`}
      >
        Aprovações
      </NavLink>
      <div aria-hidden="true" className="h-6 w-0.5 bg-white/30" />
      <NavLink
        to={ROUTE_PATHS.settings}
        className={`${approverNavPillClass} ${isSettings ? approverActivePillClass : ""}`}
      >
        <FiSettings className="mr-1.5 inline-block h-4 w-4" />
        Configurações
      </NavLink>
    </>
  );
}

// ─── Nav central do admin console ────────────────────────────────────────────

const adminNavPillClass =
  "flex h-10 items-center justify-center rounded-[50px] border border-transparent px-3 text-[1rem] font-semibold whitespace-nowrap !text-white transition-all hover:-translate-y-0.5 hover:border-[#1675b8] hover:bg-[rgba(22,117,184,0.5)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.12)] focus:outline-none focus:ring-4 focus:ring-white/25 lg:h-11 lg:px-3.5 lg:text-[1.05rem]";
const adminActivePillClass = "border-[#1675b8] bg-[rgba(22,117,184,0.5)] shadow-[0_4px_12px_rgba(0,0,0,0.12)]";

function AdminCenterNav({ createTo }: { createTo: string | null }) {
  return (
    <>
      <NavLink
        to={ROUTE_PATHS.presentations}
        end
        className={({ isActive }) => `${adminNavPillClass} ${isActive ? adminActivePillClass : ""}`}
      >
        Meus Times
      </NavLink>
      {createTo && (
        <>
          <div aria-hidden="true" className="h-6 w-0.5 bg-white/30" />
          <NavLink
            to={createTo}
            end
            className={({ isActive }) => `${adminNavPillClass} ${isActive ? adminActivePillClass : ""}`}
          >
            Criar
          </NavLink>
        </>
      )}
    </>
  );
}

// ─── Layout mínimo para approver (configurações / minha-conta) ───────────────

function ApproverMinimalLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout, user } = useAuth();
  const { t } = useTranslation();
  const isSettings = location.pathname === ROUTE_PATHS.settings;

  function handleLogout() {
    logout();
    navigate(ROUTE_PATHS.login);
  }

  return (
    <div
      data-surface="console-shell"
      className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.92)_0%,rgba(239,240,250,0.96)_46%,rgba(226,227,247,0.96)_100%)] text-[#1e1e1e]"
    >
      <AuthenticatedHeader
        canCreate={false}
        customCenterNav={<ApproverCenterNav isSettings={isSettings} />}
        logoTo={ROUTE_PATHS.presentations}
        onLogout={handleLogout}
        presentationsTo={ROUTE_PATHS.presentations}
        showDesktopLogo
        showMobileLogo
        user={user}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="min-h-[calc(100vh-89px)] min-w-0 flex-1 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8"
      >
        <Outlet />
        <div className="mt-8 flex items-center justify-end">
          <Link to={ROUTE_PATHS.help} className="inline-flex items-center gap-2 text-[0.92rem] font-medium text-[#8a8a8a] transition-opacity hover:opacity-70">
            <FiHelpCircle className="h-4 w-4" aria-hidden="true" />
            {t("landing.help")}
          </Link>
        </div>
      </main>
    </div>
  );
}

function AdminConsoleLayoutContent() {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout, user } = useAuth();
  const { preferences } = useSystemPreferences();
  const { t } = useTranslation();
  const canSeeAdminModules = canAccessAdminModules(user);
  const canSeeCreateFlow = canCreatePresentations(user);
  const { team: activeTeam, role: activeRole } = useActiveTeam(user);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const notificationsHook = useNotifications();

  useEffect(() => {
    if (!notificationsHook.isOpen) return;
    function handleClick(e: MouseEvent) {
      const panel = document.querySelector("[data-notif-panel]");
      const btn = document.querySelector("[data-notif-btn]");
      if (
        panel && !panel.contains(e.target as Node) &&
        btn && !btn.contains(e.target as Node)
      ) {
        notificationsHook.close();
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [notificationsHook]);

  // Quem só aprova usa o layout mínimo em "Meus Times" (tela inicial), Configurações e Minha Conta;
  // as demais páginas levam à fila de aprovação. Perfis mistos recebem o layout completo.
  const isStrictApproverOnly = !canSeeCreateFlow && !canSeeAdminModules && (user?.approver || user?.teams?.some((t) => t.approver));
  if (isStrictApproverOnly) {
    const minimalPages: string[] = [ROUTE_PATHS.presentations, ROUTE_PATHS.myAccount, ROUTE_PATHS.settings];
    if (minimalPages.includes(location.pathname)) {
      return <ApproverMinimalLayout />;
    }
    // All other pages → approval queue
    return <Navigate to={ROUTE_PATHS.teams} replace />;
  }

  const activeHeaderItem =
    location.pathname === ROUTE_PATHS.myAccount
    || location.pathname === ROUTE_PATHS.settings
      ? undefined
      : "presentations";

  useEffect(() => {
    setIsMobileSidebarOpen(false);
  }, [location.pathname]);

  function handleLogout() {
    logout();
    navigate(ROUTE_PATHS.login);
  }

  return (
    <div
      data-surface="console-shell"
      className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.92)_0%,rgba(239,240,250,0.96)_46%,rgba(226,227,247,0.96)_100%)] text-[#1e1e1e]"
    >
      {/* Fase 21 — Acessibilidade: link para pular para o conteúdo principal */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[#1675b8] focus:px-4 focus:py-3 focus:text-[0.95rem] focus:font-semibold focus:text-white focus:shadow-[0_8px_24px_rgba(22,117,184,0.35)] focus:outline-none"
      >
        {t("accessibility.skipToMain")}
      </a>

      <AuthenticatedHeader
        canCreate={false}
        customCenterNav={
          <AdminCenterNav
            createTo={
              activeTeam && (activeRole === "member" || activeRole === "manager")
                ? `${ROUTE_PATHS.createPresentation}?teamId=${activeTeam.id}`
                : null
            }
          />
        }
        logoTo={ROUTE_PATHS.presentations}
        notifications={{
          items: notificationsHook.notifications,
          unreadCount: notificationsHook.unreadCount,
          isOpen: notificationsHook.isOpen,
          onOpen: notificationsHook.open,
          onClose: notificationsHook.close,
        }}
        onLogout={handleLogout}
        presentationsTo={ROUTE_PATHS.presentations}
        showDesktopLogo
        showMobileLogo
        user={user}
      />

      <MobileSidebar
        canSeeAdminModules={canSeeAdminModules}
        isOpen={isMobileSidebarOpen}
        onClose={() => setIsMobileSidebarOpen(false)}
        onLogout={handleLogout}
      />

      <div className="md:flex">
        <aside
          data-surface="sidebar"
          className="hidden h-[calc(100vh-89px)] w-[228px] shrink-0 self-start overflow-y-auto border-r border-[#d7d7d7] bg-[#f4f5f7] md:sticky md:top-[89px] md:flex md:flex-col"
        >
          <SidebarContent canSeeAdminModules={canSeeAdminModules} onLogout={handleLogout} />
        </aside>

        <main
          id="main-content"
          tabIndex={-1}
          className="min-h-[calc(100vh-89px)] min-w-0 flex-1 px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8"
        >
          <div className="mb-5 flex items-center justify-between gap-3 md:hidden">
            <button
              type="button"
              aria-expanded={isMobileSidebarOpen}
              aria-controls="mobile-sidebar"
              aria-label={t("accessibility.openMenu")}
              onClick={() => setIsMobileSidebarOpen(true)}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-white/75 bg-white/88 px-4 text-[0.92rem] font-semibold text-[#4f6475] shadow-[0_12px_30px_-24px_rgba(20,33,51,0.32)] transition hover:-translate-y-0.5"
            >
              <FiMenu className="h-4.5 w-4.5" aria-hidden="true" />
              Menu
            </button>

            <span className="text-[0.82rem] font-medium uppercase tracking-[0.08em] text-[#8a8a8a]">
              {t("nav.administracao")}
            </span>
          </div>

          <Outlet />

          <div className="mt-8 flex flex-col gap-2 text-[0.92rem] font-medium text-[#8a8a8a] sm:flex-row sm:items-center sm:justify-between">
            {preferences.keyboardNavigation ? (
              <span className="inline-flex max-w-full flex-wrap items-center gap-2 text-[0.84rem]">
                {t("settings.atalhosTeclas")}
              </span>
            ) : (
              <span />
            )}

            <Link to={ROUTE_PATHS.help} className="inline-flex items-center gap-2 self-end text-[0.92rem] font-medium text-[#8a8a8a] transition-opacity hover:opacity-70 sm:self-auto">
              <FiHelpCircle className="h-4 w-4" aria-hidden="true" />
              {t("landing.help")}
            </Link>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function AdminConsoleLayout() {
  return <AdminConsoleLayoutContent />;
}
