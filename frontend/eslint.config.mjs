import nextVitals from "eslint-config-next/core-web-vitals";

const config = [
  { ignores: [".next/**", "node_modules/**", "public/**", "next-env.d.ts"] },
  ...nextVitals,
  {
    // New in the React 19 ruleset. Existing effects work; keep them visible as warnings.
    rules: { "react-hooks/set-state-in-effect": "warn" },
  },
];

export default config;
