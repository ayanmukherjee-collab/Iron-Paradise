// Payment claims: a member saying they paid over UPI, waiting for the desk
// (supabase/migrations/20261202000300_upi_self_pay.sql).
import { dataOf } from "./action";
import { date, table } from "./db";

export interface PaymentClaim {
  id: string;
  memberId: string;
  months: number;
  amountPaise: number;
  utr: string | null;
  status: "pending" | "rejected";
  rejectReason: string | null;
  createdAt: Date;
}

export interface PendingClaim extends PaymentClaim {
  memberCode: string;
  fullName: string;
}

const claimColumns =
  "id, memberId:member_id, months, amountPaise:amount_paise, utr, status, rejectReason:reject_reason, createdAt:created_at";

type ClaimRow = Omit<PaymentClaim, "createdAt"> & { createdAt: string };

/** The member's own claim, waiting or turned down; RLS shows only theirs. */
export async function getOwnClaim(
  memberId: string,
): Promise<PaymentClaim | null> {
  const row = dataOf(
    await table("payment_claims")
      .select(claimColumns)
      .eq("member_id", memberId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ) as ClaimRow | null;
  return row ? { ...row, createdAt: date(row.createdAt) } : null;
}

/** Claims waiting for the desk, oldest first (owner and managers). */
export async function listPendingClaims(): Promise<PendingClaim[]> {
  const rows = dataOf(
    await table("payment_claims")
      .select(`${claimColumns}, members(member_code, full_name)`)
      .eq("status", "pending")
      .order("created_at"),
  ) as (ClaimRow & {
    members: { member_code: string; full_name: string } | null;
  })[];
  return rows.map(({ members, ...row }) => ({
    ...row,
    createdAt: date(row.createdAt),
    memberCode: members?.member_code ?? "",
    fullName: members?.full_name ?? "",
  }));
}
