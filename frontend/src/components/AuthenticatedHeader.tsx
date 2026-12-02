import { useEffect, useRef, useState } from "react";
import { FiBell, FiCheck, FiHelpCircle, FiLogOut, FiMenu, FiUser, FiX } from "react-icons/fi";
import { Link } from "react-router-dom";
import { BarueriLogo } from "./BarueriLogo";
import { ROUTE_PATHS } from "../router/paths";
import type { AuthSessionUser } from "../types/auth";
import { AdminAvatar } from "./AdminConsole";
import { useNotifications } from "../hooks/useNotifications";
import {
  headerIconClass,
  headerNavActivePillClass,
  headerNavDividerClass,
  headerNavPillClass,
} from "./headerNav";

type HeaderActiveItem = "create" | "presentations";

type AuthenticatedHeaderProps = {
  activeItem?: HeaderActiveItem;
  canCreate: boolean;
  customCenterNav?: React.ReactNode;
  logoTo: string;
  onLogout?: () => void;
  presentationsTo: string;
  showDesktopLogo?: boolean;
  showMobileLogo?: boolean;
  showMobilePresentationsShortcut?: boolean;
  user: AuthSessionUser | null;
};

const navPillClass = headerNavPillClass;
const activeNavPillClass = headerNavActivePillClass;
// Sem "display" aqui: cada uso diz quando aparece (senão inline-flex venceria o hidden).
const iconButtonClass =
  "h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-[1.05rem] font-bold whitespace-nowrap !text-white transition-all hover:-translate-y-0.5 hover:bg-white/12 focus:outline-none focus:ring-4 focus:ring-white/25";
const accountPillClass =
  "h-14 shrink-0 items-center gap-2 rounded-full bg-white/12 px-2 !text-white transition hover:-translate-y-0.5 hover:bg-white/18 focus:outline-none focus:ring-4 focus:ring-white/25 xl:pr-3.5";
const mobileItemClass =
  "inline-flex h-11 items-center gap-2 rounded-[8px] px-3 text-left text-[0.94rem] font-semibold !text-white transition-all hover:-translate-y-0.5 hover:bg-white/12 focus:outline-none focus:ring-4 focus:ring-white/25";

