import { motion } from 'framer-motion';
import { Building2, CalendarCheck, Cpu, ShieldCheck, Stethoscope, UserRound } from 'lucide-react';

const NODES = [
  {
    id: 'patients',
    label: 'Patients',
    sub: 'Find care & book slots',
    icon: UserRound,
    pos: 'top-4 left-4',
    accent: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/70',
  },
  {
    id: 'doctors',
    label: 'Doctors',
    sub: 'Review & queue care',
    icon: Stethoscope,
    pos: 'top-4 right-4',
    accent: 'text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/70',
  },
  {
    id: 'hospitals',
    label: 'Hospitals',
    sub: 'Facilities & insurance',
    icon: Building2,
    pos: 'bottom-4 left-4',
    accent: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70',
  },
  {
    id: 'admins',
    label: 'Administrators',
    sub: 'Reports & governance',
    icon: ShieldCheck,
    pos: 'bottom-4 right-4',
    accent: 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800',
  },
];

export function LandingEcosystem() {
  return (
    <div className="relative w-full min-h-[340px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 overflow-hidden">
      {/* Subtle architectural connecting SVG lines */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        viewBox="0 0 600 340"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <motion.path
          d="M 140 70 Q 220 120 300 170"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-sky-300 dark:text-sky-800"
          strokeDasharray="5 5"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 0.9 }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
        />
        <motion.path
          d="M 460 70 Q 380 120 300 170"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-teal-300 dark:text-teal-800"
          strokeDasharray="5 5"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 0.9 }}
          transition={{ duration: 1.4, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
        />
        <motion.path
          d="M 140 270 Q 220 220 300 170"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-emerald-300 dark:text-emerald-800"
          strokeDasharray="5 5"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 0.9 }}
          transition={{ duration: 1.4, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
        />
        <motion.path
          d="M 460 270 Q 380 220 300 170"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className="text-slate-300 dark:text-slate-700"
          strokeDasharray="5 5"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 0.9 }}
          transition={{ duration: 1.4, delay: 0.45, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>

      {/* Center Orchestrator Hub */}
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex flex-col items-center justify-center min-h-[292px]"
      >
        <div className="w-full grid grid-cols-2 gap-4 sm:gap-12 mb-6 sm:mb-8">
          {NODES.slice(0, 2).map((node, idx) => {
            const Icon = node.icon;
            return (
              <motion.div
                key={node.id}
                initial={{ y: 12, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.1 + idx * 0.1, duration: 0.5 }}
                className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                <div className={`p-2 rounded-lg shrink-0 ${node.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{node.label}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{node.sub}</div>
                </div>
              </motion.div>
            );
          })}
        </div>

        <motion.div
          animate={{ y: [0, -4, 0] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
          className="px-6 py-4 rounded-xl bg-slate-900 dark:bg-sky-700 text-white text-center shadow-sm"
        >
          <div className="flex items-center justify-center gap-2 text-sm font-semibold">
            <Cpu className="w-4 h-4" />
            <span>Central AI Orchestrator</span>
          </div>
          <div className="mt-1 text-xs text-slate-300 dark:text-sky-100">
            12 specialized administrative agents
          </div>
        </motion.div>

        <div className="w-full grid grid-cols-2 gap-4 sm:gap-12 mt-6 sm:mt-8">
          {NODES.slice(2).map((node, idx) => {
            const Icon = node.icon;
            return (
              <motion.div
                key={node.id}
                initial={{ y: -12, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.3 + idx * 0.1, duration: 0.5 }}
                className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                <div className={`p-2 rounded-lg shrink-0 ${node.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{node.label}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{node.sub}</div>
                </div>
              </motion.div>
            );
          })}
        </div>

        <div className="mt-5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <CalendarCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
          <span>Registration · Navigation · Booking · Insurance · Billing · Reporting</span>
        </div>
      </motion.div>
    </div>
  );
}
