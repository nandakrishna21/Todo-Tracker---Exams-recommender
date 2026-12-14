import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/Layout";
import { Logo } from "./components/Icon";
import { Spinner } from "./components/ui";
import { useAuth } from "./context/AuthContext";
import { AIPage } from "./pages/AI";
import { AnalyticsPage } from "./pages/Analytics";
import { CalendarPage } from "./pages/Calendar";
import { CareerPage } from "./pages/Career";
import { ExamDetailPage, ExamsPage } from "./pages/Exams";
import { FlashcardsPage } from "./pages/Flashcards";
import { GoalsPage } from "./pages/Goals";
import { HabitsPage } from "./pages/Habits";
import { HomePage } from "./pages/Home";
import { LoginPage } from "./pages/Login";
import { NotesPage } from "./pages/Notes";
import { ReviewPage } from "./pages/Review";
import { SettingsPage } from "./pages/Settings";
import { TasksPage } from "./pages/Tasks";
import { TimelinePage } from "./pages/Timeline";

function Splash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--bg)]">
      <Logo size={56} />
      <Spinner size={22} />
      <p className="text-sm text-[var(--muted)]">Loading LifeOS…</p>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

export function App() {
  const { user, loading } = useAuth();
  return (
    <Routes>
      <Route
        path="/login"
        element={loading ? <Splash /> : user ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="exams" element={<ExamsPage />} />
        <Route path="flashcards" element={<FlashcardsPage />} />
        <Route path="exams/:examId" element={<ExamDetailPage />} />
        <Route path="career" element={<CareerPage />} />
        <Route path="habits" element={<HabitsPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="goals" element={<GoalsPage />} />
        <Route path="notes" element={<NotesPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="review" element={<ReviewPage />} />
        <Route path="timeline" element={<TimelinePage />} />
        <Route path="ai" element={<AIPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
