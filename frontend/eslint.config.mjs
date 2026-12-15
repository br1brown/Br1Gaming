// @ts-check
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import angular from "@angular-eslint/eslint-plugin";
import angularTemplate from "@angular-eslint/eslint-plugin-template";
import angularTemplateParser from "@angular-eslint/template-parser";

export default defineConfig(
  {
    ignores: ["dist/**", "node_modules/**", "src/assets/**", "*.config.*", "src/app/core/engine/global-settings.types.ts"],
  },

  // ── TypeScript source files ─────────────────────────────────────────────
  {
    files: ["**/*.ts"],
    extends: [...tseslint.configs.recommended],
    // Estrae i template inline (`template:` nei componenti) come file .html virtuali: le regole del
    // blocco template qui sotto valgono anche per loro.
    processor: angularTemplate.processors["extract-inline-html"],
    plugins: {
      "@angular-eslint": angular,
    },
    languageOptions: {
      parserOptions: {
        project: ["tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // TypeScript hygiene
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],

      // Angular conventions
      "@angular-eslint/component-class-suffix": "error",
      "@angular-eslint/directive-class-suffix": "error",
      "@angular-eslint/no-input-rename": "warn",
      "@angular-eslint/no-output-rename": "warn",
      "@angular-eslint/use-lifecycle-interface": "warn",
      "@angular-eslint/no-empty-lifecycle-method": "warn",

      // Compliance: nessun accesso DIRETTO a ciò che scrive sul dispositivo (Web Storage, cookie,
      // IndexedDB, Cache Storage, Service Worker). Tutto deve passare dall'API gated dal consenso
      // (CookieConsentService.set/get/remove), così la persistenza è sempre categorizzata, censita in
      // policy e pulita alla revoca. Eccezioni gestite sotto (il servizio del consenso e i suoi moduli).
      "no-restricted-globals": [
        "error",
        { name: "localStorage", message: "Usa CookieConsentService.set/get/remove (gated dal consenso + censito in policy)." },
        { name: "sessionStorage", message: "Usa CookieConsentService.set/get/remove (gated dal consenso + censito in policy)." },
        { name: "indexedDB", message: "IndexedDB scrive sul dispositivo: censisci la voce in CONSENT_MAP e aprilo solo a consenso dato (CookieConsentService.isCategoryAccepted)." },
        { name: "caches", message: "La Cache Storage scrive sul dispositivo: la gestisce il servizio del consenso col Service Worker." },
      ],
      "no-restricted-properties": [
        "error",
        { object: "window", property: "localStorage", message: "Usa CookieConsentService.set/get/remove (gated dal consenso + censito in policy)." },
        { object: "window", property: "sessionStorage", message: "Usa CookieConsentService.set/get/remove (gated dal consenso + censito in policy)." },
        { object: "window", property: "indexedDB", message: "IndexedDB scrive sul dispositivo: censisci la voce in CONSENT_MAP e aprilo solo a consenso dato." },
        { object: "window", property: "caches", message: "La Cache Storage scrive sul dispositivo: la gestisce il servizio del consenso col Service Worker." },
        { object: "navigator", property: "serviceWorker", message: "Il Service Worker lo registra e lo toglie il servizio del consenso (TechnicalOptional)." },
      ],
      // `document.cookie`, anche dal DOCUMENT iniettato (`this.document.cookie`): un selettore, perché
      // `no-restricted-properties` guarda solo il nome dell'oggetto e su `cookie` da solo prenderebbe
      // anche proprietà che non c'entrano.
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[property.name='cookie']:matches([object.name='document'], [object.property.name='document'])",
          message: "Usa CookieConsentService.set/get/remove: document.cookie salta il gate del consenso.",
        },
      ],
    },
  },

  // ── Angular HTML templates ────────────────────────────────────────────────
  {
    files: ["**/*.html"],
    plugins: {
      "@angular-eslint/template": angularTemplate,
    },
    languageOptions: {
      parser: angularTemplateParser,
    },
    rules: {
      // Accessibility — errors (WCAG non-negotiable)
      "@angular-eslint/template/alt-text": "error",
      "@angular-eslint/template/elements-content": "error",
      "@angular-eslint/template/label-has-associated-control": "error",
      "@angular-eslint/template/no-distracting-elements": "error",
      "@angular-eslint/template/role-has-required-aria": "error",
      "@angular-eslint/template/valid-aria": "error",
      "@angular-eslint/template/table-scope": "error",

      // Accessibility — warnings (require case-by-case evaluation)
      "@angular-eslint/template/click-events-have-key-events": "warn",
      "@angular-eslint/template/interactive-supports-focus": "warn",
      "@angular-eslint/template/mouse-events-have-key-events": "warn",
      "@angular-eslint/template/no-autofocus": "warn",
    },
  },

  // ── Eccezioni alla guardia dello storage ──────────────────────────────────
  // Solo il servizio del consenso e i suoi due moduli toccano lo storage grezzo e il Service Worker;
  // tutto il resto, sessione compresa, passa dall'API gated.
  {
    files: [
      "**/core/engine/services/cookie-consent.service.ts",
      "**/core/engine/services/cookie/consent-storage.ts",
      "**/core/engine/services/cookie/service-worker-lifecycle.ts",
    ],
    rules: { "no-restricted-globals": "off", "no-restricted-properties": "off", "no-restricted-syntax": "off" },
  }
);
