"use client";

import { Menu, MenuLink } from "@/components/ui/menu";

/** Every download from the payments page, behind one Export button. */
export function ExportMenu() {
  return (
    <Menu label="Export" icon="download">
      {(close) => (
        <>
          <MenuLink
            href="/app/payments/export?format=xlsx"
            detail="Last 7 months for each member, plus every payment"
            onSelect={close}
          >
            Excel file
          </MenuLink>
          <MenuLink
            href="/app/payments/export?format=csv"
            detail="Last 7 months for each member"
            onSelect={close}
          >
            CSV file
          </MenuLink>
          <MenuLink
            href="/app/payments/export?format=ledger"
            detail="Every payment, one per line"
            onSelect={close}
          >
            Payment log (CSV)
          </MenuLink>
        </>
      )}
    </Menu>
  );
}
