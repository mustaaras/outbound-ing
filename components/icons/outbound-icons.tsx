import type { ComponentType, SVGProps } from "react";
import { cn } from "@/lib/utils";

export type OutboundIconProps = SVGProps<SVGSVGElement> & {
  className?: string;
};

const BASE = "h-6 w-6 shrink-0";
const INK = "stroke-zinc-900 dark:stroke-zinc-100";
const INK_FILL = "fill-zinc-900/[0.06] dark:fill-white/[0.07]";
const INK_SOLID = "fill-zinc-900 dark:fill-zinc-100";
const EMERALD = "stroke-emerald-600 dark:stroke-emerald-400";
const EMERALD_FILL = "fill-emerald-500/15 dark:fill-emerald-400/15";
const EMERALD_SOLID = "fill-emerald-500 dark:fill-emerald-400";

/**
 * 01 — Sync Portfolio: stacked domain ledger cards with an architectural sync arrow.
 */
export function PortfolioSyncIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <path
        d="M5 10.5L14 6L23 10.5L14 15L5 10.5Z"
        className={cn(INK, INK_FILL)}
        strokeWidth="1.8"
        strokeLinejoin="miter"
      />
      <path
        d="M5 15.5L14 20L19 17.5"
        className={INK}
        strokeWidth="1.8"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M5 20.5L14 25L18.5 22.75"
        className={INK}
        strokeWidth="1.8"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M21.5 25V16.5M21.5 16.5L18.5 19.5M21.5 16.5L24.5 19.5"
        className={EMERALD}
        strokeWidth="2"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <rect x="25.5" y="12" width="2.5" height="2.5" className={EMERALD_SOLID} />
    </svg>
  );
}

/**
 * 02 — 8-Scope Discovery: precision radar ring with 8 perimeter ticks & emerald target lock.
 */
export function RadarScopeIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <circle cx="16" cy="16" r="10.5" className={cn(INK, INK_FILL)} strokeWidth="1.75" />
      <circle cx="16" cy="16" r="5.5" className={INK} strokeWidth="1.4" strokeOpacity="0.45" />
      <path
        d="M16 2.5V6M16 26V29.5M2.5 16H6M26 16H29.5M6.5 6.5L8.9 8.9M23.1 23.1L25.5 25.5M6.5 25.5L8.9 23.1"
        className={INK}
        strokeWidth="1.7"
        strokeLinecap="square"
      />
      <path d="M16 16L23.5 8.5" className={EMERALD} strokeWidth="2" strokeLinecap="square" />
      <rect x="22" y="6.5" width="3.5" height="3.5" className={EMERALD_SOLID} />
      <circle cx="16" cy="16" r="2" className={INK_SOLID} />
    </svg>
  );
}

/**
 * 03 — Verify Emails: crisp envelope with recessed architectural check badge.
 */
export function EnvelopeVerifyIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <path
        d="M4 8.5H27V21.5H19M14.5 21.5H4V8.5Z"
        className={cn(INK, INK_FILL)}
        strokeWidth="1.8"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M4.5 9L15.5 16.5L26.5 9"
        className={INK}
        strokeWidth="1.8"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <circle
        cx="22.5"
        cy="22"
        r="5.5"
        className={cn(EMERALD, EMERALD_FILL)}
        strokeWidth="1.8"
      />
      <path
        d="M19.8 22.1L21.7 24L25.4 20.1"
        className={EMERALD}
        strokeWidth="2"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

/**
 * 04 — AI Personalization: architectural drafting nib over tailored 1-to-1 copy lines.
 */
export function DraftPenIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <path
        d="M6 6H20L24 10V26H6V6Z"
        className={cn(INK, INK_FILL)}
        strokeWidth="1.8"
        strokeLinejoin="miter"
      />
      <path d="M10 12.5H17" className={INK} strokeWidth="1.8" strokeLinecap="square" />
      <path d="M10 17H14.5" className={INK} strokeWidth="1.8" strokeLinecap="square" />
      <path d="M10 21.5H13" className={INK} strokeWidth="1.6" strokeOpacity="0.55" strokeLinecap="square" />
      <path
        d="M16.5 23.5L24.5 15.5L27.5 18.5L19.5 26.5L15.5 27.5L16.5 23.5Z"
        className={cn(EMERALD, EMERALD_FILL)}
        strokeWidth="1.8"
        strokeLinejoin="miter"
      />
      <path d="M22.5 17.5L25.5 20.5" className={EMERALD} strokeWidth="1.6" strokeLinecap="square" />
    </svg>
  );
}

