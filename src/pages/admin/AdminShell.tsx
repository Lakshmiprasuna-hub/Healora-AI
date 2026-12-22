import type { ReactNode } from 'react';
import {
  Building2,
  Cpu,
  FileBarChart2,
  LayoutDashboard,
} from 'lucide-react';
import { PortalLayout, type NavItem } from '../../components/PortalLayout';

const ADMIN_NAV: NavItem[] = [
  { to: '/admin/overview', label: 'Platform Overview', icon: LayoutDashboard },
  { to: '/admin/ai-command-center', label: 'AI Command Center', icon: Cpu },
  { to: '/admin/hospitals', label: 'Hospital Management', icon: Building2 },
  { to: '/admin/reports', label: 'Daily Reports', icon: FileBarChart2 },
];

export function AdminShell({ breadcrumb, children }: { breadcrumb: string; children: ReactNode }) {
  return (
    <PortalLayout portalLabel="Admin Portal" breadcrumb={breadcrumb} navItems={ADMIN_NAV}>
      {children}
    </PortalLayout>
  );
}
