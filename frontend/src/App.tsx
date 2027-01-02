import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { hasSessionHint, setUnauthenticatedHandler } from "./api/client";
import { authKeys, useMe, useUpdateProfile } from "./api/hooks/auth";
import { normalizeLanguage, storedLanguage } from "./i18n";
import { BrandMark } from "./components/layout/BrandMark";
import { FloatingDonate } from "./components/layout/FloatingDonate";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { ErrorAlert, PageSkeleton } from "./components/ui/feedback";
import { noticePostponed } from "./lib/noticeLater";
import { expireDraft } from "./lib/treeDraft";
import { LandingPage } from "./pages/landing/LandingPage";

// Every page but the public front page loads when it is opened, so a first visit downloads little.
const PersonMemoriesPage = lazy(() => import("./pages/tree/memories/MemoryPages").then((m) => ({ default: m.PersonMemoriesPage })));
const AlbumScanPage = lazy(() => import("./pages/tree/memories/MemoryPages").then((m) => ({ default: m.AlbumScanPage })));
const AnswerPage = lazy(() => import("./pages/public/AnswerPage").then((m) => ({ default: m.AnswerPage })));
const QuestionsPage = lazy(() => import("./pages/tree/QuestionsPage").then((m) => ({ default: m.QuestionsPage })));
const UnsubscribePage = lazy(() => import("./pages/public/UnsubscribePage").then((m) => ({ default: m.UnsubscribePage })));
const KeepsakePage = lazy(() => import("./pages/tree/KeepsakePage").then((m) => ({ default: m.KeepsakePage })));
const AcceptInvitePage = lazy(() => import("./pages/trees/TreesPages").then((m) => ({ default: m.AcceptInvitePage })));
const AccountPage = lazy(() => import("./pages/AccountPage").then((m) => ({ default: m.AccountPage })));
const AddPersonPage = lazy(() => import("./pages/tree/AddPersonPage").then((m) => ({ default: m.AddPersonPage })));
const AdminShell = lazy(() => import("./pages/admin/AdminShell").then((m) => ({ default: m.AdminShell })));
const AccountsPage = lazy(() => import("./pages/admin/AccountsPage").then((m) => ({ default: m.AccountsPage })));
const ActivityPage = lazy(() => import("./pages/admin/ActivityPage").then((m) => ({ default: m.ActivityPage })));
const DataTablesPage = lazy(() => import("./pages/admin/DataTablesPage").then((m) => ({ default: m.DataTablesPage })));
const DataTablePage = lazy(() => import("./pages/admin/DataTablePage").then((m) => ({ default: m.DataTablePage })));
const AppShell = lazy(() => import("./components/layout/AppShell").then((m) => ({ default: m.AppShell })));
const AuditPage = lazy(() => import("./pages/tree/AdminPages").then((m) => ({ default: m.AuditPage })));
const BranchDetailPage = lazy(() => import("./pages/tree/BranchesPages").then((m) => ({ default: m.BranchDetailPage })));
const BranchesPage = lazy(() => import("./pages/tree/BranchesPages").then((m) => ({ default: m.BranchesPage })));
const CalendarPage = lazy(() => import("./pages/tree/CalendarPage").then((m) => ({ default: m.CalendarPage })));
const ChangePasswordRequiredPage = lazy(() => import("./pages/auth/AuthPages").then((m) => ({ default: m.ChangePasswordRequiredPage })));
const ClaimInvitePage = lazy(() => import("./pages/onboarding/ClaimInvitePage").then((m) => ({ default: m.ClaimInvitePage })));
const ClaimsPage = lazy(() => import("./pages/tree/AdminPages").then((m) => ({ default: m.ClaimsPage })));
const CollectionDetailPage = lazy(() => import("./pages/tree/CollectionsPage").then((m) => ({ default: m.CollectionDetailPage })));
const CollectionsPage = lazy(() => import("./pages/tree/CollectionsPage").then((m) => ({ default: m.CollectionsPage })));
const ContactPage = lazy(() => import("./pages/public/InfoPages").then((m) => ({ default: m.ContactPage })));
const ConsentPage = lazy(() => import("./pages/consent/ConsentPage").then((m) => ({ default: m.ConsentPage })));
const CreateTreePage = lazy(() => import("./pages/trees/TreesPages").then((m) => ({ default: m.CreateTreePage })));
const DashboardPage = lazy(() => import("./pages/tree/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const DocumentDetailPage = lazy(() => import("./pages/tree/documents/DocumentDetailPage").then((m) => ({ default: m.DocumentDetailPage })));
const DocumentsPage = lazy(() => import("./pages/tree/documents/DocumentsPage").then((m) => ({ default: m.DocumentsPage })));
const DuplicatesPage = lazy(() => import("./pages/tree/SearchPages").then((m) => ({ default: m.DuplicatesPage })));
const EventsPage = lazy(() => import("./pages/tree/EventsPage").then((m) => ({ default: m.EventsPage })));
const ForgotPasswordPage = lazy(() => import("./pages/auth/EmailPages").then((m) => ({ default: m.ForgotPasswordPage })));
const FamilyPermissionsPage = lazy(() => import("./pages/tree/FamilyPermissionsPage").then((m) => ({ default: m.FamilyPermissionsPage })));
const GuardianPage = lazy(() => import("./pages/consent/GuardianPage").then((m) => ({ default: m.GuardianPage })));
const GuidesPage = lazy(() => import("./pages/public/GuidesPage").then((m) => ({ default: m.GuidesPage })));
const HomesLayout = lazy(() => import("./pages/tree/HomesLayout").then((m) => ({ default: m.HomesLayout })));
const HouseholdsPage = lazy(() => import("./pages/tree/HouseholdsPages").then((m) => ({ default: m.HouseholdsPage })));
const ImportExportPage = lazy(() => import("./pages/tree/ImportExportPage").then((m) => ({ default: m.ImportExportPage })));
const InvitePage = lazy(() => import("./pages/tree/InvitePage").then((m) => ({ default: m.InvitePage })));
const MemoriesPage = lazy(() => import("./pages/tree/MemoriesPage").then((m) => ({ default: m.MemoriesPage })));
const JointFamilyPage = lazy(() => import("./pages/tree/HouseholdsPages").then((m) => ({ default: m.JointFamilyPage })));
const JyotishPage = lazy(() => import("./pages/public/JyotishPage").then((m) => ({ default: m.JyotishPage })));
const LoginPage = lazy(() => import("./pages/auth/AuthPages").then((m) => ({ default: m.LoginPage })));
const MembersPage = lazy(() => import("./pages/tree/AdminPages").then((m) => ({ default: m.MembersPage })));
const NotFoundPage = lazy(() => import("./pages/public/NotFoundPage").then((m) => ({ default: m.NotFoundPage })));
const PeoplePage = lazy(() => import("./pages/tree/PeoplePage").then((m) => ({ default: m.PeoplePage })));
const PersonProfilePage = lazy(() => import("./pages/tree/person/PersonProfilePage").then((m) => ({ default: m.PersonProfilePage })));
const PlacesPage = lazy(() => import("./pages/tree/PlacesPage").then((m) => ({ default: m.PlacesPage })));
const PrivacyPage = lazy(() => import("./pages/public/PrivacyPage").then((m) => ({ default: m.PrivacyPage })));
const PropertyDetailPage = lazy(() => import("./pages/tree/property/PropertyDetailPage").then((m) => ({ default: m.PropertyDetailPage })));
const PropertyListPage = lazy(() => import("./pages/tree/property/PropertyListPage").then((m) => ({ default: m.PropertyListPage })));
const PublicPersonPage = lazy(() => import("./pages/public/PublicPages").then((m) => ({ default: m.PublicPersonPage })));
const PublicTreePage = lazy(() => import("./pages/public/PublicPages").then((m) => ({ default: m.PublicTreePage })));
const RegisterPage = lazy(() => import("./pages/auth/AuthPages").then((m) => ({ default: m.RegisterPage })));
const RelationshipPage = lazy(() => import("./pages/tree/RelationshipPage").then((m) => ({ default: m.RelationshipPage })));
const RemindersPage = lazy(() => import("./pages/tree/RemindersPage").then((m) => ({ default: m.RemindersPage })));
const ResetPasswordPage = lazy(() => import("./pages/auth/EmailPages").then((m) => ({ default: m.ResetPasswordPage })));
const RestorePeoplePage = lazy(() => import("./pages/tree/AdminPages").then((m) => ({ default: m.RestorePeoplePage })));
const ReviewPage = lazy(() => import("./pages/tree/ReviewPage").then((m) => ({ default: m.ReviewPage })));
const SearchPage = lazy(() => import("./pages/tree/SearchPages").then((m) => ({ default: m.SearchPage })));
const SettingsPage = lazy(() => import("./pages/tree/AdminPages").then((m) => ({ default: m.SettingsPage })));
const SourcesPage = lazy(() => import("./pages/tree/SourcesPage").then((m) => ({ default: m.SourcesPage })));
const SupportPage = lazy(() => import("./pages/public/SupportPage").then((m) => ({ default: m.SupportPage })));
const TermsPage = lazy(() => import("./pages/public/InfoPages").then((m) => ({ default: m.TermsPage })));
const TimelinePage = lazy(() => import("./pages/tree/TimelinePage").then((m) => ({ default: m.TimelinePage })));
const TraditionDetailPage = lazy(() => import("./pages/tree/TraditionsPage").then((m) => ({ default: m.TraditionDetailPage })));
const TraditionsPage = lazy(() => import("./pages/tree/TraditionsPage").then((m) => ({ default: m.TraditionsPage })));
const TreeLayout = lazy(() => import("./components/layout/TreeLayout").then((m) => ({ default: m.TreeLayout })));
const TreeViewerPage = lazy(() => import("./pages/tree/TreeViewerPage").then((m) => ({ default: m.TreeViewerPage })));
const TreesListPage = lazy(() => import("./pages/trees/TreesPages").then((m) => ({ default: m.TreesListPage })));
const VerifyEmailPage = lazy(() => import("./pages/auth/EmailPages").then((m) => ({ default: m.VerifyEmailPage })));
const VisualizationsPage = lazy(() => import("./pages/tree/VisualizationsPage").then((m) => ({ default: m.VisualizationsPage })));
const WelcomePage = lazy(() => import("./pages/onboarding/WelcomePage").then((m) => ({ default: m.WelcomePage })));

/** Sends any 401 from the API to the login page (keeping where the user was). */
function AuthRedirector() {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  useEffect(() => {
    setUnauthenticatedHandler(() => {
      qc.setQueryData(authKeys.me, null);
      if (!location.pathname.startsWith("/login") && !location.pathname.startsWith("/p/")) {
        navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
      }
    });
    return () => setUnauthenticatedHandler(null);
  }, [navigate, location, qc]);
  return null;
}

/**
 * The language chosen on this device wins, and is saved to the account once after sign-in so that
 * emails and the names the server writes match the page (UX audit item 18). A device where nobody chose
 * one takes the account's.
 */
export function LanguageSync() {
  // signing in and out empties the query cache, which this component only notices when it is drawn
  // again: the change of page that follows does that
  useLocation();
  const me = useMe();
  const { i18n } = useTranslation();
  const qc = useQueryClient();
  const { mutate } = useUpdateProfile();
  const savedFor = useRef<string | null>(null);
  const user = me.data;
  useEffect(() => {
    if (!user) {
      savedFor.current = null;
      return;
    }
    const chosen = storedLanguage();
    const lang = chosen ?? normalizeLanguage(user.preferred_language);
    if (!i18n.language.startsWith(lang)) void i18n.changeLanguage(lang);
    // a temporary password must be replaced first; the server refuses everything else until then
    if (!chosen || chosen === user.preferred_language || user.must_change_password || savedFor.current === user.id) return;
    savedFor.current = user.id;
    mutate({ preferred_language: chosen }, { onSuccess: () => void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "auth" }) });
  }, [user, i18n, mutate, qc]);
  return null;
}

