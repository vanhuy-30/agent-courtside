import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

const noImport = (dirs, message) => ({
  "no-restricted-imports": ["error", { patterns: [{ group: dirs.map((d) => `**/${d}/**`), message }] }],
});

export default tseslint.config(
  { ignores: ["plugin/dist/", "node_modules/", "docs/", "test-results/", "playwright-report/"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      eqeqeq: ["error", "always", { null: "ignore" }],
    },
  },
  {
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["**/adapters/**", "**/server/**", "**/ui/**", "**/cli/**"], message: "src/core must stay pure." },
            { group: ["node:*", "fs", "child_process", "os", "path"], message: "src/core must not touch the system." },
          ],
        },
      ],
    },
  },
  {
    files: ["src/ui/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: { ...reactHooks.configs.recommended.rules, ...noImport(["adapters", "server", "cli"], "The UI only talks to the local server.") },
  },
  {
    files: ["scripts/**", "examples/**", "test/fixtures/**", "*.config.*"],
    languageOptions: { globals: { process: "readonly", console: "readonly", Buffer: "readonly", URL: "readonly", setTimeout: "readonly", fetch: "readonly", AbortSignal: "readonly" } },
  },
);
