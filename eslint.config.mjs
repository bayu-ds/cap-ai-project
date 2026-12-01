import cds from "@sap/cds/eslint.config.mjs";

export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/gen/**",
      "**/dist/**",
      "**/build/**",
      "**/resources/**",
      "app/**/webapp/libs/**",
      "**/*.min.js",
      "**/*-dbg.js",
      "**/Component-preload.js",
      "default-*.json"
    ]
  },
  ...cds.recommended,
  {
    rules: {
      // quotes: "off",
      "comma-dangle": "off"
    }
  }
];
