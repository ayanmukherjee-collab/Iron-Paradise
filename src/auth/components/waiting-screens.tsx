// Home screens for accounts with nothing to open yet: a guest waiting to be
// linked to a membership, or an account the owner switched off. They stand
// alone, with no navigation around them (see the /app layout).
import type { ReactNode } from "react";
import { signOut } from "@/auth/sign-in-actions";
import { LogoMark } from "@/components/brand/logo-mark";
import { NavIconSvg } from "@/components/nav/nav-icons";
import Link from "@/components/ui/link";
import { Dial } from "@/components/ui/viz";

/**
 * The frame for screens shown with no navigation: the brand on top and the
 * content centred in what's left. Each screen ends with a labelled way out.
 */
function StandaloneScreen({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="flex min-h-11 items-center gap-2.5">
        <LogoMark className="h-7 w-auto" />
        <span className="display text-xl leading-none">Iron Paradise</span>
      </header>
      <div className="flex flex-1 flex-col justify-center gap-3 py-8">
        {children}
      </div>
    </>
  );
}

export function AccountSwitchedOff() {
  return (
    <StandaloneScreen>
      <section className="flex flex-col items-center card-dark px-6 py-10 text-center">
        <span className="flex size-20 items-center justify-center rounded-full bg-white/10">
          <NavIconSvg icon="power" className="size-9" />
        </span>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">
          This account is turned off
        </h1>
        <p className="mt-2 text-sm text-white/60">
          Ask at the front desk if you think this is a mistake.
        </p>
      </section>
      {/* Signed in with the wrong account? A plain way out. */}
      <form action={signOut}>
        <button type="submit" className="btn-chip min-h-12 w-full">
          Sign out
        </button>
      </form>
    </StandaloneScreen>
  );
}

const waitingSteps = [
  { label: "Signed in", state: "done" },
  { label: "Gym links you", state: "now" },
  { label: "You're in", state: "next" },
] as const;

export function WaitingForGym({ email }: { email: string | null }) {
  return (
    <StandaloneScreen>
      <section className="panel-dots flex flex-col items-center card-dark px-6 pt-10 pb-7 text-center">
        {/* One of three steps done, the next one under way. */}
        <span className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className="absolute size-28 animate-ping rounded-full bg-white/[0.06] [animation-duration:2.4s]"
          />
          <Dial
            value={1}
            max={3}
            size={128}
            stroke={8}
            tone="dark"
            label="Step 2 of 3"
          >
            <NavIconSvg icon="clock" className="size-10" />
          </Dial>
        </span>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight">
          Nearly there
        </h1>
        <p className="mt-2 text-sm text-white/60">
          Ask the front desk to link this account to your membership.
        </p>

        <ol className="mt-7 grid w-full grid-cols-3 gap-2">
          {waitingSteps.map((step) => (
            <li
              key={step.label}
              aria-current={step.state === "now" ? "step" : undefined}
              className="flex flex-col items-center gap-2"
            >
              <span
                className={`h-1.5 w-full rounded-full ${
                  step.state === "done"
                    ? "bg-white"
                    : step.state === "now"
                      ? "animate-pulse bg-white/50"
                      : "bg-white/12"
                }`}
              />
              <span
                className={`text-xs ${step.state === "next" ? "text-white/40" : "text-white/80"}`}
              >
                {step.label}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* Information, not buttons: no icon tiles, nothing that looks tappable. */}
      <ul className="list-card">
        {email && (
          <li className="list-row py-4">
            <span className="block text-sm text-muted">
              Show this at the front desk
            </span>
            <strong className="block text-lg font-semibold break-all">
              {email}
            </strong>
          </li>
        )}
        <li className="list-row py-4">
          <span className="block font-medium">
            Or tap the link the gym sends you
          </span>
          <span className="block text-sm text-muted">
            It comes on WhatsApp and links this account to your membership.
          </span>
        </li>
      </ul>

      <Link href="/app" className="mt-2 btn-dark w-full">
        <NavIconSvg icon="refresh" className="size-[1.1rem]" />
        Check again
      </Link>
      {/* Signed in with the wrong Google account (family phones). */}
      <form action={signOut}>
        <button
          type="submit"
          className="mt-1 min-h-11 w-full text-sm font-medium text-muted underline underline-offset-4 hover:text-ink"
        >
          Use a different Google account
        </button>
      </form>
    </StandaloneScreen>
  );
}
