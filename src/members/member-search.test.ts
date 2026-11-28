import { describe, expect, it } from "vitest";
import { findMembers, hasMobile, type PickableMember } from "./member-search";

const batch = new Date("2026-11-27T10:00:00Z");
const people: PickableMember[] = [
  {
    id: "a",
    memberCode: "IP-0042",
    fullName: "Rahul Kumar",
    phone: "9876543210",
    createdAt: new Date("2026-11-20T10:00:00Z"),
  },
  {
    id: "b",
    memberCode: "IP-0142",
    fullName: "Amit Rahul Singh",
    phone: "9123456042",
    createdAt: batch,
  },
  {
    id: "c",
    memberCode: "IP-0739",
    fullName: "Priya Sharma",
    phone: "0000000000",
    createdAt: batch,
  },
  {
    id: "d",
    memberCode: "IP-0740",
    fullName: "Sunil  Rahulkar",
    phone: "7000012345",
    createdAt: new Date("2026-11-28T09:00:00Z"),
  },
];

const ids = (query: string, limit = 10) =>
  findMembers(people, query, limit).shown.map((member) => member.id);

describe("findMembers", () => {
  it("lists the newest first when nothing is typed, by number within a batch", () => {
    expect(ids("")).toEqual(["d", "c", "b", "a"]);
    expect(findMembers(people, "  ", 2)).toEqual({
      shown: [people[3], people[2]],
      total: 4,
    });
  });

  it("puts the exact member number first, however it is typed", () => {
    for (const query of ["42", "0042", "IP-42", "ip 0042", "IP-0042"]) {
      expect(ids(query)[0]).toBe("a");
    }
    // Part of a number still finds the others.
    expect(ids("42")).toEqual(["a", "b"]);
    expect(ids("IP-07")).toEqual(["d", "c"]);
  });

  it("matches names from the start, by word, then anywhere", () => {
    // Rahulkar starts a word too; newest first among equals.
    expect(ids("rahul")).toEqual(["a", "d", "b"]);
    expect(ids("RAH ku")).toEqual(["a"]);
    expect(ids("sharma")).toEqual(["c"]);
    expect(ids("ulkar")).toEqual(["d"]);
  });

  it("finds a mobile from three digits, ignoring placeholder numbers", () => {
    expect(ids("98765")).toEqual(["a"]);
    expect(ids("98765 43210")).toEqual(["a"]);
    expect(ids("000")).toEqual(["d"]);
  });

  it("counts every match while showing only the limit", () => {
    expect(findMembers(people, "rahul", 2).total).toBe(3);
    expect(findMembers(people, "rahul", 2).shown).toHaveLength(2);
    expect(findMembers(people, "nobody", 5)).toEqual({ shown: [], total: 0 });
  });
});

describe("hasMobile", () => {
  it("is false only for the all-zero placeholder", () => {
    expect(hasMobile("0000000000")).toBe(false);
    expect(hasMobile("9876543210")).toBe(true);
  });
});
