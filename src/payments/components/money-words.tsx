// Joining the parts of a list row's muted line ("8:53 am · Owes ₹1,200 · …").
import { Fragment, type ReactNode } from "react";

/** Parts of a muted line joined with " · ", empty ones dropped. */
export function joinParts(parts: ReactNode[]): ReactNode {
  return parts
    .filter((part) => part !== null && part !== undefined && part !== "")
    .map((part, index) => (
      <Fragment key={index}>
        {index > 0 && " · "}
        {part}
      </Fragment>
    ));
}