/** Sino com as aprovações e rejeições dos projetos do usuário; aparece em toda página logada. */
function NotificationBell({ userId }: { userId: string }) {
  const { notifications, unreadCount, isOpen, open, close } = useNotifications(userId);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        close();
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [isOpen, close]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        data-notif-btn
        aria-label={`Notificações${unreadCount > 0 ? ` (${unreadCount} não lidas)` : ""}`}
        onClick={isOpen ? close : open}
        data-header-action="button"
        className={`${iconButtonClass} inline-flex`}
      >
        <span className="relative">
          <FiBell className={headerIconClass} />
          {unreadCount > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#ef4444] text-[0.6rem] font-bold text-white">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </span>
      </button>

      {isOpen && (
        <div data-notif-panel className="absolute right-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_12px_40px_rgba(20,33,51,0.18)]">
          <div className="flex items-center justify-between border-b border-[#f3f4f6] px-4 py-3">
            <h3 className="text-[0.88rem] font-bold text-[#1e1e1e]">Notificações</h3>
            <button
              type="button"
              onClick={close}
              aria-label="Fechar notificações"
              className="flex h-6 w-6 items-center justify-center rounded-full text-[#9ca3af] hover:bg-[#f3f4f6]"
            >
              <FiX className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="flex flex-col items-center py-10 text-center">
                <FiBell className="mb-2 h-8 w-8 text-[#d1d5db]" />
                <p className="text-[0.84rem] text-[#9ca3af]">Nenhuma notificação</p>
              </div>
            ) : (
              <ul className="divide-y divide-[#f9fafb]">
                {notifications.map((n) => (
                  <li key={n.id} className={n.read ? "" : "bg-[#eff6ff]"}>
                    <Link
                      to={`${ROUTE_PATHS.generatedPresentation}?pid=${encodeURIComponent(n.project)}`}
                      onClick={close}
                      className="flex items-start gap-3 px-4 py-3 transition hover:bg-[#f8fafc]"
                    >
                      <div
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                          n.action === "aprovou"
                            ? "bg-[#dcfce7] text-[#15803d]"
                            : "bg-[#fee2e2] text-[#b91c1c]"
                        }`}
                      >
                        {n.action === "aprovou" ? (
                          <FiCheck className="h-3.5 w-3.5" />
                        ) : (
                          <FiX className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[0.84rem] font-semibold text-[#1e1e1e]">
                          {n.action === "aprovou" ? "Projeto aprovado" : "Projeto rejeitado"}
                        </p>
                        {n.projectName && (
                          <p className="mt-0.5 truncate text-[0.8rem] text-[#374151]" title={n.projectName}>
                            {n.projectName}
                          </p>
                        )}
                        <p className="mt-0.5 text-[0.76rem] text-[#9ca3af]">
                          {n.actorName ? `por ${n.actorName} · ` : ""}
                          {new Date(n.moment).toLocaleDateString("pt-BR", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                      {!n.read && (
                        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#1675b8]" />
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function getLogoVisibilityClass(
  showDesktopLogo: boolean,
  showMobileLogo: boolean,
) {
  if (showDesktopLogo && showMobileLogo) {
    return "inline-flex";
  }

  if (showDesktopLogo) {
    return "hidden lg:inline-flex";
  }

  return "lg:hidden";
}

export default function AuthenticatedHeader({
  activeItem,
  canCreate,
  customCenterNav,
  logoTo,
  onLogout,
  presentationsTo,
  showDesktopLogo = true,
  showMobileLogo = true,
  showMobilePresentationsShortcut = false,
  user,
}: AuthenticatedHeaderProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const shouldShowMobileMenu = canCreate || Boolean(user) || Boolean(onLogout);

  function handleCloseMobileMenu() {
    setIsMobileMenuOpen(false);
  }

  // Layout da navbar (igual em todas as telas logadas):
  // - telas grandes (lg+): logo | menu central | conta, sino, Ajuda, Sair;
  // - abaixo de lg: logo | sino + menu hambúrguer (o painel repete o menu central e as ações).
  // As colunas laterais nunca ficam menores que o próprio conteúdo, então nada encolhe
  // nem sai do lugar quando o nome do usuário ou o menu central são longos.
  const centerNav = customCenterNav ?? (
    <>
      {canCreate ? (
        <>
          <Link
            to={ROUTE_PATHS.createPresentation}
            aria-current={activeItem === "create" ? "page" : undefined}
            data-header-link="pill"
            className={`${navPillClass} min-w-[118px] ${activeItem === "create" ? activeNavPillClass : ""}`}
          >
            Criar
          </Link>
          <div aria-hidden="true" data-header-divider className={headerNavDividerClass} />
        </>
      ) : null}

      <Link
        to={presentationsTo}
        aria-current={activeItem === "presentations" ? "page" : undefined}
        data-header-link="pill"
        className={`${navPillClass} ${activeItem === "presentations" ? activeNavPillClass : ""}`}
      >
        Minhas apresentações
      </Link>
    </>
  );

  return (
    <header
      data-surface="header"
      className="sticky top-0 z-20 border-b backdrop-blur"
    >
      <div className="mx-auto grid min-h-[88px] w-full max-w-[1600px] grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center gap-4 px-4 py-4 sm:px-6 lg:px-8 xl:px-10">
        <div className="col-start-1 flex min-w-0 items-center">
          <Link
            to={logoTo}
            aria-label="Ir para a área logada"
            className={`shrink-0 ${getLogoVisibilityClass(showDesktopLogo, showMobileLogo)}`}
            onClick={handleCloseMobileMenu}
          >
            <BarueriLogo variant="light" brasaoSize={38} />
          </Link>
        </div>

        <nav
          aria-label="Área logada"
          className="col-start-2 hidden items-center justify-center gap-3 justify-self-center text-white lg:flex"
        >
          {centerNav}
        </nav>

        <div className="col-start-3 flex items-center justify-self-end gap-2 xl:gap-3">
          {showMobilePresentationsShortcut ? (
            <Link
              to={presentationsTo}
              data-header-action="button"
              onClick={handleCloseMobileMenu}
              className="hidden h-11 shrink-0 items-center justify-center rounded-[8px] px-2.5 text-[0.9rem] font-semibold whitespace-nowrap !text-white transition-all hover:-translate-y-0.5 hover:bg-white/12 focus:outline-none focus:ring-4 focus:ring-white/25 sm:inline-flex lg:hidden"
            >
              Apresentações
            </Link>
          ) : null}

          {user ? (
            <Link
              to={ROUTE_PATHS.myAccount}
              aria-label="Abrir Minha Conta"
              title={user.name}
              data-header-account="button"
              onClick={handleCloseMobileMenu}
              className={`${accountPillClass} hidden lg:inline-flex`}
            >
              <AdminAvatar
                name={user.name}
                imageSrc={user.avatarDataUrl}
                sizeClassName="h-10 w-10 shrink-0"
                textClassName="text-[0.82rem]"
                className="ring-2 ring-white/60"
              />
              <span className="hidden max-w-[160px] truncate text-sm font-semibold !text-white xl:block">
                {user.name}
              </span>
            </Link>
          ) : null}

          {user ? <NotificationBell userId={String(user.id)} /> : null}

          <Link
            to={ROUTE_PATHS.help}
            aria-label="Ajuda"
            title="Ajuda"
            data-header-action="button"
            className={`${iconButtonClass} hidden lg:inline-flex`}
          >
            <FiHelpCircle className={headerIconClass} />
            <span className="hidden text-white xl:inline">Ajuda</span>
          </Link>

          {onLogout ? (
            <button
              type="button"
              aria-label="Encerrar sessão"
              title="Sair"
              onClick={onLogout}
              data-header-action="button"
              className={`${iconButtonClass} hidden lg:inline-flex`}
            >
              <FiLogOut className={headerIconClass} />
              <span className="hidden text-white xl:inline">Sair</span>
            </button>
          ) : null}

          {shouldShowMobileMenu ? (
            <button
              type="button"
              aria-label={isMobileMenuOpen ? "Fechar menu" : "Abrir menu"}
              aria-expanded={isMobileMenuOpen}
              onClick={() => setIsMobileMenuOpen((current) => !current)}
              data-header-action="button"
              className={`${iconButtonClass} inline-flex w-11 px-0 lg:hidden`}
            >
              {isMobileMenuOpen ? (
                <FiX className={headerIconClass} />
              ) : (
                <FiMenu className={headerIconClass} />
              )}
            </button>
          ) : null}
        </div>
      </div>

      {shouldShowMobileMenu && isMobileMenuOpen ? (
        <div
          data-header-mobile-panel
          className="border-t px-4 pb-4 pt-3 lg:hidden"
        >
          <nav aria-label="Menu logado mobile" className="grid gap-2">
            {/* O mesmo menu central da tela grande, empilhado (sem os divisores). */}
            <div
              onClick={handleCloseMobileMenu}
              className="grid gap-2 [&>[aria-hidden=true]]:hidden [&>a]:h-11 [&>a]:justify-start [&>a]:rounded-[8px] [&>a]:text-[0.94rem]"
            >
              {centerNav}
            </div>

            {user ? (
              <Link
                to={ROUTE_PATHS.myAccount}
                onClick={handleCloseMobileMenu}
                data-header-account="button"
                className={mobileItemClass}
              >
                <FiUser className={headerIconClass} />
                Minha conta
              </Link>
            ) : null}

            <Link
              to={ROUTE_PATHS.help}
              onClick={handleCloseMobileMenu}
              data-header-action="button"
              className={mobileItemClass}
            >
              <FiHelpCircle className={headerIconClass} />
              Ajuda
            </Link>

            {onLogout ? (
              <button
                type="button"
                onClick={() => {
                  handleCloseMobileMenu();
                  onLogout();
                }}
                data-header-action="button"
                className={mobileItemClass}
              >
                <FiLogOut className={headerIconClass} />
                Sair
              </button>
            ) : null}
          </nav>
        </div>
      ) : null}
    </header>
  );
}
