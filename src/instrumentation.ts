import { validateEnvironment } from "./lib/environment";

export function register() {
  validateEnvironment(process.env);
}
