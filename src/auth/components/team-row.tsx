"use client";

import { useState } from "react";
import { roleLabels } from "@/auth/permissions";
import { changeRole, setAccountActive } from "@/auth/team-actions";
import type { AssignableRole, TeamMember } from "@/auth/team-queries";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { ActionForm } from "@/components/ui/action-form";
import { Field, inputClass } from "@/components/ui/field";
import { rowBodyClass, rowSummaryClass } from "@/components/ui/setting-row";

// "Guest" on a staff row means taking their access away, so say that.
const roleOptionLabel = (role: AssignableRole) =>
  role === "guest" ? "Guest (no access)" : roleLabels[role];

/**
 * One person on the team: their name over "Role · email". Tapping the row
 * opens the role form and, under it, a labelled button to switch their
 * access off (or back on). A save folds the row again. Your own row
 * doesn't open: nobody changes their own access.
 */
export function TeamRow({
  person,
  assignableRoles,
  isSelf,
}: {
  person: TeamMember;
  assignableRoles: readonly AssignableRole[];
  isSelf: boolean;
}) {
  const [open, setOpen] = useState(false);
  const detail = [
    roleLabels[person.role],
    person.isActive ? null : "switched off",
    person.email,
  ]
    .filter(Boolean)
    .join(" · ");
  const title = (
    <span className="min-w-0 flex-1">
      <span className="block truncate font-medium">
        {person.fullName || "No name yet"}
        {isSelf && (
          <span className="ml-2 text-sm font-normal text-muted">(you)</span>
        )}
      </span>
      <span className="block truncate text-sm text-muted">{detail}</span>
    </span>
  );

  if (isSelf) {
    return (
      <li className="list-row">
        <div className="-mx-5 flex min-h-16 items-center gap-3 px-5 py-3 sm:-mx-6 sm:px-6">
          {title}
        </div>
      </li>
    );
  }

  return (
    <li className="list-row">
      <div className="-mx-5 sm:-mx-6">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`manage-${person.id}`}
          onClick={() => setOpen((value) => !value)}
          className={`${rowSummaryClass} w-full text-left`}
        >
          {title}
          <NavIconSvg
            icon="chevronDown"
            className={`size-5 shrink-0 text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </button>

        {open && (
          <div id={`manage-${person.id}`} className={rowBodyClass}>
            <ActionForm
              action={changeRole}
              submitLabel="Save"
              className="max-w-lg space-y-4"
              onSaved={() => setOpen(false)}
            >
              <input type="hidden" name="profileId" value={person.id} />
              <Field label="Role">
                <select
                  name="role"
                  defaultValue={person.role}
                  className={inputClass}
                >
                  {assignableRoles.map((role) => (
                    <option key={role} value={role}>
                      {roleOptionLabel(role)}
                    </option>
                  ))}
                </select>
              </Field>
            </ActionForm>
            <ActionForm
              action={setAccountActive}
              submitLabel={
                person.isActive ? "Switch off access" : "Switch access back on"
              }
              pendingLabel={
                person.isActive ? "Switching off…" : "Switching on…"
              }
              variant="outline-dark"
              className="mt-5 max-w-lg border-t border-line pt-5 [&_button]:w-full [&>div]:mt-0"
              onSaved={() => setOpen(false)}
            >
              <input type="hidden" name="profileId" value={person.id} />
              <input
                type="hidden"
                name="active"
                value={person.isActive ? "false" : "true"}
              />
              <p className="mb-3 text-sm text-muted">
                {person.isActive
                  ? "They can't open the app until it's switched back on."
                  : "They can open the app again with the role above."}
              </p>
            </ActionForm>
          </div>
        )}
      </div>
    </li>
  );
}
