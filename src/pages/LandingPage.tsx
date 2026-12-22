import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Moon, Sun } from 'lucide-react';
import { APP_CONFIG } from '../config/brand';
import { useTheme } from '../contexts/ThemeContext';

type NodeKey = 'core' | 'patient' | 'doctor' | 'hospital' | 'ai';

interface EmblemNode {
  key: NodeKey;
  label: string;
  caption: string;
  x: number;
  y: number;
  color: string;
  darkColor: string;
}

const NODES: EmblemNode[] = [
  {
    key: 'patient',
    label: 'Patients',
    caption: 'Find the right hospital & book in seconds.',
    x: 200,
    y: 44,
    color: '#0284c7',
    darkColor: '#38bdf8',
  },
  {
    key: 'doctor',
    label: 'Doctors',
    caption: 'Verified specialists connected to every slot.',
    x: 356,
    y: 200,
    color: '#0d9488',
    darkColor: '#2dd4bf',
  },
  {
    key: 'hospital',
    label: 'Hospitals',
    caption: 'Care, insurance & billing united in one flow.',
    x: 200,
    y: 356,
    color: '#059669',
    darkColor: '#34d399',
  },
  {
    key: 'ai',
    label: 'AI Care',
    caption: 'Intelligent coordination behind every step.',
    x: 44,
    y: 200,
    color: '#2563eb',
    darkColor: '#60a5fa',
  },
];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [active, setActive] = useState<NodeKey>('core');
  const [pulseCount, setPulseCount] = useState(0);

  const isDark = theme === 'dark';
  const activeNode = NODES.find((n) => n.key === active);
  const displayCaption = activeNode ? activeNode.caption : APP_CONFIG.tagline;

  const triggerPulse = () => {
    setActive('core');
    setPulseCount((c) => c + 1);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors overflow-hidden">
      {/* Minimal Top Bar */}
      <header className="h-16 px-5 sm:px-8 flex items-center justify-between">
        <Link
          to="/"
          className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap"
        >
          {APP_CONFIG.name}
        </Link>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <Link
            to="/login"
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 transition-colors whitespace-nowrap"
          >
            Login
          </Link>
        </div>
      </header>

      {/* Centered Interactive Emblem & Motto */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 pb-12 pt-2">
        <div
          className="relative w-full max-w-[380px] aspect-square select-none"
          onMouseLeave={() => setActive('core')}
        >
          <svg
            viewBox="0 0 400 400"
            className="w-full h-full overflow-visible"
            role="img"
            aria-label={`${APP_CONFIG.name} interactive logo connecting patients, doctors, hospitals, and AI`}
          >
            <defs>
              <linearGradient id="vc-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isDark ? '#38bdf8' : '#0284c7'} />
                <stop offset="50%" stopColor={isDark ? '#2dd4bf' : '#0d9488'} />
                <stop offset="100%" stopColor={isDark ? '#34d399' : '#059669'} />
              </linearGradient>
              <linearGradient id="vc-core-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0284c7" />
                <stop offset="100%" stopColor="#0d9488" />
              </linearGradient>
            </defs>

            {/* Interactive click ripple from core */}
            <AnimatePresence>
              {pulseCount > 0 && (
                <motion.circle
                  key={pulseCount}
                  cx="200"
                  cy="200"
                  r="64"
                  fill="none"
                  stroke="url(#vc-ring-grad)"
                  strokeWidth="2.5"
                  initial={{ r: 64, opacity: 0.7 }}
                  animate={{ r: 175, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
                />
              )}
            </AnimatePresence>

            {/* Soft breathing outer ring */}
            <motion.circle
              cx="200"
              cy="200"
              r="156"
              fill="none"
              stroke="url(#vc-ring-grad)"
              strokeWidth="1.5"
              strokeOpacity={active === 'core' ? 0.38 : 0.65}
              strokeDasharray="6 10"
              animate={{ rotate: 360 }}
              transition={{ duration: 60, repeat: Infinity, ease: 'linear' }}
              style={{ transformOrigin: '200px 200px' }}
            />

            {/* Subtle inner orbit */}
            <circle
              cx="200"
              cy="200"
              r="108"
              fill="none"
              stroke={isDark ? '#1e293b' : '#e2e8f0'}
              strokeWidth="1"
            />

            {/* Connection lines from Core to each orbital node */}
            {NODES.map((node) => {
              const highlighted = active === 'core' || active === node.key;
              const strokeColor = isDark ? node.darkColor : node.color;
              return (
                <g key={`line-${node.key}`}>
                  <line
                    x1="200"
                    y1="200"
                    x2={node.x}
                    y2={node.y}
                    stroke={highlighted ? strokeColor : isDark ? '#334155' : '#cbd5e1'}
                    strokeWidth={active === node.key ? 3 : 1.5}
                    strokeOpacity={highlighted ? (active === node.key ? 0.95 : 0.45) : 0.3}
                    className="transition-all duration-300"
                  />
                  {/* Traveling signal dot along the link */}
                  {highlighted && (
                    <motion.circle
                      r={active === node.key ? 4.5 : 3}
                      fill={strokeColor}
                      initial={{ cx: node.x, cy: node.y, opacity: 0 }}
                      animate={{
                        cx: [node.x, 200, node.x],
                        cy: [node.y, 200, node.y],
                        opacity: [0, 1, 0],
                      }}
                      transition={{
                        duration: active === node.key ? 1.5 : 3.2,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      }}
                    />
                  )}
                </g>
              );
            })}

            {/* Center Interactive Emblem: Heartbeat + Medical Cross */}
            <motion.g
              onClick={triggerPulse}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  triggerPulse();
                }
              }}
              role="button"
              tabIndex={0}
              aria-label="Pulse connected care logo"
              className="cursor-pointer focus:outline-none"
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 320, damping: 20 }}
              style={{ transformOrigin: '200px 200px' }}
            >
              {/* Halo */}
              <motion.circle
                cx="200"
                cy="200"
                r="72"
                fill="url(#vc-core-grad)"
                fillOpacity={isDark ? 0.14 : 0.1}
                animate={{ scale: [1, 1.06, 1] }}
                transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
                style={{ transformOrigin: '200px 200px' }}
              />
              {/* Main disk */}
              <circle
                cx="200"
                cy="200"
                r="58"
                fill="url(#vc-core-grad)"
              />
              {/* Subtle medical cross */}
              <rect x="190" y="168" width="20" height="64" rx="5" fill="#ffffff" fillOpacity="0.22" />
              <rect x="168" y="190" width="64" height="20" rx="5" fill="#ffffff" fillOpacity="0.22" />
              {/* Crisp animated heartbeat trace */}
              <motion.path
                d="M158 200 H180 L189 182 L200 220 L211 178 L220 200 H242"
                fill="none"
                stroke="#ffffff"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: [0.15, 1, 1] }}
                transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 0.8, ease: 'easeInOut' }}
              />
            </motion.g>

            {/* 4 Interactive Orbital Nodes */}
            {NODES.map((node) => {
              const isSelected = active === node.key;
              const nodeColor = isDark ? node.darkColor : node.color;
              return (
                <motion.g
                  key={node.key}
                  onMouseEnter={() => setActive(node.key)}
                  onClick={() => setActive((prev) => (prev === node.key ? 'core' : node.key))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActive((prev) => (prev === node.key ? 'core' : node.key));
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`${node.label}: ${node.caption}`}
                  className="cursor-pointer focus:outline-none"
                  whileHover={{ scale: 1.09 }}
                  whileTap={{ scale: 0.96 }}
                  style={{ transformOrigin: `${node.x}px ${node.y}px` }}
                >
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={isSelected ? 40 : 35}
                    fill={isSelected ? nodeColor : isDark ? '#0f172a' : '#ffffff'}
                    stroke={nodeColor}
                    strokeWidth={isSelected ? 2.5 : 1.75}
                    className="transition-all duration-300"
                  />
                  <text
                    x={node.x}
                    y={node.y + 4}
                    textAnchor="middle"
                    fill={isSelected ? (isDark ? '#020617' : '#ffffff') : isDark ? '#f1f5f9' : '#0f172a'}
                    fontSize="11.5"
                    fontWeight="600"
                    className="transition-colors duration-300 pointer-events-none"
                  >
                    {node.label}
                  </text>
                </motion.g>
              );
            })}
          </svg>
        </div>

        {/* Simple Brand Title & Dynamic Motto */}
        <div className="mt-2 text-center max-w-md">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            {APP_CONFIG.name}
          </h1>

          <div className="mt-3 min-h-[2.25rem] flex items-center justify-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={active}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
                className="text-sm sm:text-base font-medium text-teal-700 dark:text-teal-400"
              >
                {displayCaption}
              </motion.p>
            </AnimatePresence>
          </div>

          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Select a node or tap the pulse to explore the connection
          </p>

          <div className="mt-7 flex items-center justify-center gap-3">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800 transition-colors whitespace-nowrap"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
