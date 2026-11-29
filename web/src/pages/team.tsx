// Mirrors src/app/app/team/page.tsx.
import { TeamRow } from "@/auth/components/team-row";
import { isStaff, roleLabels } from "@/auth/permissions";
import { assignableRoles } from "@/auth/roles";
import { ActionForm } from "@/components/ui/action-form";
import { Disclosure } from "@/components/ui/disclosure";
import { inputBase } from "@/components/ui/field";
import { changeRole } from "../actions/team";
import { useViewer } from "../auth/viewer";
import { listTeam, type TeamMember } from "../data/team";
import { Loaded, useLoad, useTitle } from "../data/use-load";

const staffRoles = ["trainer", "manager", "owner"] as const;

export function TeamPage() {
  useTitle("Team");
  const state = useLoad(() => listTeam(), [], "team");
  return (
    <section className="space-y-4">
      <header className="page-header">
        <h1 className="page-title">Team</h1>
      </header>
      <div className="max-w-3xl">
        <Loaded state={state}>
          {(people) => <TeamView people={people} />}
        </Loaded>
      </div>
    </section>
  );
}

function TeamView({ people }: { people: TeamMember[] }) {
  const viewer = useViewer();
  // Only people who run the gym. Members are managed from their own page;
  // guests wait on the Guests page until someone gives them a role.
  const staff = people.filter((person) => isStaff(person.role));
  const signedInGuests = people.filter(
    (person) => person.role === "guest" && person.isActive,
  );

  return (
    <div className="space-y-4">
      <Disclosure
        title="Add staff"
        summary={
          signedInGuests.length === 0
            ? undefined
            : `${signedInGuests.length} waiting`
        }
        icon="plus"
      >
        {signedInGuests.length === 0 ? (
          <p className="text-center text-sm text-muted">
            Nobody waiting · they sign in with Google first
          </p>
        ) : (
          <ul className="list-card">
            {signedInGuests.map((person) => (
              <li key={person.id} className="list-row py-4">
                <p className="truncate font-medium">
                  {person.fullName || "No name yet"}
                </p>
                <p className="truncate text-sm text-muted">{person.email}</p>
                {/* No role is picked to start with, so a stray tap can't
                    give anyone access. */}
                <ActionForm
                  action={changeRole}
                  submitLabel="Make staff"
                  success="Done"
                  variant="outline-dark"
                  className="mt-3 flex items-start gap-2 [&_button]:px-4 [&>div]:mt-0"
                >
                  <input type="hidden" name="profileId" value={person.id} />
                  <label className="sr-only" htmlFor={`role-${person.id}`}>
                    Role for {person.fullName || person.email}
                  </label>
                  <select
                    id={`role-${person.id}`}
                    name="role"
                    defaultValue=""
                    required
                    className={`${inputBase} min-w-0 flex-1 px-3!`}
                  >
                    <option value="" disabled>
                      Pick a role
                    </option>
                    {staffRoles.map((role) => (
                      <option key={role} value={role}>
                        {roleLabels[role]}
                      </option>
                    ))}
                  </select>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </Disclosure>

      <ul className="list-card">
        {staff.map((person) => (
          <TeamRow
            key={person.id}
            person={person}
            assignableRoles={assignableRoles}
            isSelf={person.id === viewer.userId}
          />
        ))}
      </ul>
    </div>
  );
}
