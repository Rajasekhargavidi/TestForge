import { AppType, Framework } from "@/types";

const APP_CONTEXT: Record<AppType, string> = {
  "web-ui": "standard web UI with DOM elements, forms, buttons, and navigation",
  sap: "SAP application — use SAP UI5 IDs (data-sap-ui attributes, __button0 patterns). Handle SAP dynamic rendering, popups, and busy indicators.",
  salesforce: "Salesforce Lightning — use lightning component selectors, data-aura-rendered-by attributes. Handle SF dynamic namespaces and iframes.",
  servicenow: "ServiceNow portal/ITSM — handle iframe-heavy structure, GlideRecord patterns, and dynamic table names.",
  api: "REST/GraphQL API testing — HTTP methods, request/response validation, authentication headers, status codes.",
  database: "database testing — connection setup, query execution, result validation, and cleanup/teardown.",
  "mobile-android": "Android mobile app using Appium — accessibility IDs, resource-id, XPath locators. Handle tap, swipe, scroll gestures.",
  "mobile-ios": "iOS mobile app using Appium with XCUITest — accessibility identifiers, predicates. Handle mobile gestures.",
  animation: "animation and transition testing — CSS transition states, animation durations, keyframe steps, canvas renders.",
  "html-app": "HTML/legacy web application — robust selectors (ID, name, XPath). Handle page reloads and synchronous navigation.",
  "modern-web": "modern SPA (Next.js/Nuxt/Svelte) — client-side routing, hydration waits, dynamic imports.",
};

// Per-framework, per-language file structure templates
const FILE_STRUCTURE: Record<Framework, (lang: string, appType: AppType) => string[]> = {
  playwright: (lang, appType) => {
    const isTS = lang === "typescript";
    const ext = lang === "python" ? "py" : lang === "java" ? "java" : lang === "csharp" ? "cs" : isTS ? "ts" : "js";
    if (lang === "python") return [
      "playwright.ini",
      `tests/test_scenario.py`,
      `pages/app_page.py`,
      `helpers/test_helpers.py`,
      `fixtures/test_data.py`,
    ];
    if (lang === "java") return [
      "pom.xml",
      `src/test/java/tests/ScenarioTest.java`,
      `src/main/java/pages/AppPage.java`,
      `src/main/java/helpers/PlaywrightFactory.java`,
      `src/test/resources/testData.json`,
    ];
    if (lang === "csharp") return [
      "ScenarioTest.csproj",
      `Tests/ScenarioTest.cs`,
      `Pages/AppPage.cs`,
      `Helpers/TestHelper.cs`,
      `Fixtures/testData.json`,
    ];
    return [
      `playwright.config.${ext}`,
      `tests/scenario.spec.${ext}`,
      `pages/AppPage.${ext}`,
      `helpers/testHelpers.${ext}`,
      `fixtures/testData.${isTS ? "ts" : "js"}`,
    ];
  },
  selenium: (lang) => {
    if (lang === "java" || lang === "kotlin") return [
      "pom.xml",
      `src/test/java/tests/ScenarioTest.${lang === "kotlin" ? "kt" : "java"}`,
      `src/main/java/pages/AppPage.${lang === "kotlin" ? "kt" : "java"}`,
      `src/main/java/helpers/DriverFactory.${lang === "kotlin" ? "kt" : "java"}`,
      `src/test/resources/testData.json`,
    ];
    if (lang === "python") return [
      "requirements.txt",
      `tests/test_scenario.py`,
      `pages/app_page.py`,
      `helpers/driver_factory.py`,
      `fixtures/test_data.py`,
    ];
    if (lang === "csharp") return [
      "ScenarioTest.csproj",
      `Tests/ScenarioTest.cs`,
      `Pages/AppPage.cs`,
      `Helpers/DriverFactory.cs`,
      `TestData/testData.json`,
    ];
    if (lang === "ruby") return [
      "Gemfile",
      `spec/scenario_spec.rb`,
      `pages/app_page.rb`,
      `helpers/driver_helper.rb`,
      `fixtures/test_data.json`,
    ];
    return [
      "package.json",
      `tests/scenario.test.js`,
      `pages/AppPage.js`,
      `helpers/driverFactory.js`,
      `fixtures/testData.json`,
    ];
  },
  cypress: (lang) => {
    const ext = lang === "typescript" ? "ts" : "js";
    return [
      `cypress.config.${ext}`,
      `cypress/e2e/scenario.cy.${ext}`,
      `cypress/pages/AppPage.${ext}`,
      `cypress/support/commands.${ext}`,
      `cypress/fixtures/testData.json`,
    ];
  },
  uipath: () => [
    "project.json",
    "Main.xaml",
    "Sequences/LoginSequence.xaml",
    "Helpers/CommonHelper.xaml",
    "Data/testData.xlsx",
  ],
};

const FILE_DESCRIPTIONS: Record<string, string> = {
  "playwright.config": "Playwright configuration — browsers, base URL, timeouts, reporters",
  "playwright.ini": "Playwright pytest configuration",
  "pom.xml": "Maven dependencies — Selenium, TestNG, WebDriverManager",
  "package.json": "Node dependencies and test scripts",
  "requirements.txt": "Python dependencies — selenium, pytest, webdriver-manager",
  "Gemfile": "Ruby gem dependencies",
  "cypress.config": "Cypress configuration — base URL, timeouts, env vars",
  "project.json": "UiPath project configuration",
  "Main.xaml": "UiPath main workflow entry point",
  "spec": "Main test file",
  "test": "Main test file",
  "cy": "Cypress test file",
  "Page": "Page Object Model — encapsulates element selectors and actions",
  "page": "Page Object Model — encapsulates element selectors and actions",
  "Helper": "Reusable helper utilities — waits, retries, screenshots",
  "helper": "Reusable helper utilities",
  "Factory": "Driver/browser factory — setup and teardown",
  "commands": "Cypress custom commands",
  "fixtures": "Test data — credentials, URLs, expected values",
  "testData": "Test data — credentials, URLs, expected values",
  "Sequence": "UiPath activity sequence",
  "Data": "Test data file",
};

function getFileDescription(filePath: string): string {
  for (const [key, desc] of Object.entries(FILE_DESCRIPTIONS)) {
    if (filePath.includes(key)) return desc;
  }
  return "Project file";
}

export function buildPrompt(
  appType: AppType,
  framework: Framework,
  language: string,
  scenario: string,
  testData: string
): string {
  const files = FILE_STRUCTURE[framework](language, appType);
  const fileList = files.map((f, i) => `FILE ${i + 1}: ${f} — ${getFileDescription(f)}`).join("\n");

  return `You are a senior test automation engineer. Generate a COMPLETE ${framework} project in ${language}.

APPLICATION: ${APP_CONTEXT[appType]}

TEST SCENARIO: ${scenario}
${testData ? `\nTEST DATA: ${testData}` : ""}

Generate ALL these files with complete, production-ready code:
${fileList}

RULES:
- Every file must be complete — no placeholders, no TODOs, no "add your code here"
- Use Page Object Model pattern for UI files
- Fixtures file must contain all test data from the scenario
- Config file must be properly set up for ${appType} testing
- Follow ${language} naming conventions and best practices
- For ${appType === "api" ? "API tests: include request setup, headers, body, and full response validation" : "UI tests: include navigation, waits, interactions, and assertions"}

OUTPUT FORMAT — use exactly this delimiter for each file:
===FILE: <filepath>===
<complete file content here>
===END===

Repeat for every file. Output all ${files.length} files. Start immediately with ===FILE:`;
}

export { FILE_STRUCTURE, getFileDescription };