/** A new page starts at its top; Back and Forward return to where the reader was, as the browser does. */
export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const kind = useNavigationType();
  const from = useRef(pathname);
  useLayoutEffect(() => {
    if (from.current === pathname) return;
    from.current = pathname;
    if (kind !== "POP" && !hash) window.scrollTo(0, 0);
  }, [pathname, hash, kind]);
  return null;
}

function RequireAuth() {
  const me = useMe();
  const navigate = useNavigate();
  const [later, setLater] = useState(noticePostponed);
  const location = useLocation();
  // Signed-out visitors to the home page see the public landing page rather than a sign-in form.
  // Without the readable CSRF cookie there is no session, so it is drawn at once instead of after
  // the server has answered (UX audit D3); the server still decides who is signed in.
  if (!me.data && location.pathname === "/" && (!me.isLoading || !hasSessionHint())) return <LandingPage />;
  // The frame of a tree (and of the list of trees) needs no answer to be drawn: while the server says
  // who is reading, its header, menu and the shape of the page are already there (audit item 62).
  // Whoever is not signed in after all goes to the sign-in page as before; no page content is shown
  // before the server has allowed it.
  if (me.isLoading) return hasSessionHint() && /^\/(t\/|$)/.test(location.pathname) ? <Outlet /> : <PageFrame />;
  if (me.error) return <PageFrame error={me.error} />;
  if (!me.data) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  // A temporary password must be replaced first (the server refuses everything else anyway).
  if (me.data.must_change_password) return <Navigate to="/change-password" replace />;
  // The personal-data notice comes before the family trees (ADR-0054); the account page, where consent is
  // refused or withdrawn and the account closed, is always open. The server refuses the trees as well.
  const state = me.data.consent_state ?? "given";
  const asked = location.pathname === "/consent";
  if (asked && state === "given") return <Navigate to="/account#permissions" replace />;
  if (asked || (location.pathname !== "/account" && state !== "given" && !(state === "due" && later)))
    return <ConsentPage onLater={() => (setLater(true), asked ? navigate("/", { replace: true }) : undefined)} />;
  return <Outlet />;
}

