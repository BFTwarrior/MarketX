import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import reactHooks from "eslint-plugin-react-hooks";

const eslintConfig = [
  ...nextCoreWebVitals,
  {
    // Flat config resolves plugins per object: the react-hooks rules below need
    // the plugin registered here, not only inside eslint-config-next. The
    // package arrives through eslint-config-next, so it is not a direct dep.
    plugins: { "react-hooks": reactHooks },
    rules: {
      "@next/next/no-img-element": "off",
      "react-hooks/exhaustive-deps": "warn",
      // Warn-only function-length budget: the current tree has 119 functions
      // over 150 lines. Keeping this at "warn" documents the target without
      // turning CI red; do not raise the threshold to hide new growth.
      "max-lines-per-function": ["warn", 150],
      // Next 16 enables React compiler migration rules that were not part of
      // this repository's previous lint contract. Keep the dependency patched
      // without turning an unrelated security update into an 87-file refactor.
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/purity": "off",
      "react-hooks/static-components": "off",
    },
  },
  {
    files: ["src/components/replay/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/store/chartStore",
              importNames: ["candlesAtom"],
              message: "Replay UI receives candidate coordinates as props; it must not own full chart history.",
            },
            {
              name: "@/services/market-data/HistoricalDataService",
              message: "Active Replay history is loaded by the backend dataset service.",
            },
            {
              name: "@/services/tradeEngine",
              message: "Replay orders and fills are owned by the backend ledger.",
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
