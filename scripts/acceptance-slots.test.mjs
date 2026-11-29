import { describe, expect, it } from "vitest";
import { claim, clearSlot, release, validateMigrations } from "../.github/scripts/acceptance-slots.mjs";

const sha = (char) => char.repeat(40);

// A scripted client: each call is answered from the first matching rule and recorded.
function fakeClient(rules) {
  const calls = [];
  return {
    calls,
    async query(text, params = []) {
      calls.push([text, params]);
      const rule = rules.find(([pattern]) => pattern.test(text));
      return { rows: rule ? rule[1](params) : [] };
    },
  };
}

describe("validateMigrations", () => {
  const file = (name) => ({ name, source: "select 1" });

  it("accepts ordered, uniquely timestamped names", () => {
    expect(() => validateMigrations([
      file("20261129000000_foundation_schema.sql"),
      file("20261129180000_foundation_sample_designs_write.sql"),
      file("20261130010000_storefront_contact.sql"),
    ])).not.toThrow();
  });

  it("rejects an empty list, a bad name, a duplicate timestamp and the wrong order", () => {
    expect(() => validateMigrations([])).toThrow();
    expect(() => validateMigrations([file("schema.sql")])).toThrow(/file name/);
    expect(() => validateMigrations([file("20261129180000_a_x.sql"), file("20261129180000_b_y.sql")])).toThrow();
    expect(() => validateMigrations([file("20261129180100_b_y.sql"), file("20261129180000_a_x.sql")])).toThrow(/order/);
    expect(() => validateMigrations([file("20261340000000_a_x.sql")])).toThrow(/file name/);
  });
});

describe("claim", () => {
  const now = new Date("2026-01-05T00:00:00Z");

  it("takes the first free slot and marks it building for six hours", async () => {
    const client = fakeClient([
      [/where sha = \$1/, () => []],
      [/status = 'free'/, () => [{ schema_name: "pr_slot_03" }]],
    ]);
    await expect(claim(client, sha("a"), now)).resolves.toEqual({ slot: "pr_slot_03", reuse: false });
    expect(client.calls.some(([text, params]) => /pg_advisory_xact_lock/.test(text) && params[0] === "acceptance-slot:pr_slot_03")).toBe(true);
    const update = client.calls.find(([text]) => /set status = 'building'/.test(text));
    expect(update?.[1]).toEqual(["pr_slot_03", sha("a"), new Date("2026-01-05T06:00:00Z"), now]);
  });

  it("leaves a slot that is already ready for the same revision untouched", async () => {
    const client = fakeClient([
      [/where sha = \$1/, () => [{ schema_name: "pr_slot_09", status: "ready", expires_at: new Date("2026-01-05T03:00:00Z") }]],
      // A populated slot: if the reuse path ever cleared it, drop statements would show up below.
      [/from pg_class/, () => [{ relname: "tasks" }, { relname: "uploads" }]],
    ]);
    await expect(claim(client, sha("b"), now)).resolves.toEqual({ slot: "pr_slot_09", reuse: true });
    expect(client.calls.some(([text]) => /drop table|from pg_class|set status = 'building'/.test(text))).toBe(false);
    // The lease is renewed to cover the run that follows.
    const renewal = client.calls.find(([text]) => /set expires_at = \$2/.test(text));
    expect(renewal?.[1]).toEqual(["pr_slot_09", new Date("2026-01-05T06:00:00Z"), now]);
  });

  it("rebuilds the same slot when the earlier build never finished or has expired", async () => {
    for (const row of [{ status: "building", expires_at: new Date("2026-01-05T03:00:00Z") }, { status: "ready", expires_at: new Date("2026-01-04T00:00:00Z") }]) {
      const client = fakeClient([[/where sha = \$1/, () => [{ schema_name: "pr_slot_09", ...row }]]]);
      await expect(claim(client, sha("b"), now)).resolves.toEqual({ slot: "pr_slot_09", reuse: false });
      expect(client.calls.some(([text]) => /set status = 'building'/.test(text))).toBe(true);
    }
  });

  it("recycles the least recently used slot that is older than an hour when none is free", async () => {
    const client = fakeClient([
      [/where sha = \$1/, () => []],
      [/status <> 'free' and updated_at <= \$1/, () => [{ schema_name: "pr_slot_14" }]],
    ]);
    await expect(claim(client, sha("f"), now)).resolves.toEqual({ slot: "pr_slot_14", reuse: false });
    const stale = client.calls.find(([text]) => /status <> 'free'/.test(text));
    expect(stale?.[1]).toEqual([new Date("2026-01-04T23:00:00Z")]);
    expect(stale?.[0]).toMatch(/order by updated_at limit 1 for update/);
    const update = client.calls.find(([text]) => /set status = 'building'/.test(text));
    expect(update?.[1]?.[0]).toBe("pr_slot_14");
  });

  it("never recycles a slot that was touched within the last hour", async () => {
    const client = fakeClient([
      [/where sha = \$1/, () => []],
      // The database applies the cutoff; a fake that returns nothing is what it answers for fresh slots.
      [/status <> 'free' and updated_at <= \$1/, () => []],
    ]);
    await expect(claim(client, sha("a"), now)).rejects.toThrow(/No free acceptance schema slot/);
    expect(client.calls.some(([text]) => /set status = 'building'/.test(text))).toBe(false);
  });

  it("fails clearly when no slot is free and rejects a malformed revision", async () => {
    await expect(claim(fakeClient([]), sha("c"), now)).rejects.toThrow(/No free acceptance schema slot/);
    await expect(claim(fakeClient([]), "short", now)).rejects.toThrow(/40-character/);
  });

  it("empties the slot before it is reused", async () => {
    const client = fakeClient([
      [/where sha = \$1/, () => [{ schema_name: "pr_slot_01" }]],
      [/from pg_class/, () => [{ relname: "tasks" }, { relname: "we\"ird" }]],
    ]);
    await claim(client, sha("d"), now);
    const drops = client.calls.map(([text]) => text).filter((text) => text.startsWith("drop table"));
    expect(drops).toEqual(['drop table "pr_slot_01"."tasks" cascade', 'drop table "pr_slot_01"."we""ird" cascade']);
  });
});

describe("slot names", () => {
  it("never interpolates a name that is not a slot", async () => {
    await expect(clearSlot(fakeClient([]), "business_prod")).rejects.toThrow(/pr_slot_NN/);
    await expect(clearSlot(fakeClient([]), "pr_slot_1; drop schema x")).rejects.toThrow(/pr_slot_NN/);
  });

  it("releases every slot held by a revision and nothing else", async () => {
    const client = fakeClient([
      [/where sha = \$1/, () => [{ schema_name: "pr_slot_02" }]],
      [/from pg_class/, () => []],
    ]);
    await expect(release(client, sha("e"))).resolves.toBe(1);
    expect(client.calls.some(([text]) => /set status = 'free'/.test(text))).toBe(true);
    await expect(release(client, "x")).rejects.toThrow();
  });
});
