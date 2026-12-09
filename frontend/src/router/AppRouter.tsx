import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import {
  AdminRoute,
  ApproverRoute,
  CreatePresentationRoute,
  ProtectedRoute,
  SectorProjectsRoute,
} from "./ProtectedRoute";
import { ROUTE_PATHS } from "./paths";

const AdminAdministrationPage = lazy(() => import("../pages/AdminConsolePage/AdminAdministrationPage"));
const AdminConsoleLayout = lazy(() => import("../pages/AdminConsolePage/AdminConsoleLayout"));
const AdminMyAccountPage = lazy(() => import("../pages/AdminConsolePage/AdminMyAccountPage"));
const AdminProjectsPage = lazy(() => import("../pages/AdminConsolePage/AdminProjectsPage"));
const AdminSettingsPage = lazy(() => import("../pages/AdminConsolePage/AdminSettingsPage"));
const InstitutionalProjectsPage = lazy(() => import("../pages/InstitutionalProjectsPage"));
const CreatePresentationPage = lazy(() => import("../pages/CreatePresentationPage"));
const GeneratedPresentationPage = lazy(() => import("../pages/GeneratedPresentationPage"));
const LandingPage = lazy(() => import("../pages/LandingPage"));
const LoginPage = lazy(() => import("../pages/LoginPage"));
const PublicPresentationPage = lazy(() => import("../pages/PublicPresentationPage/PublicPresentationPage"));
const TeamDetailPage = lazy(() => import("../pages/TeamDetailPage/TeamDetailPage"));
const TeamsPage = lazy(() => import("../pages/TeamsPage/TeamsPage"));
const ForgotPasswordPage = lazy(async () => ({
  default: (await import("../pages/ForgotPasswordPage")).ForgotPasswordPage,
}));
const ResetPasswordPage = lazy(async () => ({
  default: (await import("../pages/ResetPasswordPage")).ResetPasswordPage,
}));
const HelpPage = lazy(async () => ({
  default: (await import("../pages/HelpPage")).HelpPage,
}));

/**
 * Arvore central de navegacao do frontend.
 *
 * Toda nova pagina deve ser registrada aqui e deve reutilizar os caminhos
 * definidos em `paths.ts`.
 */
export function AppRouter() {
  return (
    <Suspense fallback={
      <div role="status" aria-live="polite" className="flex min-h-screen items-center justify-center bg-white text-[#4b5563]">
        Carregando página...
      </div>
    }>
      <Routes>
        <Route path={ROUTE_PATHS.home} element={<LandingPage />} />
        <Route path={ROUTE_PATHS.login} element={<LoginPage />} />
        <Route path={ROUTE_PATHS.forgotPassword} element={<ForgotPasswordPage />} />
        <Route path={ROUTE_PATHS.resetPassword} element={<ResetPasswordPage />} />
        <Route path={ROUTE_PATHS.help} element={<HelpPage />} />
        <Route path={ROUTE_PATHS.publicPresentation} element={<PublicPresentationPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AdminConsoleLayout />}>
          <Route
            path={ROUTE_PATHS.presentations}
            element={<AdminProjectsPage />}
          />
          <Route element={<SectorProjectsRoute />}>
            <Route
              path={ROUTE_PATHS.institutionalProjects}
              element={<InstitutionalProjectsPage />}
            />
          </Route>
          <Route
            path={ROUTE_PATHS.myAccount}
            element={<AdminMyAccountPage />}
          />
          <Route
            path={ROUTE_PATHS.settings}
            element={<AdminSettingsPage />}
          />
          <Route
            path={ROUTE_PATHS.teamDetail}
            element={<TeamDetailPage />}
          />
          <Route
            path={ROUTE_PATHS.adminProjects}
            element={<Navigate to={ROUTE_PATHS.presentations} replace />}
          />
          <Route element={<AdminRoute />}>
            <Route
              path={ROUTE_PATHS.adminRoot}
              element={<Navigate to={ROUTE_PATHS.presentations} replace />}
            />
            <Route
              path={ROUTE_PATHS.adminAdministration}
              element={<AdminAdministrationPage />}
            />
          </Route>
          </Route>
          <Route element={<CreatePresentationRoute />}>
            <Route
              path={ROUTE_PATHS.createPresentation}
              element={<CreatePresentationPage />}
            />
          </Route>
          <Route
            path={ROUTE_PATHS.generatedPresentation}
            element={<GeneratedPresentationPage />}
          />
        </Route>
        <Route element={<ApproverRoute />}>
          <Route path={ROUTE_PATHS.teams} element={<TeamsPage />} />
        </Route>
        <Route path="*" element={<Navigate to={ROUTE_PATHS.home} replace />} />
      </Routes>
    </Suspense>
  );
}
