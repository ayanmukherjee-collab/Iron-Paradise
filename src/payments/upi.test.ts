import { describe, expect, it } from "vitest";
import { isUpiId, paymentNote, upiLink } from "@/payments/upi";

describe("upiLink", () => {
  it("fills in the payee, the amount in rupees and the note", () => {
    expect(
      upiLink({
        upiId: "ironparadise@ybl",
        name: "Iron Paradise",
        amountPaise: 160000,
        note: paymentNote("IP-0048", 3),
      }),
    ).toBe(
      "upi://pay?pa=ironparadise@ybl&pn=Iron%20Paradise&am=1600.00&cu=INR&tn=IP-0048%20%C2%B7%203%20months",
    );
  });

  it("always gives two decimals", () => {
    expect(
      upiLink({ upiId: "a@b", name: "Gym", amountPaise: 60050, note: "x" }),
    ).toContain("am=600.50");
    expect(
      upiLink({ upiId: "a@b", name: "Gym", amountPaise: 100, note: "x" }),
    ).toContain("am=1.00");
  });

  it("encodes anything that would break the link, and caps the note", () => {
    const link = upiLink({
      upiId: "gym.pay@okhdfc",
      name: "A&B Gym",
      amountPaise: 100,
      note: "x".repeat(80),
    });
    expect(link).toContain("pn=A%26B%20Gym");
    expect(link).toContain(`tn=${"x".repeat(50)}&`.slice(0, -1));
    expect(link).not.toContain("x".repeat(51));
  });

  it("leaves out an empty name", () => {
    expect(
      upiLink({ upiId: "a@b", name: " ", amountPaise: 100, note: "n" }),
    ).toBe("upi://pay?pa=a@b&am=1.00&cu=INR&tn=n");
  });
});

describe("isUpiId", () => {
  it("accepts name@bank and refuses anything else", () => {
    expect(isUpiId("ironparadise@ybl")).toBe(true);
    expect(isUpiId("9876543210@paytm")).toBe(true);
    expect(isUpiId("gym pay@ybl")).toBe(false);
    expect(isUpiId("nobank")).toBe(false);
    expect(isUpiId("x@1")).toBe(false);
  });
});
