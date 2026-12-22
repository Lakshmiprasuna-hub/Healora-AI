import type { ReactNode } from 'react';
import {
  Bell,
  CalendarDays,
  MessageSquare,
  Receipt,
  Search,
  UserCheck,
} from 'lucide-react';
import { PortalLayout, type NavItem } from '../../components/PortalLayout';

const PATIENT_NAV: NavItem[] = [
  { to: '/patient/register', label: 'My Profile', icon: UserCheck },
  { to: '/patient/find-hospital', label: 'Find a Hospital', icon: Search },
  { to: '/patient/appointments', label: 'Appointments', icon: CalendarDays },
  { to: '/patient/billing', label: 'Billing & Invoices', icon: Receipt },
  { to: '/patient/assistant', label: 'AI Assistant', icon: MessageSquare },
  { to: '/patient/notifications', label: 'Notifications', icon: Bell },
];

export function PatientShell({ breadcrumb, children }: { breadcrumb: string; children: ReactNode }) {
  return (
    <PortalLayout portalLabel="Patient Portal" breadcrumb={breadcrumb} navItems={PATIENT_NAV}>
      {children}
    </PortalLayout>
  );
}
