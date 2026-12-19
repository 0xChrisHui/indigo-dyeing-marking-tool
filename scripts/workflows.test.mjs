import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name) => readFileSync(new URL("../.github/workflows/" + name, import.meta.url), "utf8").replaceAll("\r\n", "\n");

describe("production workflows", () => {
  it("runs the read-only smoke from main only and checks out main", () => {
    const text = read("prod-readonly.yml");
    expect(text).toContain("if: github.ref != 'refs/heads/main'");
    expect(text).toMatch(/uses: actions\/checkout@v4\n\s+with:\n\s+ref: main\n/);
  });

  it("keeps the migration and drill workflows on main and the production job on its own environment", () => {
    for (const name of ["migrate-production.yml", "backup-restore-drill.yml"]) {
      expect(read(name).match(/if: github\.ref == 'refs\/heads\/main'/g)?.length).toBeGreaterThanOrEqual(1);
    }
    expect(read("migrate-production.yml")).toContain("environment: db-admin-prod");
    expect(read("migrate-production.yml")).not.toContain("environment: db-admin\n");
  });

  it("makes the drill client at least PostgreSQL 16 and never lowers the TLS mode", () => {
    const text = read("backup-restore-drill.yml");
    expect(text).toContain("client=$(( major > 16 ? major : 16 ))");
    expect(text).not.toMatch(/sslmode|PGSSLMODE/i);
    expect(readFileSync(new URL("../.github/scripts/backup-drill.mjs", import.meta.url), "utf8")).not.toMatch(/PGSSLMODE: "require"/);
  });
});
