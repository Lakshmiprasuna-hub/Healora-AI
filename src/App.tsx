import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider } from './contexts/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';

import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';

import { PatientLoginPage } from './pages/patient/PatientLoginPage';
import { PatientRegisterPage } from './pages/patient/PatientRegisterPage';
import { FindHospitalPage } from './pages/patient/FindHospitalPage';
import { HospitalDetailsPage } from './pages/patient/HospitalDetailsPage';
import { BookAppointmentPage } from './pages/patient/BookAppointmentPage';
import { PatientAppointmentsPage } from './pages/patient/PatientAppointmentsPage';
import { InsuranceEligibilityPage } from './pages/patient/InsuranceEligibilityPage';
import { PatientBillingPage } from './pages/patient/PatientBillingPage';
import { PatientAssistantPage } from './pages/patient/PatientAssistantPage';
import { PatientNotificationsPage } from './pages/patient/PatientNotificationsPage';

import { DoctorLoginPage } from './pages/doctor/DoctorLoginPage';
import { DoctorRegisterPage } from './pages/doctor/DoctorRegisterPage';
import { DoctorAppointmentsPage } from './pages/doctor/DoctorAppointmentsPage';
import { DoctorBillingInsurancePage } from './pages/doctor/DoctorBillingInsurancePage';
import { DoctorAssistantPage } from './pages/doctor/DoctorAssistantPage';
import { DoctorNotificationsPage } from './pages/doctor/DoctorNotificationsPage';
import { DoctorAnalyticsPage } from './pages/doctor/DoctorAnalyticsPage';

import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminAiCommandCenterPage } from './pages/admin/AdminAiCommandCenterPage';
import { AdminHospitalsPage } from './pages/admin/AdminHospitalsPage';
import { AdminReportsPage } from './pages/admin/AdminReportsPage';

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />

              {/* Patient Portal */}
              <Route path="/patient" element={<Navigate to="/patient/find-hospital" replace />} />
              <Route path="/patient/login" element={<PatientLoginPage />} />
              <Route
                path="/patient/register"
                element={<ProtectedRoute allowedRole="patient"><PatientRegisterPage /></ProtectedRoute>}
              />
              <Route
                path="/patient/find-hospital"
                element={<ProtectedRoute allowedRole="patient"><FindHospitalPage /></ProtectedRoute>}
              />
              <Route
                path="/patient/hospital/:hospitalId"
                element={<ProtectedRoute allowedRole="patient"><HospitalDetailsPage /></ProtectedRoute>}
              />
              <Route
                path="/patient/book/:hospitalId/:doctorId"
                element={<ProtectedRoute allowedRole="patient"><BookAppointmentPage /></ProtectedRoute>}
              />
              <Route
                path="/patient/appointments"
                element={<ProtectedRoute allowedRole="patient"><PatientAppointmentsPage /></ProtectedRoute>}
              />
              <Route
                path="/patient/insurance/:appointmentId"
                element={<ProtectedRoute allowedRole="patient"><InsuranceEligibilityPage /></ProtectedRoute>}
              />
              <Route
                path="/patient/billing"
                element={<ProtectedRoute allowedRole="patient"><PatientBillingPage /></ProtectedRoute>}
              />
              <Route
                path="/patient/assistant"
                element={<ProtectedRoute allowedRole="patient"><PatientAssistantPage /></ProtectedRoute>}
              />
              <Route
                path="/patient/notifications"
                element={<ProtectedRoute allowedRole="patient"><PatientNotificationsPage /></ProtectedRoute>}
              />

              {/* Doctor Portal */}
              <Route path="/doctor" element={<Navigate to="/doctor/appointments" replace />} />
              <Route path="/doctor/login" element={<DoctorLoginPage />} />
              <Route path="/doctor/register" element={<DoctorRegisterPage />} />
              <Route
                path="/doctor/appointments"
                element={<ProtectedRoute allowedRole="doctor"><DoctorAppointmentsPage /></ProtectedRoute>}
              />
              <Route
                path="/doctor/billing-insurance"
                element={<ProtectedRoute allowedRole="doctor"><DoctorBillingInsurancePage /></ProtectedRoute>}
              />
              <Route
                path="/doctor/assistant"
                element={<ProtectedRoute allowedRole="doctor"><DoctorAssistantPage /></ProtectedRoute>}
              />
              <Route
                path="/doctor/notifications"
                element={<ProtectedRoute allowedRole="doctor"><DoctorNotificationsPage /></ProtectedRoute>}
              />
              <Route
                path="/doctor/analytics"
                element={<ProtectedRoute allowedRole="doctor"><DoctorAnalyticsPage /></ProtectedRoute>}
              />

              {/* Admin Portal */}
              <Route path="/admin" element={<Navigate to="/admin/overview" replace />} />
              <Route
                path="/admin/overview"
                element={<ProtectedRoute allowedRole="admin"><AdminOverviewPage /></ProtectedRoute>}
              />
              <Route
                path="/admin/ai-command-center"
                element={<ProtectedRoute allowedRole="admin"><AdminAiCommandCenterPage /></ProtectedRoute>}
              />
              <Route
                path="/admin/hospitals"
                element={<ProtectedRoute allowedRole="admin"><AdminHospitalsPage /></ProtectedRoute>}
              />
              <Route
                path="/admin/reports"
                element={<ProtectedRoute allowedRole="admin"><AdminReportsPage /></ProtectedRoute>}
              />

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
