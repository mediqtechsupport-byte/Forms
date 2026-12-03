import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calculator,
  LayoutDashboard,
  Mail,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { supabase } from '../lib/supabase';
import {
  clearFailedLogins,
  getLoginLockoutSeconds,
  recordFailedLogin,
} from '../lib/security';
import {
  VesperGlassAuth,
  type AuthRequest,
  type VesperGlassPalette,
} from '../components/ui/vesper-glass-auth';
import type { UserRole } from '../types/database';

interface PortalThemeConfig {
  index: string;
  shortLabel: string;
  title: string;
  titleParts: [string, string];
  panelHeadline: string;
  panelNote: string;
  signinSubtitle: string;
  emailPlaceholder: string;
  stagePosition: 0 | 1 | 2;
  icon: typeof LayoutDashboard;
  /** Unified Obsidian-to-Deep-Midnight-Navy scene backdrop & card optics. */
  scene: {
    baseBg: string;
    cardBg: string;
    cardBorder: string;
    cardTopGlint: string;
    radialPrimary: string;
    radialSecondary: string;
    ribbonGlowA: string;
    ribbonGlowB: string;
    ribbonStroke: string;
    badgeBorder: string;
    badgeBg: string;
    badgeText: string;
    stepActiveBg: string;
    stepActiveText: string;
  };
  palette: VesperGlassPalette;
}