/**
 * 05 — Send & Track Replies: geometric message frame with signature outbound vector + return path.
 */
export function OutboundTrackIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <path
        d="M5 9.5H16.5M26.5 16.5V25H5V9.5"
        className={cn(INK, INK_FILL)}
        strokeWidth="1.8"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M9.5 19.5H18.5C20.4 19.5 22 18.2 22 16.5"
        className={INK}
        strokeWidth="1.6"
        strokeOpacity="0.65"
        strokeLinecap="square"
      />
      <path
        d="M12.2 16.8L9.5 19.5L12.2 22.2"
        className={INK}
        strokeWidth="1.6"
        strokeOpacity="0.65"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M19 6H26.5V13.5"
        className={EMERALD}
        strokeWidth="2.1"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M16.5 16L26 6.5"
        className={EMERALD}
        strokeWidth="2.1"
        strokeLinecap="square"
      />
    </svg>
  );
}

/**
 * Send Pacing: evenly staggered timeline ticks with randomized emerald cadence block.
 */
export function PacingCadenceIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <path d="M4 16H28" className={INK} strokeWidth="1.6" strokeOpacity="0.35" strokeLinecap="square" />
      <rect x="4" y="10" width="4" height="12" className={cn(INK, INK_FILL)} strokeWidth="1.8" />
      <rect x="13" y="7" width="4.5" height="18" className={cn(EMERALD, EMERALD_FILL)} strokeWidth="1.8" />
      <rect x="23" y="11" width="4" height="10" className={cn(INK, INK_FILL)} strokeWidth="1.8" />
      <path d="M8.5 16H12.5M18 16H22.5" className={EMERALD} strokeWidth="1.8" strokeLinecap="square" />
      <rect x="14.25" y="4" width="2" height="2" className={EMERALD_SOLID} />
    </svg>
  );
}

/**
 * Active Campaigns at Once: parallel lanes converging into one paced outbound rail.
 */
export function ParallelQueueIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <path d="M4 8.5H12.5L16.5 16" className={INK} strokeWidth="1.8" strokeLinecap="square" strokeLinejoin="miter" />
      <path d="M4 16H16.5" className={INK} strokeWidth="1.8" strokeLinecap="square" />
      <path d="M4 23.5H12.5L16.5 16" className={INK} strokeWidth="1.8" strokeLinecap="square" strokeLinejoin="miter" />
      <rect x="3.5" y="7" width="3" height="3" className={INK_SOLID} />
      <rect x="3.5" y="14.5" width="3" height="3" className={INK_SOLID} />
      <rect x="3.5" y="22" width="3" height="3" className={INK_SOLID} />
      <path d="M16.5 16H27M27 16L23.5 12.5M27 16L23.5 19.5" className={EMERALD} strokeWidth="2.1" strokeLinecap="square" strokeLinejoin="miter" />
      <circle cx="16.5" cy="16" r="2.25" className={EMERALD_SOLID} />
    </svg>
  );
}

/**
 * Mailboxes & Daily Caps: dual inbox stacks with an emerald daily cap threshold gauge.
 */
export function MailboxGaugeIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <rect x="4" y="6" width="16" height="10" className={cn(INK, INK_FILL)} strokeWidth="1.8" />
      <path d="M4.5 6.5L12 12L19.5 6.5" className={INK} strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="miter" />
      <rect x="8" y="16" width="16" height="10" className={cn(INK, INK_FILL)} strokeWidth="1.8" />
      <path d="M8.5 16.5L16 22L23.5 16.5" className={INK} strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="miter" />
      <path d="M27.5 26V11" className={INK} strokeWidth="2" strokeOpacity="0.25" strokeLinecap="square" />
      <path d="M27.5 26V14.5" className={EMERALD} strokeWidth="2.4" strokeLinecap="square" />
      <path d="M25.5 11H29.5" className={EMERALD} strokeWidth="2" strokeLinecap="square" />
    </svg>
  );
}

