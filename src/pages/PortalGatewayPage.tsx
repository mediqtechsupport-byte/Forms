import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Calculator,
  Download,
  LayoutDashboard,
  Lock,
  LogOut,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAppData } from '../contexts/DataContext';
import { canAccessRolePortal } from '../lib/api';
import { usePwaInstall } from '../components/InstallAppBanner';
import { openCookieSettings } from '../components/CookieConsentBanner';
import {
  BeveledGlassPanel,
  type BeveledGlassPalette,
} from '../components/ui/beveled-glass-panel';
import type { UserRole } from '../types/database';

interface PortalCardSpec {
  index: string;
  role: UserRole;
  title: string;
  titleParts: [string, string];
  eyebrow: string;
  mobileEyebrow: string;
  summary: string;
  mobileSummary: string;
  mobileAccessLabel: string;
  icon: typeof LayoutDashboard;
  featured?: boolean;
  accent: string;
  iconBg: string;
  iconBorder: string;
  iconColor: string;
  arrowBg: string;
  arrowBorder: string;
  arrowColor: string;
  palette: BeveledGlassPalette;
}

const PORTALS: PortalCardSpec[] = [
  {
    index: '01',
    role: 'employee',
    title: 'Employee Portal',
    titleParts: ['Employee', 'Portal'],
    eyebrow: 'Staff Self-Service',
    mobileEyebrow: 'Self-Service',
    summary:
      'File Leave, Overtime, Official Business, Cash Advance, Liquidation, Reimbursement, Purchase Request, and Request for Payment slips with drafts and e-signatures.',
    mobileSummary: 'Leave, OT, OB, Cash Advance, PR & RFP slips.',
    mobileAccessLabel: 'Staff',
    icon: LayoutDashboard,
    accent: '#a9c8f2',
    iconBg: 'linear-gradient(155deg, rgba(28, 52, 94, 0.65) 0%, rgba(10, 19, 38, 0.85) 100%)',
    iconBorder: 'rgba(169, 200, 242, 0.28)',
    iconColor: '#cfe2fc',
    arrowBg: 'rgba(10, 19, 38, 0.78)',
    arrowBorder: 'rgba(169, 200, 242, 0.30)',
    arrowColor: '#cfe2fc',
    palette: {
      backStroke: '#040812',
      rimStops: ['#e5effc', '#88aad8', '#223a66', '#cfe1f8'],
      gemStops: ['#ddeafa', '#789bc9', '#0e1f3e', '#b5cce9'],
      shellCenter: 'rgba(11, 21, 42, 0.84)',
      shellStart: 'rgba(12, 24, 46, 0.56)',
      shellMid: 'rgba(7, 13, 27, 0.84)',
      shellEnd: 'rgba(27, 48, 88, 0.60)',
      hoverGlow: 'rgba(30, 56, 102, 0.38)',
    },
  },
  {
    index: '02',
    role: 'hr',
    title: 'HR Admin',
    titleParts: ['HR', 'Admin'],
    eyebrow: 'Stage 1 · People Ops',
    mobileEyebrow: 'People Ops',
    summary:
      'Review and approve HR requests before routing to Boss, manage leave credits, send staff invitations, and export printable history archives.',
    mobileSummary: 'Stage 1 HR review, leave credits & invites.',
    mobileAccessLabel: 'HR Admin',
    icon: Users,
    accent: '#b4c7ec',
    iconBg: 'linear-gradient(155deg, rgba(31, 50, 92, 0.65) 0%, rgba(10, 18, 36, 0.85) 100%)',
    iconBorder: 'rgba(180, 199, 236, 0.28)',
    iconColor: '#d7e2f8',
    arrowBg: 'rgba(10, 18, 36, 0.78)',
    arrowBorder: 'rgba(180, 199, 236, 0.30)',
    arrowColor: '#d7e2f8',
    palette: {
      backStroke: '#040812',
      rimStops: ['#e8effc', '#91a9d6', '#243864', '#d4e0f7'],
      gemStops: ['#dfe9fa', '#809ac7', '#101f3d', '#bacbe8'],
      shellCenter: 'rgba(11, 20, 41, 0.84)',
      shellStart: 'rgba(14, 24, 46, 0.56)',
      shellMid: 'rgba(7, 13, 27, 0.84)',
      shellEnd: 'rgba(28, 46, 84, 0.60)',
      hoverGlow: 'rgba(34, 54, 98, 0.38)',
    },
  },
  {
    index: '03',
    role: 'accounting',
    title: 'Accounting Admin',
    titleParts: ['Accounting', 'Admin'],
    eyebrow: 'Stage 1 · Finance & Payroll',
    mobileEyebrow: 'Finance',
    summary:
      'Inspect BIR receipts, vendor quotes, Purchase Requests, Requests for Payment (BIR EWT), reimbursements, cash advances, and overtime payroll.',
    mobileSummary: 'Receipts, BIR EWT, PR/RFP & payroll audit.',
    mobileAccessLabel: 'Accounting',
    icon: Calculator,
    accent: '#9fc5e8',
    iconBg: 'linear-gradient(155deg, rgba(22, 50, 86, 0.65) 0%, rgba(9, 19, 36, 0.85) 100%)',
    iconBorder: 'rgba(159, 197, 232, 0.28)',
    iconColor: '#c9e2f8',
    arrowBg: 'rgba(9, 19, 36, 0.78)',
    arrowBorder: 'rgba(159, 197, 232, 0.30)',
    arrowColor: '#c9e2f8',
    palette: {
      backStroke: '#040812',
      rimStops: ['#e2eef9', '#7ea6cf', '#1f3b61', '#cbe0f5'],
      gemStops: ['#dae8f7', '#719ac4', '#0d203b', '#aecae6'],
      shellCenter: 'rgba(10, 21, 40, 0.84)',
      shellStart: 'rgba(12, 25, 46, 0.56)',
      shellMid: 'rgba(6, 13, 26, 0.84)',
      shellEnd: 'rgba(23, 47, 82, 0.60)',
      hoverGlow: 'rgba(25, 54, 94, 0.38)',
    },
  },
  {
    index: '04',
    role: 'boss',
    title: 'Boss Executive',
    titleParts: ['Boss', 'Executive'],
    eyebrow: 'Stage 2 · Final Sign-Off',
    mobileEyebrow: 'Final Sign-Off',
    summary:
      'Issue final executive digital sign-off that permanently locks records in History, manage CEO / COO & staff invitations, and archive company exports.',
    mobileSummary: 'Final CEO / COO sign-off & record lock.',
    mobileAccessLabel: 'CEO & COO',
    icon: ShieldCheck,
    featured: true,
    accent: '#d9ccb2',
    iconBg: 'linear-gradient(155deg, #efe5d2 0%, #cfc0a2 100%)',
    iconBorder: 'rgba(235, 224, 200, 0.52)',
    iconColor: '#070e1d',
    arrowBg: 'linear-gradient(155deg, #efe5d2 0%, #cbbba0 100%)',
    arrowBorder: 'rgba(235, 224, 200, 0.52)',
    arrowColor: '#070e1d',
    palette: {
      backStroke: '#040812',
      rimStops: ['#f2ece0', '#b8b0a0', '#243a62', '#e4dac7'],
      gemStops: ['#ebe4d6', '#9ba3b4', '#0f203d', '#cfc7b8'],
      shellCenter: 'rgba(11, 21, 41, 0.85)',
      shellStart: 'rgba(14, 25, 47, 0.56)',
      shellMid: 'rgba(7, 13, 26, 0.85)',
      shellEnd: 'rgba(27, 45, 79, 0.60)',
      hoverGlow: 'rgba(34, 54, 92, 0.42)',
    },
  },
];