const PORTAL_META: Record<UserRole, PortalThemeConfig> = {
  employee: {
    index: '01',
    shortLabel: 'Employee',
    title: 'Employee Portal',
    titleParts: ['Employee', 'Portal'],
    panelHeadline: 'Submit signed forms from anywhere.',
    panelNote:
      'File Leave, Overtime, Official Business, Cash Advance, Liquidation, Reimbursement, Purchase Request, and Request for Payment slips with live status tracking.',
    signinSubtitle: 'Enter your authorized MediQ employee credentials to continue.',
    emailPlaceholder: 'you@mediqvision.net',
    stagePosition: 0,
    icon: LayoutDashboard,
    scene: {
      baseBg: '#050811',
      cardBg: 'linear-gradient(138deg, #060a14 0%, #091122 48%, #101f3d 78%, #1a3059 100%)',
      cardBorder: 'rgba(154, 188, 235, 0.19)',
      cardTopGlint: 'rgba(205, 224, 250, 0.28)',
      radialPrimary: 'rgba(28, 53, 98, 0.56)',
      radialSecondary: 'rgba(18, 36, 70, 0.34)',
      ribbonGlowA: '#13274c',
      ribbonGlowB: '#2a4d8a',
      ribbonStroke: '#a9c8f2',
      badgeBorder: 'rgba(169, 200, 242, 0.26)',
      badgeBg: 'rgba(15, 29, 56, 0.68)',
      badgeText: '#b5d0f5',
      stepActiveBg: '#a9c8f2',
      stepActiveText: '#060c1a',
    },
    palette: {
      accent: '#a9c8f2',
      accentBright: '#e2eeff',
      backStroke: '#040812',
      rimStops: ['#e6f0fc', '#87a8d6', '#213a66', '#cfe0f7'],
      gemStops: ['#dde9fa', '#789bc9', '#0e1f3e', '#b4cae8'],
      shellCenter: 'rgba(11, 21, 42, 0.85)',
      shellStart: 'rgba(13, 25, 48, 0.56)',
      shellMid: 'rgba(7, 13, 27, 0.85)',
      shellEnd: 'rgba(27, 48, 88, 0.60)',
      focusBorder: '#98bce9',
      focusHalo: 'rgba(152, 188, 233, 0.22)',
      buttonGradient:
        'linear-gradient(165deg, #edf4fe 0%, #cadcf5 34%, #9cb8df 70%, #bfd3ef 100%)',
      buttonBorder: '#d7e6fb',
      buttonText: '#070f20',
      buttonShadow:
        'inset 0 1px 1px rgba(255,255,255,0.85), inset 0 -2px 3px rgba(17,37,72,0.28), 0 8px 22px rgba(3,7,18,0.58)',
      flareGlow: 'rgba(169, 200, 242, 0.70)',
      checkBg: '#a9c8f2',
      checkStroke: '#060c1a',
    },
  },
  hr: {
    index: '02',
    shortLabel: 'HR Admin',
    title: 'HR Admin Portal',
    titleParts: ['HR Admin', 'Portal'],
    panelHeadline: 'People operations & Stage 1 review.',
    panelNote:
      'Review Leave, Overtime, Official Business, and HR requests first before routing to Boss Executive sign-off. Manage staff invitations and leave credits.',
    signinSubtitle: 'Enter your authorized HR Admin email and password to continue.',
    emailPlaceholder: 'hr@mediqvision.net',
    stagePosition: 1,
    icon: Users,
    scene: {
      baseBg: '#050811',
      cardBg: 'linear-gradient(138deg, #060a15 0%, #091124 48%, #122040 78%, #1c315c 100%)',
      cardBorder: 'rgba(166, 189, 232, 0.19)',
      cardTopGlint: 'rgba(212, 224, 248, 0.28)',
      radialPrimary: 'rgba(31, 52, 98, 0.56)',
      radialSecondary: 'rgba(20, 35, 70, 0.34)',
      ribbonGlowA: '#15274e',
      ribbonGlowB: '#2e4b87',
      ribbonStroke: '#b4c7ec',
      badgeBorder: 'rgba(180, 199, 236, 0.26)',
      badgeBg: 'rgba(16, 28, 56, 0.68)',
      badgeText: '#c1d1f2',
      stepActiveBg: '#b4c7ec',
      stepActiveText: '#060c1a',
    },
    palette: {
      accent: '#b4c7ec',
      accentBright: '#e6eeff',
      backStroke: '#040812',
      rimStops: ['#e8effc', '#90a8d5', '#243864', '#d4e0f7'],
      gemStops: ['#dfe9fa', '#7f99c7', '#101f3d', '#b9cae8'],
      shellCenter: 'rgba(11, 20, 41, 0.85)',
      shellStart: 'rgba(14, 24, 46, 0.56)',
      shellMid: 'rgba(7, 13, 27, 0.85)',
      shellEnd: 'rgba(28, 46, 84, 0.60)',
      focusBorder: '#a2b9e6',
      focusHalo: 'rgba(162, 185, 230, 0.22)',
      buttonGradient:
        'linear-gradient(165deg, #eff3fe 0%, #cedaf5 34%, #a2b6df 70%, #c4d2ef 100%)',
      buttonBorder: '#dce5fb',
      buttonText: '#070f20',
      buttonShadow:
        'inset 0 1px 1px rgba(255,255,255,0.85), inset 0 -2px 3px rgba(20,36,72,0.28), 0 8px 22px rgba(3,7,18,0.58)',
      flareGlow: 'rgba(180, 199, 236, 0.70)',
      checkBg: '#b4c7ec',
      checkStroke: '#060c1a',
    },
  },
  accounting: {
    index: '03',
    shortLabel: 'Accounting',
    title: 'Accounting Admin',
    titleParts: ['Accounting', 'Admin'],
    panelHeadline: 'Receipts, claims & BIR tax checks.',
    panelNote:
      'Audit Purchase Requests, Requests for Payment (BIR VAT & EWT), Reimbursements, Cash Advances, Liquidations, and Overtime payroll before Executive sign-off.',
    signinSubtitle: 'Enter your authorized Accounting Admin credentials to continue.',
    emailPlaceholder: 'accounting@mediqvision.net',
    stagePosition: 1,
    icon: Calculator,
    scene: {
      baseBg: '#050811',
      cardBg: 'linear-gradient(138deg, #050a14 0%, #081222 48%, #0f213c 78%, #173156 100%)',
      cardBorder: 'rgba(148, 186, 224, 0.19)',
      cardTopGlint: 'rgba(198, 222, 246, 0.28)',
      radialPrimary: 'rgba(24, 52, 92, 0.56)',
      radialSecondary: 'rgba(16, 36, 66, 0.34)',
      ribbonGlowA: '#112748',
      ribbonGlowB: '#254c80',
      ribbonStroke: '#9fc5e8',
      badgeBorder: 'rgba(159, 197, 232, 0.26)',
      badgeBg: 'rgba(13, 29, 54, 0.68)',
      badgeText: '#b4d4f0',
      stepActiveBg: '#9fc5e8',
      stepActiveText: '#050c18',
    },
    palette: {
      accent: '#9fc5e8',
      accentBright: '#dfeffc',
      backStroke: '#040812',
      rimStops: ['#e3effa', '#7fa6cf', '#1f3b61', '#cbe0f5'],
      gemStops: ['#dae8f7', '#719ac4', '#0d203b', '#aecae6'],
      shellCenter: 'rgba(10, 21, 40, 0.85)',
      shellStart: 'rgba(12, 25, 46, 0.56)',
      shellMid: 'rgba(6, 13, 26, 0.85)',
      shellEnd: 'rgba(23, 47, 82, 0.60)',
      focusBorder: '#8fbbe2',
      focusHalo: 'rgba(143, 187, 226, 0.22)',
      buttonGradient:
        'linear-gradient(165deg, #ebf4fc 0%, #c5ddf2 34%, #95b8da 70%, #bad4ec 100%)',
      buttonBorder: '#d2e6f7',
      buttonText: '#060f1e',
      buttonShadow:
        'inset 0 1px 1px rgba(255,255,255,0.85), inset 0 -2px 3px rgba(15,38,68,0.28), 0 8px 22px rgba(3,7,18,0.58)',
      flareGlow: 'rgba(159, 197, 232, 0.70)',
      checkBg: '#9fc5e8',
      checkStroke: '#050c18',
    },
  },
  boss: {
    index: '04',
    shortLabel: 'Boss Executive',
    title: 'Boss Executive',
    titleParts: ['Boss', 'Executive'],
    panelHeadline: 'Final executive sign-off & archive.',
    panelNote:
      'Issue final CEO / COO digital approvals on HR- and Accounting-cleared forms. Every Boss sign-off permanently locks the official slip in History.',
    signinSubtitle: 'Enter your authorized CEO or COO executive credentials to continue.',
    emailPlaceholder: 'executive@mediqvision.net',
    stagePosition: 2,
    icon: ShieldCheck,
    scene: {
      baseBg: '#050811',
      cardBg: 'linear-gradient(138deg, #060a14 0%, #091122 48%, #101f3b 78%, #192d52 100%)',
      cardBorder: 'rgba(217, 204, 178, 0.22)',
      cardTopGlint: 'rgba(236, 227, 207, 0.30)',
      radialPrimary: 'rgba(27, 50, 92, 0.58)',
      radialSecondary: 'rgba(18, 34, 66, 0.36)',
      ribbonGlowA: '#132648',
      ribbonGlowB: '#2b497c',
      ribbonStroke: '#d9ccb2',
      badgeBorder: 'rgba(217, 204, 178, 0.28)',
      badgeBg: 'rgba(15, 28, 52, 0.70)',
      badgeText: '#e0d4bc',
      stepActiveBg: '#d9ccb2',
      stepActiveText: '#060c1a',
    },
    palette: {
      accent: '#d9ccb2',
      accentBright: '#f4eee2',
      backStroke: '#040812',
      rimStops: ['#f2ece0', '#b8b0a0', '#243a62', '#e4dac7'],
      gemStops: ['#ebe4d6', '#9ba3b4', '#0f203d', '#cfc7b8'],
      shellCenter: 'rgba(11, 21, 41, 0.86)',
      shellStart: 'rgba(14, 25, 47, 0.56)',
      shellMid: 'rgba(7, 13, 26, 0.86)',
      shellEnd: 'rgba(27, 45, 79, 0.60)',
      focusBorder: '#cfc1a4',
      focusHalo: 'rgba(217, 204, 178, 0.22)',
      buttonGradient:
        'linear-gradient(165deg, #f7f1e5 0%, #e1d5bd 34%, #c2b294 70%, #d8cab0 100%)',
      buttonBorder: '#ebe1cd',
      buttonText: '#070e1d',
      buttonShadow:
        'inset 0 1px 1px rgba(255,252,245,0.86), inset 0 -2px 3px rgba(56,46,28,0.26), 0 8px 22px rgba(3,7,18,0.60)',
      flareGlow: 'rgba(217, 204, 178, 0.72)',
      checkBg: '#d9ccb2',
      checkStroke: '#060c1a',
    },
  },
};

