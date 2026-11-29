import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { plugin as shadcn } from "@shadcn/lint";
import playwright from "eslint-plugin-playwright";

const note = { message: "设计规则见 DESIGN.md。优先使用语义变量和已有组件。" };
const guard = {
  rules: {
    "no-inline-suppression": {
      create(context) {
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              if (/^\s*(?:eslint(?:-|\s)|@ts-(?:ignore|nocheck|expect-error)\b)/m.test(comment.value)) {
                context.report({ loc: comment.loc, message: "移除此豁免，修正对应规则或类型错误。" });
              }
            }
          },
        };
      },
    },
  },
};

export default defineConfig(
  globalIgnores([".next/**", "out/**", "coverage/**", "playwright-report/**", "test-results/**", ".ai/**", ".github/**", "stage0/github/**", "next-env.d.ts"]),
  nextVitals,
  nextTypescript,
  {
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "error" },
    plugins: { guard },
    rules: { "guard/no-inline-suppression": "error" },
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: { "@typescript-eslint/no-explicit-any": "error", "@typescript-eslint/ban-ts-comment": ["error", { "ts-expect-error": true }] },
  },
  {
    files: ["src/**/*.tsx"],
    plugins: { shadcn },
    rules: {
      "shadcn/no-raw-colors": ["error", note],
      "shadcn/no-arbitrary-values": ["error", note],
      "shadcn/no-inline-styles": ["error", note],
      "shadcn/no-restyle": ["error", note],
    },
  },
  {
    ...playwright.configs["flat/recommended"],
    files: ["e2e/**/*.spec.ts"],
    rules: {
      "playwright/no-skipped-test": "error",
      "playwright/no-focused-test": "error",
      "playwright/expect-expect": "error",
    },
  },
);