/**
 * Spaceship SellerHub API: geometric orbital uplink ring echoing outbound.ing mark.
 */
export function SpaceshipLinkIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <circle cx="14.5" cy="17.5" r="8.5" className={cn(INK, INK_FILL)} strokeWidth="2" />
      <ellipse
        cx="14.5"
        cy="17.5"
        rx="11"
        ry="4.2"
        transform="rotate(-32 14.5 17.5)"
        className={INK}
        strokeWidth="1.5"
        strokeOpacity="0.5"
      />
      <path
        d="M21 5.5H27V11.5M26.5 6L18.5 14"
        className={EMERALD}
        strokeWidth="2.1"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <circle cx="14.5" cy="17.5" r="2.2" className={EMERALD_SOLID} />
    </svg>
  );
}

/**
 * Afternic v3 Portfolio Sync: synchronized ledger frame with live price tag node.
 */
export function AfternicFeedIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <rect x="5" y="6" width="22" height="20" className={cn(INK, INK_FILL)} strokeWidth="1.8" />
      <path d="M5 12.5H27" className={INK} strokeWidth="1.8" strokeLinecap="square" />
      <path d="M9.5 17.5H17M9.5 21.5H14.5" className={INK} strokeWidth="1.8" strokeLinecap="square" />
      <path
        d="M20 20.5L23.2 17.3M23.2 17.3H20.2M23.2 17.3V20.3"
        className={EMERALD}
        strokeWidth="2"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <rect x="9" y="8.5" width="2.2" height="2.2" className={EMERALD_SOLID} />
      <rect x="13" y="8.5" width="2.2" height="2.2" className={INK_SOLID} />
    </svg>
  );
}

/**
 * Encrypted Mailboxes / Vault: beveled architectural shield with emerald key core.
 */
export function EncryptedVaultIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <path
        d="M16 4L26 7.8V16.2C26 22.1 21.8 25.9 16 28C10.2 25.9 6 22.1 6 16.2V7.8L16 4Z"
        className={cn(INK, INK_FILL)}
        strokeWidth="1.8"
        strokeLinejoin="miter"
      />
      <path
        d="M13 15V12.8C13 11.1 14.3 9.8 16 9.8C17.7 9.8 19 11.1 19 12.8V15"
        className={EMERALD}
        strokeWidth="1.9"
        strokeLinecap="square"
      />
      <rect
        x="11.5"
        y="15"
        width="9"
        height="7"
        className={cn(EMERALD, EMERALD_FILL)}
        strokeWidth="1.8"
      />
      <rect x="15.1" y="17.6" width="1.8" height="2.4" className={EMERALD_SOLID} />
    </svg>
  );
}

/**
 * 24/7 Autopilot Orb: open continuous orbit with signature diagonal outbound corner.
 * Included in the pool for Autopilot & future sections.
 */
export function AutopilotOrbIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <path
        d="M25.5 16A9.5 9.5 0 1 1 16 6.5"
        className={INK}
        strokeWidth="2.1"
        strokeLinecap="square"
      />
      <path
        d="M20.5 6H26.5V12M26 6.5L17.5 15"
        className={EMERALD}
        strokeWidth="2.1"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <circle cx="16" cy="16" r="2.2" className={INK_SOLID} />
    </svg>
  );
}

/**
 * Integrations Node: twin architectural API node squares linked by an emerald bridge.
 */
