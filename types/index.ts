export type AppType =
  | "web-ui"
  | "sap"
  | "salesforce"
  | "servicenow"
  | "api"
  | "database"
  | "mobile-android"
  | "mobile-ios"
  | "animation"
  | "html-app"
  | "modern-web";

export type Framework = "playwright" | "selenium" | "cypress" | "uipath";

export type GenerateRequest = {
  appType: AppType;
  framework: Framework;
  language: string;
  scenario: string;
  testData?: string;
};

export type GeneratedFile = {
  path: string;
  content: string;
  description: string;
};

export type GenerateResponse = {
  files: GeneratedFile[];
  explanation: string;
  setupInstructions: string;
  _model?: string;
};
