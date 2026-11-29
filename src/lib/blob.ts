import "server-only";
import manifest from "../../env.manifest.json";
import { testTarget } from "./access";

type Store = keyof typeof manifest.resources.blob;
export const stores = manifest.resources.blob;

export function blobStore(name: Store) {
  if (!testTarget() || process.env.TARGET_KIND !== "manual-test") return null;
  const config = stores[name];
  const token = process.env[config.tokenVariable];
  const expected = process.env[config.expectedResourceVariable];
  if (!token && !expected) return null;
  if (!token || !expected || !/^store_[a-z0-9]+$/i.test(expected)) throw new Error("Configure the expected isolated Blob store.");
  const id = /^vercel_blob_rw_([a-z0-9]+)_/i.exec(token)?.[1];
  if (!id || "store_" + id.toLowerCase() !== expected.toLowerCase()) throw new Error("Blob store differs from the deployment's expected test resource.");
  return { token, access: config.access as "private" };
}
