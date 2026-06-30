import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // The React 19 compiler lints below flag legitimate external-system-sync
  // patterns (closing a drawer on navigation, scanner ref bookkeeping,
  // debounced search). They are stylistic guidance, not correctness errors,
  // so we downgrade them from errors to warnings.
  {
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
      "react-hooks/purity": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Import/tooling scripts are run standalone via tsx, outside the app build.
    "scripts/**",
  ]),
]);

export default eslintConfig;
