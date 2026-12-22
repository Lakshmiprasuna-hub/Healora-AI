import type { ReactNode } from 'react';
import {
  BarChart3,
  Bell,
  CalendarClock,
  MessageSquare,
  ReceiptText,
  UserCog,
} from 'lucide-react';
import { PortalLayout, type NavItem } from '../../components/PortalLayout';

const DOCTOR_NAV: NavItem[] = [
  { to: '/doctor/register', label: 'Doctor Profile', icon: UserCog },
  { to: '/doctor/appointments', label: 'Patient Appointments', icon: CalendarClock },
  { to: '/doctor/billing-insurance', label: 'Billing & Insurance', icon: ReceiptText },
  { to: '/doctor/assistant', label: 'AI Assistant', icon: MessageSquare },
  { to: '/doctor/notifications', label: 'Notifications', icon: Bell },
  { to: '/doctor/analytics', label: 'Analytics', icon: BarChart3 },
];

export function DoctorShell({ breadcrumb, children }: { breadcrumb: string; children: ReactNode }) {
  return (
    <PortalLayout portalLabel="Doctor Portal" breadcrumb={breadcrumb} navItems={DOCTOR_NAV}>
      {children}
    </PortalLayout>
  );
}
