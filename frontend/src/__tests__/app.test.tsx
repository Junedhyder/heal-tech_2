import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LandingPage } from '../pages/LandingPage';
import { LoginPage } from '../pages/LoginPage';
import { MeasurementEntryPage } from '../pages/patient/MeasurementEntryPage';
import { PatientManagementPage } from '../pages/clinician/PatientManagementPage';
import { PatientDashboard } from '../pages/patient/PatientDashboard';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

beforeEach(() => {
  mockFetch.mockReset();
  localStorage.clear();
  mockFetch.mockResolvedValue({
    ok: false,
    status: 401,
    json: async () => ({ success: false, error: { message: 'Unauthenticated' } }),
  });
});

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <LanguageProvider>
        <AuthProvider>{ui}</AuthProvider>
      </LanguageProvider>
    </MemoryRouter>
  );
}

describe('CareTrack Frontend Interactions', () => {
  it('renders the landing page with required branding, heading, and disclaimer', () => {
    render(
      <MemoryRouter>
        <LanguageProvider>
          <LandingPage />
        </LanguageProvider>
      </MemoryRouter>
    );

    expect(screen.getByText(/Better Monitoring\./i)).toBeInTheDocument();
    expect(screen.getByText(/More Connected Care\./i)).toBeInTheDocument();
    expect(screen.getByText(/Launch Interactive Demo/i)).toBeInTheDocument();
    expect(screen.getByText(/does not diagnose diseases/i)).toBeInTheDocument();
  });

  it('prefills synthetic demo credentials when clicking Demo Patient and Demo Clinician buttons', async () => {
    renderWithProviders(<LoginPage />);

    fireEvent.click(screen.getByRole('button', { name: /Demo Patient/i }));
    const emailInput = screen.getByLabelText(/Email Address/i) as HTMLInputElement;
    await waitFor(() => {
      expect(emailInput.value).toBe('patient.demo@caretrack.local');
    });

    fireEvent.click(screen.getByRole('button', { name: /Demo Clinician/i }));
    await waitFor(() => {
      expect(emailInput.value).toBe('clinician.demo@caretrack.local');
    });
  });

  it('switches UI language between English and Telugu and persists preference in localStorage', async () => {
    const first = renderWithProviders(<LoginPage />);

    expect(screen.getByText(/Sign in to CareTrack/i)).toBeInTheDocument();

    const teButtons = screen.getAllByRole('button', { name: 'తెలుగు' });
    fireEvent.click(teButtons[0]);

    await waitFor(() => {
      expect(screen.getByText(/CareTrack లో సైన్ ఇన్ చేయండి/i)).toBeInTheDocument();
      expect(localStorage.getItem('caretrack_language')).toBe('te');
    });

    // Unmount and remount to simulate page refresh persistence
    first.unmount();
    renderWithProviders(<LoginPage />);

    await waitFor(() => {
      expect(screen.getByText(/CareTrack లో సైన్ ఇన్ చేయండి/i)).toBeInTheDocument();
    });
  });

  it('submits a measurement form to backend API and displays alert creation feedback', async () => {
    mockFetch.mockImplementation(async (url: string, opts?: RequestInit) => {
      if (url.endsWith('/auth/me')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              user: {
                id: 'u1',
                email: 'patient.demo@caretrack.local',
                fullName: 'Aarav Sharma',
                role: 'PATIENT',
                isDemo: true,
                patientProfile: { id: 'p1', patientCode: 'CT-PT-1001' },
                clinicianProfile: null,
              },
            },
          }),
        };
      }
      if (url.endsWith('/devices')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: { devices: [] } }),
        };
      }
      if (url.endsWith('/patient/measurements') && opts?.method === 'POST') {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            success: true,
            data: {
              measurements: [{ id: 'm1' }, { id: 'm2' }],
              alertsCreated: [{ id: 'a1' }],
              confirmationRequested: true,
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
    });

    renderWithProviders(<MeasurementEntryPage />);

    fireEvent.change(screen.getByLabelText(/Systolic \(mmHg\)/i), { target: { value: '148' } });
    fireEvent.change(screen.getByLabelText(/Diastolic \(mmHg\)/i), { target: { value: '94' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Measurement/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Threshold alert\(s\) generated/i);
    });
  });

  it('searches registered patients and assigns an unassigned patient in Clinician Patient Management', async () => {
    let assignedList: any[] = [];

    mockFetch.mockImplementation(async (url: string, opts?: RequestInit) => {
      if (url.endsWith('/auth/me')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              user: {
                id: 'c1',
                email: 'clinician.demo@caretrack.local',
                fullName: 'Dr. Maya Patel',
                role: 'CLINICIAN',
                isDemo: true,
                patientProfile: null,
                clinicianProfile: { id: 'cp1', specialty: 'Cardiology' },
              },
            },
          }),
        };
      }
      if (url.includes('/clinician/patients/search')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              patients: [
                {
                  id: 'pat-kavya',
                  patientCode: 'CT-PT-1005',
                  fullName: 'Kavya Singh',
                  email: 'kavya.singh@caretrack.local',
                  phone: '+1-555-0205',
                  isDemo: true,
                  primaryCondition: 'Hypertension',
                  isAssigned: false,
                  hasInactiveAssignment: false,
                },
              ],
            },
          }),
        };
      }
      if (url.endsWith('/clinician/patients/assign') && opts?.method === 'POST') {
        assignedList = [
          {
            id: 'pat-kavya',
            patientCode: 'CT-PT-1005',
            fullName: 'Kavya Singh',
            email: 'kavya.singh@caretrack.local',
            isDemo: true,
            primaryCondition: 'Hypertension',
            lastReadingAt: null,
            lastReadingSummary: null,
            lastReadingSource: null,
            pendingAlertCount: 0,
            overdueCount: 0,
            latestStatus: 'NO_DATA',
          },
        ];
        return {
          ok: true,
          status: 201,
          json: async () => ({
            success: true,
            data: { reactivated: false, assignment: { id: 'a1' } },
          }),
        };
      }
      if (url.includes('/clinician/patients')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ success: true, data: { patients: assignedList } }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
    });

    renderWithProviders(<PatientManagementPage />);

    await waitFor(() => {
      expect(screen.getByText(/No assigned patients found/i)).toBeInTheDocument();
    });

    const openBtns = screen.getAllByRole('button', { name: /Find & Assign Patient/i });
    fireEvent.click(openBtns[0]);

    const searchInput = screen.getByPlaceholderText(/Enter patient name, email, or patient ID/i);
    fireEvent.change(searchInput, { target: { value: 'Kavya' } });
    fireEvent.click(screen.getByRole('button', { name: /Search Patients/i }));

    await waitFor(() => {
      expect(screen.getByText('Kavya Singh')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Assign Patient$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Already Assigned/i)).toBeInTheDocument();
    });
  });

  it('displays PatientDashboard updates, Missing/Overdue breakdown, and accurate Assigned Care Team status', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/me')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              user: {
                id: 'u1',
                email: 'patient.demo@caretrack.local',
                fullName: 'Aarav Sharma',
                role: 'PATIENT',
                isDemo: true,
                patientProfile: { id: 'p1', patientCode: 'CT-PT-1001' },
                clinicianProfile: null,
              },
            },
          }),
        };
      }
      if (url.endsWith('/patient/dashboard')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              profile: {
                id: 'p1',
                patientCode: 'CT-PT-1001',
                primaryCondition: 'Hypertension',
                user: { fullName: 'Aarav Sharma', email: 'patient.demo@caretrack.local' },
                assignments: [
                  {
                    isPrimary: true,
                    clinician: {
                      id: 'c1',
                      specialty: 'Cardiology & Chronic Care',
                      department: 'Remote Monitoring Unit',
                      user: { fullName: 'Dr. Maya Patel', email: 'clinician.demo@caretrack.local' },
                    },
                  },
                ],
              },
              latestOverall: {
                id: 'm1',
                type: 'WEIGHT',
                value: 76.4,
                unit: 'kg',
                measuredAt: new Date().toISOString(),
                sourceType: 'MANUAL',
                status: 'SUBMITTED',
                isAbnormal: false,
              },
              latestByType: {},
              recentMeasurements: [
                {
                  id: 'm1',
                  type: 'WEIGHT',
                  value: 76.4,
                  unit: 'kg',
                  measuredAt: new Date().toISOString(),
                  sourceType: 'MANUAL',
                  status: 'SUBMITTED',
                  isAbnormal: false,
                },
              ],
              pendingConfirmationsCount: 0,
              pendingConfirmations: [],
              missingCount: 1,
              overdueCount: 1,
              pendingDueCount: 0,
              missingOrOverdueCount: 2,
              reminders: [
                {
                  id: 'r1',
                  measurementType: 'OXYGEN_SATURATION',
                  expectedFrequencyHours: 48,
                  dueAt: new Date().toISOString(),
                  status: 'OVERDUE',
                  lastMeasurementAt: null,
                  reminderAttempts: 1,
                  assignedByClinician: {
                    id: 'c1',
                    specialty: 'Cardiology & Chronic Care',
                    user: { fullName: 'Dr. Maya Patel' },
                  },
                  message: 'No SpO2 measurement submitted yet.',
                  dataState: { code: 'NO_MEASUREMENT', label: 'No measurement submitted' },
                },
                {
                  id: 'r2',
                  measurementType: 'WEIGHT',
                  expectedFrequencyHours: 72,
                  dueAt: new Date().toISOString(),
                  status: 'OVERDUE',
                  lastMeasurementAt: new Date(Date.now() - 100 * 3600 * 1000).toISOString(),
                  reminderAttempts: 0,
                  message: 'Weight reading is overdue.',
                  dataState: { code: 'OVERDUE', label: 'Overdue measurement' },
                },
              ],
              recentAlerts: [],
              recentFollowUpNotes: [
                {
                  id: 'n1',
                  category: 'FOLLOW_UP',
                  content: 'Please record your morning readings.',
                  createdAt: new Date().toISOString(),
                  clinician: { user: { fullName: 'Dr. Maya Patel' } },
                },
              ],
              notifications: [
                {
                  id: 'notif-read-1',
                  type: 'REMINDER_FIRST',
                  title: 'Reminder: SpO2 reading due',
                  message: 'Your scheduled reading is due.',
                  isRead: true,
                  acknowledgedAt: new Date().toISOString(),
                  createdAt: new Date().toISOString(),
                },
              ],
              emailMode: 'demo',
              recentEmailLogs: [],
            },
          }),
        };
      }
      if (url.includes('/patient/trends')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              granularity: 'daily',
              range: { from: new Date().toISOString(), to: new Date().toISOString() },
              totalReadings: 0,
              thresholds: [],
              series: {
                bloodPressure: [],
                bloodGlucose: [],
                heartRate: [],
                weight: [],
                oxygenSaturation: [],
              },
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
    });

    renderWithProviders(<PatientDashboard />);

    await waitFor(() => {
      expect(screen.getByText('Dr. Maya Patel')).toBeInTheDocument();
      expect(screen.getByText(/Cardiology & Chronic Care/i)).toBeInTheDocument();
      expect(screen.getByText('Missing: 1')).toBeInTheDocument();
      expect(screen.getByText('Overdue: 1')).toBeInTheDocument();
      expect(screen.getByText('Please record your morning readings.')).toBeInTheDocument();
      expect(screen.getByText('Reminder: SpO2 reading due')).toBeInTheDocument();
      expect(screen.getByText('76.4 kg')).toBeInTheDocument();
      expect(screen.getByText(/Assigned by: Dr\. Maya Patel/i)).toBeInTheDocument();
    });
  });
});
