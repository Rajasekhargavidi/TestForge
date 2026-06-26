export const APP_TYPES = [
  { value: "web-ui", label: "Web UI", icon: "🌐", description: "Modern web applications, React, Angular, Vue" },
  { value: "sap", label: "SAP", icon: "🏢", description: "SAP Fiori, SAP GUI, SAP web apps" },
  { value: "salesforce", label: "Salesforce", icon: "☁️", description: "Salesforce CRM, Lightning, Classic" },
  { value: "servicenow", label: "ServiceNow", icon: "🔧", description: "ServiceNow ITSM, workflows, portals" },
  { value: "api", label: "API Testing", icon: "🔌", description: "REST, GraphQL, SOAP APIs" },
  { value: "database", label: "Database", icon: "🗄️", description: "SQL, NoSQL — query and data validation" },
  { value: "mobile-android", label: "Android", icon: "🤖", description: "Android native and hybrid apps" },
  { value: "mobile-ios", label: "iOS", icon: "🍎", description: "iOS native and hybrid apps" },
  { value: "animation", label: "Animations", icon: "✨", description: "CSS animations, transitions, canvas" },
  { value: "html-app", label: "HTML App", icon: "📄", description: "Static HTML, legacy web apps" },
  { value: "modern-web", label: "Modern Web", icon: "⚡", description: "Next.js, Nuxt, SvelteKit, PWAs" },
] as const;

export const FRAMEWORKS = {
  playwright: {
    label: "Playwright",
    icon: "🎭",
    description: "Microsoft's modern browser automation",
    languages: [
      { value: "typescript", label: "TypeScript" },
      { value: "javascript", label: "JavaScript" },
      { value: "python", label: "Python" },
      { value: "java", label: "Java" },
      { value: "csharp", label: "C#" },
    ],
  },
  selenium: {
    label: "Selenium",
    icon: "🔬",
    description: "Industry-standard browser automation",
    languages: [
      { value: "java", label: "Java" },
      { value: "python", label: "Python" },
      { value: "csharp", label: "C#" },
      { value: "javascript", label: "JavaScript" },
      { value: "ruby", label: "Ruby" },
      { value: "kotlin", label: "Kotlin" },
    ],
  },
  cypress: {
    label: "Cypress",
    icon: "🌲",
    description: "Fast, reliable end-to-end testing",
    languages: [
      { value: "javascript", label: "JavaScript" },
      { value: "typescript", label: "TypeScript" },
    ],
  },
  uipath: {
    label: "UiPath",
    icon: "🤖",
    description: "RPA and enterprise automation",
    languages: [
      { value: "xaml", label: "XAML Workflow" },
      { value: "vbnet", label: "VB.NET" },
      { value: "csharp", label: "C#" },
    ],
  },
};

export const LANGUAGE_SYNTAX_MAP: Record<string, string> = {
  typescript: "typescript",
  javascript: "javascript",
  python: "python",
  java: "java",
  csharp: "csharp",
  ruby: "ruby",
  kotlin: "kotlin",
  xaml: "xml",
  vbnet: "vbnet",
};
