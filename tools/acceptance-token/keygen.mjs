import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

// Run on the maintainer's machine. Writes the key pair to two files and prints only their names, never the keys.
// Put the signing key in the GitHub repository secret ACCEPTANCE_SIGNING_KEY and the verification key in the
// Vercel Preview variable ACCEPTANCE_VERIFY_KEY, then delete both files. Use a directory that git ignores (local/).
const directory = process.argv[2];
if (!directory) throw new Error("Usage: node tools/acceptance-token/keygen.mjs <directory outside version control>");
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
mkdirSync(directory, { recursive: true, mode: 0o700 });
const signing = directory + "/acceptance-signing-key.txt";
const verification = directory + "/acceptance-verify-key.txt";
writeFileSync(signing, privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"), { mode: 0o600, flag: "wx" });
writeFileSync(verification, publicKey.export({ type: "spki", format: "der" }).toString("base64"), { mode: 0o600, flag: "wx" });
console.log("Wrote " + signing + " (GitHub repository secret only) and " + verification + " (Vercel Preview variable).");
