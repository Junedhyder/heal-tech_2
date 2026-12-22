import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { LoadingState } from './components/ui/Common';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { PatientDashboard } from './pages/patient/PatientDashboard';
import { MeasurementEntryPage } from './pages/patient/MeasurementEntryPage';
import { HistoryTrendsPage } from './pages/patient/HistoryTrendsPage';
import { PatientAlertsPage } from './pages/patient/PatientAlertsPage';
import { DevicesRemindersPage } from './pages/patient/DevicesRemindersPage';
import { PatientProfilePage } from './pages/patient/PatientProfilePage';
import { ClinicianDashboard } from './pages/clinician/ClinicianDashboard';
import { PatientManagementPage } from './pages/clinician/PatientManagementPage';
import { PatientDetailsPage } from './pages/clinician/PatientDetailsPage';
import { AlertManagementPage } from './pages/clinician/AlertManagementPage';
import { ThresholdConfigPage } from './pages/clinician/ThresholdConfigPage';
import { MissingDataPage } from './pages/clinician/MissingDataPage';
import { UserRole } from './types';

function ProtectedRoute({
  children,
  allowedRole,
}: {
  children: React.ReactNode;
  allowedRole: UserRole;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingState label="Checking session..." />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== allowedRole) {
    return <Navigate to={user.role === 'CLINICIAN' ? '/clinician' : '/patient'} replace />;
  }
  return <>{children}</>;
}

function PublicAuthRedirect({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) {
    return <Navigate to={user.role === 'CLINICIAN' ? '/clinician' : '/patient'} replace />;
  }
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/login"
        element={
          <PublicAuthRedirect>
            <LoginPage />
          </PublicAuthRedirect>
        }
      />
      <Route
        path="/register"
        element={
          <PublicAuthRedirect>
            <RegisterPage />
          </PublicAuthRedirect>
        }
      />

      {/* Patient Routes */}
      <Route
        path="/patient"
        element={
          <ProtectedRoute allowedRole="PATIENT">
            <PatientDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/patient/measurements/new"
        element={
          <ProtectedRoute allowedRole="PATIENT">
            <MeasurementEntryPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/patient/history"
        element={
          <ProtectedRoute allowedRole="PATIENT">
            <HistoryTrendsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/patient/alerts"
        element={
          <ProtectedRoute allowedRole="PATIENT">
            <PatientAlertsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/patient/devices"
        element={
          <ProtectedRoute allowedRole="PATIENT">
            <DevicesRemindersPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/patient/profile"
        element={
          <ProtectedRoute allowedRole="PATIENT">
            <PatientProfilePage />
          </ProtectedRoute>
        }
      />

      {/* Clinician Routes */}
      <Route
        path="/clinician"
        element={
          <ProtectedRoute allowedRole="CLINICIAN">
            <ClinicianDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/clinician/patients"
        element={
          <ProtectedRoute allowedRole="CLINICIAN">
            <PatientManagementPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/clinician/patients/:patientId"
        element={
          <ProtectedRoute allowedRole="CLINICIAN">
            <PatientDetailsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/clinician/alerts"
        element={
          <ProtectedRoute allowedRole="CLINICIAN">
            <AlertManagementPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/clinician/thresholds"
        element={
          <ProtectedRoute allowedRole="CLINICIAN">
            <ThresholdConfigPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/clinician/reminders"
        element={
          <ProtectedRoute allowedRole="CLINICIAN">
            <MissingDataPage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
  );
}