/** The brand's header with the shape of a page under it, for the moments before a page exists. */
function PageFrame({ error }: { error?: unknown }) {
  return (
    <div className="min-h-dvh">
      <div className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-4 lg:px-8">
          <BrandMark />
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 py-6">{error ? <ErrorAlert error={error} /> : <PageSkeleton />}</div>
    </div>
  );
}

export default function App() {
  useEffect(expireDraft, []);
  return (
    <ErrorBoundary>
      <AuthRedirector />
      <LanguageSync />
      <ScrollToTop />
      <Suspense fallback={<PageFrame />}>
        <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/change-password" element={<ChangePasswordRequiredPage />} />
        <Route path="/verify-email/:token" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
        <Route path="/about" element={<LandingPage />} />
        <Route path="/guides" element={<GuidesPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/unsubscribe" element={<UnsubscribePage />} />
        <Route path="/jyotish" element={<JyotishPage />} />
        <Route path="/invite/:token" element={<AcceptInvitePage />} />
        <Route path="/claim" element={<ClaimInvitePage />} />
        <Route path="/guardian" element={<GuardianPage />} />
        <Route path="/answer" element={<AnswerPage />} />
        <Route path="/p/:slug" element={<PublicTreePage />} />
        <Route path="/p/:slug/people/:personId" element={<PublicPersonPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route index element={<TreesListPage />} />
            <Route path="/trees/new" element={<CreateTreePage />} />
            <Route path="/welcome" element={<WelcomePage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/consent" element={null} />
          </Route>
          <Route path="/admin" element={<AdminShell />}>
            <Route index element={<Navigate to="/admin/data" replace />} />
            <Route path="data" element={<DataTablesPage />} />
            <Route path="data/:table" element={<DataTablePage />} />
            <Route path="accounts" element={<AccountsPage />} />
            <Route path="activity" element={<ActivityPage />} />
          </Route>
          <Route path="/t/:treeId" element={<TreeLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="people" element={<PeoplePage />} />
            <Route path="people/new" element={<AddPersonPage />} />
            <Route path="people/:personId" element={<PersonProfilePage />} />
            <Route path="tree" element={<TreeViewerPage />} />
            <Route path="tree/:personId" element={<TreeViewerPage />} />
            <Route path="relationship" element={<RelationshipPage />} />
            <Route path="visualizations" element={<VisualizationsPage />} />
            <Route path="events" element={<EventsPage />} />
            <Route path="reminders" element={<RemindersPage />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="timeline" element={<TimelinePage />} />
            <Route element={<HomesLayout />}>
              <Route path="households" element={<HouseholdsPage />} />
              <Route path="branches" element={<BranchesPage />} />
              <Route path="joint-family" element={<JointFamilyPage />} />
            </Route>
            <Route path="branches/:branchId" element={<BranchDetailPage />} />
            <Route path="traditions" element={<TraditionsPage />} />
            <Route path="traditions/:entryId" element={<TraditionDetailPage />} />
            <Route path="memories" element={<MemoriesPage />} />
            <Route path="invite" element={<InvitePage />} />
            <Route path="collections" element={<CollectionsPage />} />
            <Route path="collections/:collectionId" element={<CollectionDetailPage />} />
            <Route path="places" element={<PlacesPage />} />
            <Route path="sources" element={<SourcesPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="duplicates" element={<DuplicatesPage />} />
            <Route path="review" element={<ReviewPage />} />
            <Route path="review/:proposalId" element={<ReviewPage />} />
            <Route path="people/:personId/memories" element={<PersonMemoriesPage />} />
            <Route path="album-scan" element={<AlbumScanPage />} />
            <Route path="questions" element={<QuestionsPage />} />
            <Route path="keepsake" element={<KeepsakePage />} />
            <Route path="documents" element={<DocumentsPage />} />
            <Route path="documents/:documentId" element={<DocumentDetailPage />} />
            <Route path="property" element={<PropertyListPage />} />
            <Route path="property/:propertyId" element={<PropertyDetailPage />} />
            <Route path="import-export" element={<ImportExportPage />} />
            <Route path="admin/restore" element={<RestorePeoplePage />} />
            <Route path="admin/members" element={<MembersPage />} />
            <Route path="admin/invitations" element={<InvitePage />} />
            <Route path="admin/claims" element={<ClaimsPage />} />
            <Route path="admin/permissions" element={<FamilyPermissionsPage />} />
            <Route path="admin/audit" element={<AuditPage />} />
            <Route path="admin/settings" element={<SettingsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      <FloatingDonate />
    </ErrorBoundary>
  );
}