export function AuthPage({ portal }: { portal: UserRole }) {
  const navigate = useNavigate();
  const { signInForPortal } = useAuth();
  const { toast } = useToast();

  const cfg = PORTAL_META[portal];
  const Icon = cfg.icon;

  const handleAuthSubmit = async (request: AuthRequest): Promise<string | void> => {
    if (request.mode === 'signin') {
      const lockoutSec = getLoginLockoutSeconds(portal);
      if (lockoutSec > 0) {
        const msg = `Too many sign-in attempts. Please wait ${lockoutSec}s before trying again.`;
        toast('Temporarily locked', msg, 'error');
        throw new Error(msg);
      }

      try {
        const result = await signInForPortal(request.email, request.password, portal);
        clearFailedLogins(portal);
        if (result.requiresMfa) {
          toast('2FA verification required', 'Enter the 6-digit code from your authenticator app.', 'info');
        } else {
          toast('Signed in', `Welcome to ${cfg.title}.`);
        }
        navigate(`/${portal}`, { replace: true });
        return '';
      } catch (err) {
        const throttle = recordFailedLogin(portal);
        const baseMsg =
          err instanceof Error
            ? err.message
            : 'Please check your email and password and try again.';
        const rawMsg =
          throttle.lockedSeconds > 0
            ? `Too many failed attempts. Sign-in paused for ${throttle.lockedSeconds}s.`
            : baseMsg;
        toast('Sign in failed', rawMsg, 'error');
        throw new Error(rawMsg);
      }
    }

    if (request.mode === 'reset') {
      const redirectTo =
        typeof window !== 'undefined'
          ? `${window.location.origin}${window.location.pathname}`
          : undefined;
      const { error } = await supabase.auth.resetPasswordForEmail(request.email, {
        redirectTo,
      });
      if (error) {
        toast('Reset failed', error.message, 'error');
        throw new Error(error.message);
      }
      toast('Reset link sent', `Check ${request.email} for your password reset email.`);
      return `Password reset link sent to ${request.email}. Please check your inbox or spam folder.`;
    }
  };

  const workflowStages = [
    {
      step: '01',
      shortLabel: 'Submit',
      label: 'Employee Submission',
      active: cfg.stagePosition === 0,
    },
    {
      step: '02',
      shortLabel: portal === 'accounting' ? 'Accounting' : 'HR / Acct',
      label:
        portal === 'accounting'
          ? 'Accounting Verification'
          : 'HR / Accounting Review',
      active: cfg.stagePosition === 1,
    },
    {
      step: '03',
      shortLabel: 'Boss Lock',
      label: 'Boss Sign-Off & Lock',
      active: cfg.stagePosition === 2,
    },
  ];

  return (
    <div
      className="relative isolate flex min-h-[100dvh] flex-col overflow-x-clip text-[#eef3fb]"
      style={{
        backgroundColor: cfg.scene.baseBg,
        fontFamily: 'var(--font-sans)',
      }}
    >
      {/* Unified Obsidian-to-Deep-Midnight-Navy Page Canvas (Consistent Color Palette on Mobile & Desktop) */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0 hidden transition-all duration-500 lg:block"
          style={{
            background: `
              radial-gradient(66% 62% at 94% 78%, rgba(28, 52, 96, 0.56) 0%, rgba(15, 29, 56, 0.28) 46%, transparent 78%),
              linear-gradient(142deg, #050811 0%, #070c19 52%, #0c172c 84%, #132444 100%)
            `,
          }}
        />
        <div
          className="absolute inset-0 transition-all duration-500 lg:hidden"
          style={{
            background: `
              radial-gradient(88% 62% at 92% 78%, ${cfg.scene.radialPrimary}, transparent 76%),
              radial-gradient(66% 46% at 84% 24%, ${cfg.scene.radialSecondary}, transparent 72%),
              linear-gradient(142deg, #050811 0%, #080f1f 42%, #0e1c38 74%, #1a3059 100%)
            `,
          }}
        />
        <svg
          className="absolute inset-0 h-full w-full opacity-75 lg:hidden"
          viewBox="0 0 600 900"
          preserveAspectRatio="xMidYMid slice"
          focusable="false"
        >
          <defs>
            <linearGradient id={`mq-mob-rib-a-${portal}`} x1="0%" y1="12%" x2="100%" y2="88%">
              <stop offset="0%" stopColor={cfg.scene.ribbonGlowA} stopOpacity="0" />
              <stop offset="32%" stopColor={cfg.scene.ribbonGlowA} stopOpacity="0.50" />
              <stop offset="64%" stopColor={cfg.scene.ribbonGlowB} stopOpacity="0.54" />
              <stop offset="100%" stopColor={cfg.scene.ribbonGlowB} stopOpacity="0" />
            </linearGradient>
            <filter id={`mq-mob-rib-blur-${portal}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="28" />
            </filter>
          </defs>
          <path
            d="M -60 720 C 120 560, 240 310, 440 375 C 540 405, 600 280, 680 175"
            fill="none"
            stroke={`url(#mq-mob-rib-a-${portal})`}
            strokeWidth="126"
            strokeLinecap="round"
            filter={`url(#mq-mob-rib-blur-${portal})`}
          />
        </svg>
      </div>

      {/* Slim Quiet Top Bar — Matches Portal Hub Seamlessly */}
      <header className="sticky top-0 z-20 w-full border-b border-white/[0.07] bg-[#060b16]/82 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8 sm:py-4">
          <Link to="/" className="flex shrink-0 items-center gap-3">
            <img
              src="./brand/mediq-logo-white.png"
              alt="MediQ Pharma"
              className="h-6 w-auto shrink-0 object-contain sm:h-8"
            />
            <span className="hidden h-5 w-px bg-white/12 sm:block" aria-hidden="true" />
            <span className="hidden text-xs font-medium text-[#9aa9c0] sm:block">
              Internal Forms &amp; Approval Workspace
            </span>
          </Link>

          <Link
            to="/"
            className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-full border border-white/12 bg-[#0c162b]/90 px-3.5 py-1.5 text-xs font-semibold text-[#c9daf4] transition hover:border-[#a9c8f2]/45 hover:text-[#f3f6fc]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Workspaces
          </Link>
        </div>
      </header>

      {/* Main Centered Auth Stage (Clean Centered Card on Mobile, Framed Two-Column Backing Card on Desktop) */}
      <main className="mx-auto flex w-full max-w-[1100px] flex-1 items-center justify-center px-4 py-6 sm:px-8 lg:pt-8 lg:pb-24">
        <div className="relative w-full lg:rounded-[30px] lg:border lg:border-[#9abceb]/20 lg:px-11 lg:py-9 lg:shadow-[0_36px_96px_-24px_rgba(0,0,0,0.90),inset_0_1px_0_rgba(205,224,250,0.28)]">
          {/* Desktop-Only Clipped Inner Obsidian-to-Navy Gradient Surface & Subtle Deep-Navy Silk Ribbons */}
          <div
            className="pointer-events-none absolute inset-0 hidden overflow-hidden rounded-[inherit] lg:block"
            aria-hidden="true"
            style={{ background: cfg.scene.cardBg }}
          >
            <div
              className="absolute inset-0 transition-all duration-500"
              style={{
                background: `
                  radial-gradient(66% 64% at 92% 76%, ${cfg.scene.radialPrimary}, transparent 72%),
                  radial-gradient(50% 46% at 14% 12%, rgba(5, 8, 17, 0.72), transparent 72%),
                  radial-gradient(48% 46% at 74% 34%, ${cfg.scene.radialSecondary}, transparent 70%)
                `,
              }}
            />
            <svg
              className="absolute inset-0 h-full w-full opacity-75"
              viewBox="0 0 1200 720"
              preserveAspectRatio="xMidYMid slice"
              focusable="false"
            >
              <defs>
                <linearGradient id={`mq-rib-a-${portal}`} x1="0%" y1="12%" x2="100%" y2="88%">
                  <stop offset="0%" stopColor={cfg.scene.ribbonGlowA} stopOpacity="0" />
                  <stop offset="32%" stopColor={cfg.scene.ribbonGlowA} stopOpacity="0.48" />
                  <stop offset="62%" stopColor={cfg.scene.ribbonGlowB} stopOpacity="0.52" />
                  <stop offset="100%" stopColor={cfg.scene.ribbonGlowB} stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`mq-rib-b-${portal}`} x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor={cfg.scene.ribbonGlowB} stopOpacity="0" />
                  <stop offset="38%" stopColor={cfg.scene.ribbonGlowB} stopOpacity="0.38" />
                  <stop offset="72%" stopColor={cfg.scene.ribbonGlowA} stopOpacity="0.42" />
                  <stop offset="100%" stopColor={cfg.scene.ribbonGlowA} stopOpacity="0" />
                </linearGradient>
                <filter id={`mq-rib-blur-${portal}`} x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="28" />
                </filter>
              </defs>
              <path
                d="M -100 580 C 180 450, 380 185, 700 250 C 930 295, 1080 160, 1320 75"
                fill="none"
                stroke={`url(#mq-rib-a-${portal})`}
                strokeWidth="122"
                strokeLinecap="round"
                filter={`url(#mq-rib-blur-${portal})`}
              />
              <path
                d="M -60 190 C 260 100, 480 440, 810 395 C 1010 368, 1120 510, 1300 610"
                fill="none"
                stroke={`url(#mq-rib-b-${portal})`}
                strokeWidth="94"
                strokeLinecap="round"
                filter={`url(#mq-rib-blur-${portal})`}
              />
            </svg>
            <div
              className="absolute inset-x-0 top-0 h-px"
              style={{
                background: `linear-gradient(90deg, transparent 6%, ${cfg.scene.cardTopGlint} 50%, transparent 94%)`,
              }}
            />
          </div>

          <div className="relative z-10 grid w-full items-center gap-7 lg:grid-cols-12 lg:gap-10">
            {/* Left Editorial Portal Panel (Desktop Only — Hidden on Mobile for Clean Centered Card) */}
            <aside className="hidden lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
              <div>
                <div
                  className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[10.5px] font-bold tracking-[0.13em] uppercase"
                  style={{
                    borderColor: cfg.scene.badgeBorder,
                    backgroundColor: cfg.scene.badgeBg,
                    color: cfg.scene.badgeText,
                  }}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>
                    {cfg.index} · {cfg.title}
                  </span>
                </div>

                <h1 className="mt-4 text-[25px] font-semibold leading-[1.1] tracking-[-0.03em] text-[#f3f6fc] sm:text-[32px] lg:mt-5 lg:text-[36px]">
                  {cfg.panelHeadline}
                </h1>

                <p className="mt-3 hidden text-[13.5px] leading-[1.65] text-[#98a9c2] sm:block lg:max-w-[380px]">
                  {cfg.panelNote}
                </p>

                {/* Minimalist MediQ Approval Chain Indicator */}
                <div className="mt-5 rounded-2xl border border-white/[0.08] bg-[#060c19]/75 p-4 backdrop-blur-md lg:mt-7 lg:p-5">
                  <p className="text-[10px] font-bold tracking-[0.13em] text-[#7c8fa9] uppercase">
                    MediQ Approval Chain
                  </p>
                  <ol className="mt-3 grid grid-cols-3 gap-2 lg:mt-4 lg:grid-cols-1 lg:gap-0 lg:space-y-3">
                    {workflowStages.map((s) => (
                      <li
                        key={s.step}
                        className={`flex items-center gap-2 text-[11px] leading-tight lg:gap-3 lg:text-[12.5px] ${
                          s.active ? 'font-semibold text-[#f3f6fc]' : 'text-[#8092ad]'
                        }`}
                      >
                        <span
                          className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[9.5px] font-bold lg:h-6 lg:w-6 lg:text-[10.5px]"
                          style={
                            s.active
                              ? {
                                  backgroundColor: cfg.scene.stepActiveBg,
                                  color: cfg.scene.stepActiveText,
                                }
                              : {
                                  border: '1px solid rgba(255,255,255,0.16)',
                                  color: '#96a8c2',
                                }
                          }
                        >
                          {s.step}
                        </span>
                        <span className="lg:hidden">{s.shortLabel}</span>
                        <span className="hidden lg:inline">{s.label}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="mt-8 hidden items-center justify-between border-t border-white/[0.08] pt-4 text-[11px] text-[#7486a1] lg:flex">
                <span>MediQ Pharma · Role-Isolated Digital Forms</span>
                <span>TLS · RA 10173</span>
              </div>
            </aside>

            {/* Right Centerpiece: 3D Pointer-Tilting Beveled Crystal Glass Auth Card */}
            <div className="flex w-full justify-center lg:col-span-7 lg:justify-end">
              <VesperGlassAuth
                key={portal}
                tiltStrength={0.62}
                glareStrength={0.78}
                brandLabel={`${cfg.index} · ${cfg.shortLabel}`}
                brandIcon={<Icon />}
                signinTitle={cfg.titleParts}
                signinSubtitle={cfg.signinSubtitle}
                resetTitle={['Reset', 'Password']}
                resetSubtitle={`Enter your authorized ${cfg.shortLabel} email to receive a password reset link.`}
                actionLabel={`Sign In to ${cfg.shortLabel}`}
                emailPlaceholder={cfg.emailPlaceholder}
                allowSignup={false}
                showSocials={false}
                palette={cfg.palette}
                onSubmit={handleAuthSubmit}
                footerNote={
                  <div className="flex items-start gap-2.5">
                    <Mail
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      style={{ color: cfg.palette.accent }}
                    />
                    <span>
                      {portal === 'boss'
                        ? 'Executive accounts (CEO & COO) sign in separately with their own email and saved E-Signature.'
                        : 'Invite-only access. Ask Boss Executive or HR Admin to invite your email, then click Accept in your inbox.'}
                    </span>
                  </div>
                }
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
