import { Suspense, lazy } from 'react'
import { HashRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { LanguageProvider } from './context/LanguageContext'
import { FeedbackProvider } from './context/FeedbackContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import LandingPage from './pages/LandingPage'
import AuthenticatedHomePage from './features/dashboard/DashboardPage'
import SettingsPage from './pages/SettingsPage'
import { ForgotPage, ForgotSentPage, ResetPage } from './pages/ForgotFlow'
const PatientsPage = lazy(() => import('./features/patients/PatientsPage'))
const PatientDetailPage = lazy(() => import('./features/patients/PatientDetailPage'))
const ExamPage = lazy(() => import('./features/examinations/ExamPage'))
const ExamResultPage = lazy(() => import('./features/examinations/ExamResultPage'))
const ReportsPage = lazy(() => import('./features/reports/ReportsPage'))
const AdminPage = lazy(() => import('./pages/AdminPage'))
const MemberNewPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.MemberNewPage })))
const PatientFormPage = lazy(() => import('./features/patients/PatientFormPage'))
const ProfilePage = lazy(() => import('./pages/ProfilePage'))

function ExamRoute() {
  const { patientId, examId } = useParams()
  return <ExamPage key={`${patientId}/${examId ?? 'new'}`} />
}

function ProtectedApp() {
  const { user } = useAuth()

  return (
    <Suspense fallback={null}>
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to="/home" replace /> : <LoginPage />}
      />
      <Route
        path="/register"
        element={user ? <Navigate to="/home" replace /> : <RegisterPage />}
      />
      <Route path="/" element={user ? <Navigate to="/home" replace /> : <LandingPage />} />
      <Route path="/preferences" element={user ? <Navigate to="/settings" replace /> : <SettingsPage publicPage />} />
      <Route path="/forgot" element={<ForgotPage />} />
      <Route path="/forgot/sent" element={<ForgotSentPage />} />
      <Route path="/reset" element={<ResetPage />} />
      <Route element={user ? <Layout /> : <Navigate to="/login" replace />}>
        <Route path="/home" element={<AuthenticatedHomePage />} />
        <Route path="/patients" element={<PatientsPage />} />
        <Route path="/patients/new" element={user?.role === 'admin' ? <PatientFormPage mode="new" /> : <Navigate to="/patients" replace />} />
        <Route path="/patients/:patientId/view" element={<PatientFormPage mode="view" />} />
        <Route path="/patients/:patientId/edit" element={<PatientFormPage mode="edit" />} />
        <Route path="/patients/:patientId" element={user?.role === 'doctor' ? <PatientDetailPage /> : <Navigate to="/patients" replace />} />
        <Route path="/patients/:patientId/exam" element={user?.role === 'doctor' ? <ExamRoute /> : <Navigate to="/patients" replace />} />
        <Route path="/patients/:patientId/exams/:examId/edit" element={user?.role === 'doctor' ? <ExamRoute /> : <Navigate to="/patients" replace />} />
        <Route path="/patients/:patientId/exams/:examId" element={user?.role === 'doctor' ? <ExamResultPage /> : <Navigate to="/patients" replace />} />
        <Route path="/reports" element={user?.role === 'doctor' ? <ReportsPage /> : <Navigate to="/patients" replace />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/profile" element={<ProfilePage mode="view" />} />
        <Route path="/profile/edit" element={<ProfilePage mode="edit" />} />
        <Route path="/profile/password" element={<ProfilePage mode="password" />} />
        <Route path="/admin" element={user?.role === 'admin' ? <AdminPage /> : <Navigate to="/patients" replace />} />
        <Route path="/admin/members/new" element={user?.role === 'admin' ? <MemberNewPage /> : <Navigate to="/patients" replace />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/patients' : '/login'} replace />} />
    </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <FeedbackProvider>
          <AuthProvider>
            <HashRouter>
              <ProtectedApp />
            </HashRouter>
          </AuthProvider>
        </FeedbackProvider>
      </LanguageProvider>
    </ThemeProvider>
  )
}
