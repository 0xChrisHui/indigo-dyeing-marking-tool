import { tmpdir } from "node:os";
import { join } from "node:path";

// Runner-local file outside the report directories. Created by the global setup, read through `use.storageState`.
export const bypassStatePath = join(tmpdir(), "indigo-acceptance-bypass-state.json");