export function IntegrationsNodeIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <rect x="4" y="6" width="10" height="10" className={cn(INK, INK_FILL)} strokeWidth="1.8" />
      <rect x="18" y="16" width="10" height="10" className={cn(INK, INK_FILL)} strokeWidth="1.8" />
      <path d="M14 11H21V16" className={EMERALD} strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter" />
      <path d="M18 21H11V16" className={INK} strokeWidth="1.6" strokeOpacity="0.55" strokeLinecap="square" strokeLinejoin="miter" />
      <rect x="7.8" y="9.8" width="2.4" height="2.4" className={INK_SOLID} />
      <rect x="21.8" y="19.8" width="2.4" height="2.4" className={EMERALD_SOLID} />
    </svg>
  );
}

/**
 * Billing Card: architectural card outline with emerald band & corner chip block.
 */
export function BillingCardIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <rect x="4" y="7" width="24" height="18" className={cn(INK, INK_FILL)} strokeWidth="1.8" />
      <path d="M4 12.5H28" className={INK} strokeWidth="1.8" strokeLinecap="square" />
      <path d="M4 12.5H17" className={EMERALD} strokeWidth="2.2" strokeLinecap="square" />
      <rect x="8" y="17.5" width="6" height="4" className={cn(EMERALD, EMERALD_FILL)} strokeWidth="1.6" />
      <path d="M18.5 20.5H24" className={INK} strokeWidth="1.6" strokeOpacity="0.6" strokeLinecap="square" />
    </svg>
  );
}

/**
 * Admin Console: architectural split command grid with emerald control node.
 */
export function AdminConsoleIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <rect x="4" y="5" width="24" height="22" className={cn(INK, INK_FILL)} strokeWidth="1.8" />
      <path d="M4 11.5H28M13.5 11.5V27" className={INK} strokeWidth="1.6" strokeLinecap="square" />
      <rect x="7" y="7.4" width="2.2" height="2.2" className={EMERALD_SOLID} />
      <path d="M7.5 16.5H10.5M7.5 21H10.5" className={INK} strokeWidth="1.6" strokeOpacity="0.6" strokeLinecap="square" />
      <path d="M17 17H24.5M17 21.5H21.5" className={EMERALD} strokeWidth="1.8" strokeLinecap="square" />
    </svg>
  );
}

/**
 * Support Desk: crisp architectural ticket message frame with emerald reply chevron.
 */
export function SupportDeskIcon({ className, ...props }: OutboundIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(BASE, className)}
      {...props}
    >
      <path
        d="M4.5 6.5H27.5V21.5H13.5L7.5 26.5V21.5H4.5V6.5Z"
        className={cn(INK, INK_FILL)}
        strokeWidth="1.8"
        strokeLinejoin="miter"
      />
      <path
        d="M9.5 12H20.5"
        className={INK}
        strokeWidth="1.7"
        strokeLinecap="square"
      />
      <path
        d="M9.5 16.5H15.5"
        className={INK}
        strokeWidth="1.7"
        strokeOpacity="0.6"
        strokeLinecap="square"
      />
      <path
        d="M20 14L23 16.5L20 19"
        className={EMERALD}
        strokeWidth="1.9"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

export const OUTBOUND_ICON_POOL = {
  portfolioSync: PortfolioSyncIcon,
  radarScope: RadarScopeIcon,
  envelopeVerify: EnvelopeVerifyIcon,
  draftPen: DraftPenIcon,
  outboundTrack: OutboundTrackIcon,
  pacingCadence: PacingCadenceIcon,
  parallelQueue: ParallelQueueIcon,
  mailboxGauge: MailboxGaugeIcon,
  spaceshipLink: SpaceshipLinkIcon,
  afternicFeed: AfternicFeedIcon,
  encryptedVault: EncryptedVaultIcon,
  autopilotOrb: AutopilotOrbIcon,
  integrationsNode: IntegrationsNodeIcon,
  billingCard: BillingCardIcon,
  adminConsole: AdminConsoleIcon,
  supportDesk: SupportDeskIcon,
} satisfies Record<string, ComponentType<OutboundIconProps>>;

export type OutboundIconName = keyof typeof OUTBOUND_ICON_POOL;

export function OutboundIcon({
  name,
  ...props
}: OutboundIconProps & { name: OutboundIconName }) {
  const Icon = OUTBOUND_ICON_POOL[name];
  return <Icon {...props} />;
}