const ROLE_LABELS: Record<UserRole, string> = {
  employee: 'Employee',
  hr: 'HR Admin',
  accounting: 'Accounting',
  boss: 'Boss Executive',
};

export function PortalGatewayPage() {
  const navigate = useNavigate();
  const { activeProfile, logoutAll } = useAppData();
  const { canInstall, triggerInstall } = usePwaInstall();

  const openPortal = (role: UserRole) => {
    if (activeProfile) {
      if (canAccessRolePortal(activeProfile.role, role)) {
        navigate(`/${role}`);
      }
      return;
    }
    navigate(`/${role}/login`);
  };

  return (
    <div
      className="relative isolate flex min-h-[100dvh] flex-col overflow-x-clip bg-[#050811] text-[#eef3fb]"
      style={{ fontFamily: 'var(--font-sans)' }}
    >
      {/* Unified Obsidian-to-Deep-Midnight-Navy Page Canvas (Matches Desktop Website Palette on Mobile & Desktop) */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        {/* Desktop Canvas */}
        <div
          className="absolute inset-0 hidden sm:block"
          style={{
            background: `
              radial-gradient(66% 62% at 94% 78%, rgba(28, 52, 96, 0.56) 0%, rgba(15, 29, 56, 0.28) 46%, transparent 78%),
              linear-gradient(142deg, #050811 0%, #070c19 52%, #0c172c 84%, #132444 100%)
            `,
          }}
        />
        {/* Mobile Canvas — Adopts the Exact Rich Obsidian-to-Royal-Navy Gradient & Luminous Depth of the Desktop Website */}
        <div
          className="absolute inset-0 sm:hidden"
          style={{
            background: `
              radial-gradient(88% 62% at 92% 78%, rgba(30, 56, 106, 0.68) 0%, rgba(18, 36, 70, 0.38) 46%, transparent 76%),
              radial-gradient(68% 46% at 86% 24%, rgba(28, 53, 98, 0.36) 0%, transparent 72%),
              radial-gradient(60% 44% at 10% 8%, rgba(5, 8, 17, 0.85) 0%, transparent 70%),
              linear-gradient(142deg, #050811 0%, #080f1f 42%, #0e1c38 74%, #1a3059 100%)
            `,
          }}
        />
        {/* Mobile Silk Refraction Waves matching Desktop's Soft Navy Optical Ribbons */}
        <svg
          className="absolute inset-0 h-full w-full opacity-80 sm:hidden"
          viewBox="0 0 600 900"
          preserveAspectRatio="xMidYMid slice"
          focusable="false"
        >
          <defs>
            <linearGradient id="hub-mob-rib-a" x1="0%" y1="12%" x2="100%" y2="88%">
              <stop offset="0%" stopColor="#13274c" stopOpacity="0" />
              <stop offset="32%" stopColor="#152c56" stopOpacity="0.52" />
              <stop offset="64%" stopColor="#2a4d8a" stopOpacity="0.56" />
              <stop offset="100%" stopColor="#2a4d8a" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="hub-mob-rib-b" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#2a4d8a" stopOpacity="0" />
              <stop offset="38%" stopColor="#2a4d8a" stopOpacity="0.40" />
              <stop offset="72%" stopColor="#13274c" stopOpacity="0.44" />
              <stop offset="100%" stopColor="#13274c" stopOpacity="0" />
            </linearGradient>
            <filter id="hub-mob-rib-blur" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="28" />
            </filter>
          </defs>
          <path
            d="M -60 720 C 120 560, 240 310, 440 375 C 540 405, 600 280, 680 175"
            fill="none"
            stroke="url(#hub-mob-rib-a)"
            strokeWidth="126"
            strokeLinecap="round"
            filter="url(#hub-mob-rib-blur)"
          />
          <path
            d="M -40 280 C 160 200, 300 540, 500 520 C 580 512, 620 640, 680 760"
            fill="none"
            stroke="url(#hub-mob-rib-b)"
            strokeWidth="96"
            strokeLinecap="round"
            filter="url(#hub-mob-rib-blur)"
          />
        </svg>
      </div>

      {/* Slim Quiet Obsidian-Navy Top Bar */}
      <header className="sticky top-0 z-20 w-full border-b border-white/[0.07] bg-[#060b16]/82 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3.5 py-2.5 sm:gap-3 sm:px-8 sm:py-4">
          <div className="flex shrink-0 items-center gap-3">
            <img
              src="./brand/mediq-logo-white.png"
              alt="MediQ Pharma"
              className="h-6 w-auto shrink-0 object-contain sm:h-8"
            />
            <span className="hidden h-5 w-px bg-white/12 sm:block" aria-hidden="true" />
            <span className="hidden text-xs font-medium text-[#9aa9c0] sm:block">
              Internal Forms &amp; Approval Workspace
            </span>
          </div>

          {activeProfile ? (
            <div className="flex items-center gap-2 sm:gap-2.5">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-[#eef3fb]">{activeProfile.full_name}</p>
                <p className="text-[11px] text-[#8495af]">{ROLE_LABELS[activeProfile.role]}</p>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/${activeProfile.role}`)}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-b from-[#25457d] to-[#12264a] px-3.5 py-2 text-xs font-semibold text-[#f1f6fe] transition hover:brightness-110"
              >
                Open Workspace
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void logoutAll()}
                aria-label="Sign out"
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-white/12 bg-[#0c162b] px-3 py-2 text-xs font-semibold text-[#9fb0c9] transition hover:border-[#a9c8f2]/45 hover:text-[#eef3fb]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : canInstall ? (
            <button
              type="button"
              onClick={() => void triggerInstall()}
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-white/12 bg-[#0c162b]/90 px-3 py-1.5 text-[11px] font-semibold text-[#eef3fb] transition hover:border-[#a9c8f2]/45 hover:bg-[#142545]"
            >
              <Download className="h-3.5 w-3.5 text-[#a9c8f2]" />
              Install App
            </button>
          ) : null}
        </div>
      </header>

      {/* Main Centered Workspace Selector (Open Canvas on Mobile, Framed Obsidian-to-Navy Backing Card on Desktop) */}
      <main className="mx-auto flex w-full max-w-[1160px] flex-1 flex-col justify-center px-3.5 py-3 sm:px-8 sm:py-8">
        <div className="relative w-full sm:rounded-[30px] sm:border sm:border-[#9abceb]/20 sm:p-7 sm:shadow-[0_36px_96px_-24px_rgba(0,0,0,0.90),inset_0_1px_0_rgba(205,224,250,0.28)] lg:px-10 lg:py-8">
          {/* Desktop-Only Clipped Inner Obsidian-to-Deep-Navy Backing Surface & Luminous Silk Ribbons */}
          <div
            className="pointer-events-none absolute inset-0 hidden overflow-hidden rounded-[inherit] sm:block"
            aria-hidden="true"
            style={{
              background:
                'linear-gradient(138deg, #060a14 0%, #091122 48%, #101f3d 78%, #1a3059 100%)',
            }}
          >
            <div
              className="absolute inset-0"
              style={{
                background: `
                  radial-gradient(66% 64% at 92% 78%, rgba(28, 53, 98, 0.58), transparent 72%),
                  radial-gradient(50% 46% at 14% 12%, rgba(5, 8, 17, 0.72), transparent 72%),
                  radial-gradient(48% 46% at 74% 32%, rgba(18, 36, 70, 0.36), transparent 70%)
                `,
              }}
            />
            <svg
              className="absolute inset-0 h-full w-full opacity-75"
              viewBox="0 0 1200 760"
              preserveAspectRatio="xMidYMid slice"
              focusable="false"
            >
              <defs>
                <linearGradient id="hub-card-rib-a" x1="0%" y1="12%" x2="100%" y2="88%">
                  <stop offset="0%" stopColor="#13274c" stopOpacity="0" />
                  <stop offset="32%" stopColor="#13274c" stopOpacity="0.48" />
                  <stop offset="62%" stopColor="#2a4d8a" stopOpacity="0.54" />
                  <stop offset="100%" stopColor="#2a4d8a" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="hub-card-rib-b" x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#2a4d8a" stopOpacity="0" />
                  <stop offset="38%" stopColor="#2a4d8a" stopOpacity="0.38" />
                  <stop offset="72%" stopColor="#13274c" stopOpacity="0.44" />
                  <stop offset="100%" stopColor="#13274c" stopOpacity="0" />
                </linearGradient>
                <filter id="hub-card-rib-blur" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="28" />
                </filter>
              </defs>
              <path
                d="M -100 620 C 190 470, 410 190, 740 265 C 960 315, 1100 175, 1320 85"
                fill="none"
                stroke="url(#hub-card-rib-a)"
                strokeWidth="126"
                strokeLinecap="round"
                filter="url(#hub-card-rib-blur)"
              />
              <path
                d="M -60 210 C 270 110, 500 460, 840 420 C 1030 398, 1130 545, 1300 650"
                fill="none"
                stroke="url(#hub-card-rib-b)"
                strokeWidth="96"
                strokeLinecap="round"
                filter="url(#hub-card-rib-blur)"
              />
            </svg>
            {/* Subtle Top Specular Hairline */}
            <div
              className="absolute inset-x-0 top-0 h-px"
              style={{
                background:
                  'linear-gradient(90deg, transparent 6%, rgba(205, 224, 250, 0.30) 50%, transparent 94%)',
              }}
            />
          </div>

          <div className="relative z-10">
            {/* Rounded Midnight-Navy Gradient Hero Card (Compact Single-Screen Fit on Mobile, Expansive on Desktop) */}
            <section
              className="relative mb-3 overflow-hidden rounded-[18px] border border-[#9abceb]/20 px-4 py-3.5 text-[#f3f6fc] shadow-[0_20px_50px_-24px_rgba(0,0,0,0.82)] sm:mb-6 sm:rounded-[26px] sm:px-8 sm:py-7"
              style={{
                background:
                  'radial-gradient(88% 120% at 94% 18%, rgba(38, 69, 124, 0.42), transparent 60%), linear-gradient(142deg, #0b162c 0%, #091326 54%, #132547 100%)',
                boxShadow:
                  '0 20px 50px -24px rgba(0, 0, 0, 0.82), inset 0 1px 0 rgba(205, 224, 250, 0.22)',
              }}
            >
              <div className="relative z-10 max-w-2xl">
                <p className="text-[9.5px] font-bold tracking-[0.16em] text-[#a9c8f2] uppercase sm:text-[11px]">
                  Paperless Operations
                </p>
                <h1 className="mt-1 text-[21px] font-semibold leading-[1.12] tracking-[-0.03em] text-[#f3f6fc] sm:mt-2 sm:text-[34px] lg:text-[36px]">
                  Select your MediQ workspace.
                </h1>
                <p className="mt-1.5 text-[12px] leading-[1.48] text-[#98a9c2] sm:mt-2 sm:text-[14.5px] sm:leading-relaxed">
                  Sign in to your assigned portal below. Every form follows sequential approval and
                  is permanently archived once signed by Executive leadership.
                </p>
              </div>
            </section>

            {/* 2x2 Floating Beveled Crystal-Glass Portal Cards on BOTH Mobile & Desktop (Zero Scroll on Mobile) */}
            <div className="grid grid-cols-2 gap-2.5 sm:gap-5">
              {PORTALS.map((portal) => {
                const Icon = portal.icon;
                const isUnlocked = Boolean(
                  activeProfile && canAccessRolePortal(activeProfile.role, portal.role)
                );
                const isLockedByOtherSession = Boolean(activeProfile && !isUnlocked);
                const isExecutive = Boolean(portal.featured);

                return (
                  <BeveledGlassPanel
                    key={portal.role}
                    as="button"
                    palette={portal.palette}
                    cutSize={36}
                    tiltStrength={0.34}
                    glareStrength={0.78}
                    disabled={isLockedByOtherSession}
                    onClick={() => openPortal(portal.role)}
                    className="h-full"
                    contentClassName="flex h-full flex-col justify-between px-3.5 py-3.5 sm:px-7 sm:py-6"
                  >
                    <div>
                      {/* Top Row: Mobile places Icon + Arrow on row 1, Desktop places Icon + Eyebrow/Title + Arrow */}
                      <div className="flex items-start justify-between gap-2 sm:gap-3">
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span
                            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border transition-transform duration-200 group-hover:scale-105 sm:h-11 sm:w-11 sm:rounded-xl"
                            style={
                              isLockedByOtherSession
                                ? {
                                    background: 'rgba(12, 22, 42, 0.72)',
                                    borderColor: 'rgba(255, 255, 255, 0.08)',
                                    color: '#61728e',
                                  }
                                : {
                                    background: portal.iconBg,
                                    borderColor: portal.iconBorder,
                                    color: portal.iconColor,
                                  }
                            }
                          >
                            <Icon className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={1.9} />
                          </span>
                          {/* Desktop-only inline eyebrow + title */}
                          <div className="hidden min-w-0 sm:block">
                            <p
                              className="truncate text-[10.5px] font-bold tracking-[0.11em] uppercase"
                              style={{
                                color: isLockedByOtherSession ? '#6f819c' : portal.accent,
                              }}
                            >
                              {portal.index} · {portal.eyebrow}
                            </p>
                            <h2 className="mt-0.5 text-[20px] font-semibold tracking-[-0.025em] text-[#f3f6fc]">
                              {portal.titleParts[0]}{' '}
                              <span
                                style={{
                                  color: isLockedByOtherSession ? '#8798b2' : portal.accent,
                                }}
                              >
                                {portal.titleParts[1]}
                              </span>
                            </h2>
                          </div>
                        </div>

                        <span
                          className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border transition-transform duration-200 sm:h-9 sm:w-9 ${
                            isLockedByOtherSession ? '' : 'group-hover:rotate-45'
                          }`}
                          style={
                            isLockedByOtherSession
                              ? {
                                  borderColor: 'rgba(255, 255, 255, 0.08)',
                                  background: 'rgba(8, 15, 30, 0.65)',
                                  color: '#61728e',
                                }
                              : {
                                  borderColor: portal.arrowBorder,
                                  background: portal.arrowBg,
                                  color: portal.arrowColor,
                                }
                          }
                        >
                          {isLockedByOtherSession ? (
                            <Lock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                          )}
                        </span>
                      </div>

                      {/* Mobile-only compact stacked eyebrow + title */}
                      <div className="mt-2.5 sm:hidden">
                        <p
                          className="truncate text-[8.5px] font-bold tracking-[0.10em] uppercase"
                          style={{
                            color: isLockedByOtherSession ? '#6f819c' : portal.accent,
                          }}
                        >
                          {portal.index} · {portal.mobileEyebrow}
                        </p>
                        <h2 className="mt-0.5 text-[14.5px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#f3f6fc]">
                          {portal.titleParts[0]}{' '}
                          <span
                            style={{
                              color: isLockedByOtherSession ? '#8798b2' : portal.accent,
                            }}
                          >
                            {portal.titleParts[1]}
                          </span>
                        </h2>
                      </div>

                      {/* Compact 2-line summary on Mobile, Full summary on Desktop */}
                      <p className="mt-1.5 line-clamp-2 text-[10.5px] leading-[1.38] text-[#9eb0c8] sm:hidden">
                        {portal.mobileSummary}
                      </p>
                      <p className="mt-3.5 hidden text-[13.5px] leading-relaxed text-[#9eb0c8] sm:block">
                        {portal.summary}
                      </p>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-white/10 pt-2 text-[10.5px] font-semibold sm:mt-5 sm:flex-wrap sm:gap-2 sm:pt-3.5 sm:text-xs">
                      <span
                        className="truncate"
                        style={{
                          color: isLockedByOtherSession ? '#7889a3' : portal.accent,
                        }}
                      >
                        <span className="sm:hidden">
                          {isUnlocked ? 'Open' : isLockedByOtherSession ? 'Locked' : 'Sign in'}
                        </span>
                        <span className="hidden sm:inline">
                          {isUnlocked
                            ? 'Continue to active session'
                            : isLockedByOtherSession
                              ? 'Sign out to switch roles'
                              : `Sign in to ${portal.title}`}
                        </span>
                      </span>
                      <span className="shrink-0 text-[9.5px] font-medium text-[#7f91ab] sm:text-[11px]">
                        <span className="sm:hidden">
                          {isUnlocked
                            ? 'Active'
                            : isLockedByOtherSession
                              ? 'Restricted'
                              : portal.mobileAccessLabel}
                        </span>
                        <span className="hidden sm:inline">
                          {isUnlocked
                            ? 'Active'
                            : isLockedByOtherSession
                              ? 'Restricted'
                              : isExecutive
                                ? 'CEO & COO Access'
                                : 'Authorized email'}
                        </span>
                      </span>
                    </div>
                  </BeveledGlassPanel>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      {/* Quiet Footer (Compact Single-Screen Fit on Mobile) */}
      <footer className="border-t border-white/[0.07] bg-[#050811]/72 px-4 py-2.5 text-[10.5px] text-[#8495af] backdrop-blur-sm sm:px-8 sm:pt-4 sm:pb-6 sm:text-[11.5px]">
        <div className="mx-auto flex max-w-6xl flex-row flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-center sm:justify-start sm:gap-3 sm:text-left">
          <button
            type="button"
            onClick={openCookieSettings}
            className="cursor-pointer font-medium text-[#a9c8f2] underline decoration-[#2c4673] underline-offset-2 transition hover:text-[#eef3fb]"
          >
            Cookie &amp; Privacy Settings
          </button>
          <span className="text-[#2c4673]" aria-hidden="true">
            ·
          </span>
          <span>
            <span className="sm:hidden">MediQ Pharma · Authorized Portal</span>
            <span className="hidden sm:inline">
              MediQ Pharma &amp; Medical Supplies Distribution · Authorized Staff Portal
            </span>
          </span>
        </div>
      </footer>
    </div>
  );
}
