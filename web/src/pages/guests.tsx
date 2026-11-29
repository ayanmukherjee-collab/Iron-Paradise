// Mirrors src/app/app/guests/page.tsx.
import { useState } from "react";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { ActionForm } from "@/components/ui/action-form";
import { rowBodyClass, rowSummaryClass } from "@/components/ui/setting-row";
import { Checkbox, Field, inputClass } from "@/components/ui/field";
import { Tabs } from "@/components/ui/tabs";
import { formatDateTime, formatShortDate, todayAtGym } from "@/lib/dates";
import { MemberPicker } from "@/members/components/member-picker";
import { NewMembershipFields } from "@/members/components/new-membership-fields";
import { convertGuest, linkGuest } from "../actions/members";
import { listUnclaimedMembers, listWaitingGuests } from "../data/members";
import { Loaded, useLoad, useTitle } from "../data/use-load";

type GuestsData = {
  guests: Awaited<ReturnType<typeof listWaitingGuests>>;
  unclaimed: Awaited<ReturnType<typeof listUnclaimedMembers>>;
};

export function GuestsPage() {
  useTitle("Guests");
  const state = useLoad(
    async (): Promise<GuestsData> => {
      const [guests, unclaimed] = await Promise.all([
        listWaitingGuests(),
        listUnclaimedMembers(),
      ]);
      return { guests, unclaimed };
    },
    [],
    "guests",
  );
  return (
    <section>
      <header className="page-header">
        <h1 className="page-title">Guests</h1>
        <p className="mt-1 text-sm text-muted">
          People who signed in with Google. Link each to their membership.
        </p>
      </header>
      <div className="mt-5 max-w-3xl">
        <Loaded state={state}>{(data) => <GuestsView {...data} />}</Loaded>
      </div>
    </section>
  );
}

/**
 * Links this guest's account to a member who is already on the books. The
 * button names the member picked, so the save can't go to the wrong one
 * unnoticed.
 */
function LinkGuestForm({
  guestId,
  members,
}: {
  guestId: string;
  members: GuestsData["unclaimed"];
}) {
  const [memberId, setMemberId] = useState<string | null>(null);
  const picked = members.find((member) => member.id === memberId);
  return (
    <ActionForm
      action={linkGuest}
      submitLabel={picked ? `Link to ${picked.memberCode}` : "Link account"}
      pendingLabel="Linking…"
      success="Linked."
    >
      <input type="hidden" name="profileId" value={guestId} />
      <MemberPicker members={members} value={memberId} onChange={setMemberId} />
    </ActionForm>
  );
}

function GuestsView({ guests, unclaimed }: GuestsData) {
  const today = todayAtGym();

  if (guests.length === 0) {
    return (
      <p className="rounded-card bg-white p-6 text-center text-muted shadow-card">
        Nobody waiting. When someone signs in with Google, they appear here.
      </p>
    );
  }

  return (
    <ul className="list-card">
      {guests.map((guest) => {
        const name = guest.fullName || guest.email || "Guest";
        const signedIn = `signed in ${formatShortDate(todayAtGym(guest.createdAt), today)}`;
        return (
          <li key={guest.id} className="list-row">
            {/* Folded until tapped: who signed in, and when. The form
                inside belongs to this account. */}
            <details name="guest-row" className="group -mx-5 sm:-mx-6">
              <summary className={rowSummaryClass}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {guest.fullName || "No name on the account"}
                  </span>
                  <span
                    className="block truncate text-sm text-muted"
                    title={`Signed in ${formatDateTime(guest.createdAt)}`}
                  >
                    {guest.email ? `${guest.email} · ${signedIn}` : signedIn}
                  </span>
                </span>
                <NavIconSvg
                  icon="chevronDown"
                  className="size-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180"
                />
              </summary>

              <div className={rowBodyClass}>
                <Tabs
                  label={`What to do with ${name}`}
                  tabs={[
                    {
                      id: "existing",
                      label: "Already a member",
                      content: (
                        <LinkGuestForm guestId={guest.id} members={unclaimed} />
                      ),
                    },
                    {
                      id: "new",
                      label: "New member",
                      content: (
                        <ActionForm
                          action={convertGuest}
                          submitLabel="Add and link"
                          pendingLabel="Adding…"
                          className="space-y-4"
                        >
                          <input
                            type="hidden"
                            name="profileId"
                            value={guest.id}
                          />
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Full name">
                              <input
                                name="fullName"
                                required
                                maxLength={120}
                                defaultValue={guest.fullName ?? ""}
                                autoComplete="off"
                                className={inputClass}
                              />
                            </Field>
                            <Field label="Mobile number">
                              <input
                                name="phone"
                                type="tel"
                                inputMode="tel"
                                required
                                className={inputClass}
                              />
                            </Field>
                          </div>
                          <NewMembershipFields today={today} />
                          <Checkbox
                            name="reminderConsent"
                            label="Payment reminders"
                            defaultChecked
                          />
                        </ActionForm>
                      ),
                    },
                  ]}
                />
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
