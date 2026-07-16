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

// Sandbox pipeline types

export type TestCase = {
  name: string;
  suite?: string;
  file: string;
  line?: number;
};

export type SyntaxIssue = {
  file: string;
  message: string;
  line?: number;
};

export type ValidationResult = {
  testCases: TestCase[];
  issues: SyntaxIssue[];
  summary: string;
};

export type DebugResult = {
  analysis: string;
  fixedFiles: GeneratedFile[];
  issueCount: number;
};

export type FinalizeResult = {
  files: GeneratedFile[];
  summary: string;
  changes: string[];
};

// Visual testing types

export type VisualRunMode = "baseline" | "current";

export type VisualSnapshotStatus =
  | "baseline"  // captured by a baseline run — stored as the reference image
  | "pass"      // matches baseline
  | "diff"      // differs from baseline, awaiting review
  | "new"       // no baseline yet, awaiting first approval
  | "approved"  // reviewer accepted — actual promoted to baseline
  | "rejected"; // reviewer flagged as a regression

export type DiffRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type TriageVerdict = {
  classification:
    | "layout-shift"
    | "content-change"
    | "dynamic-data"
    | "rendering-noise"
    | "mixed";
  severity: "low" | "medium" | "high";
  description: string;
  recommendation: "approve" | "reject" | "mask";
  suggestedMasks?: string[];
  _model?: string;
};

export type VisualSnapshot = {
  key: string;            // sanitized name@browser — image/baseline identifier
  name: string;
  browser: string;
  status: VisualSnapshotStatus;
  diffPixels?: number;
  diffRatio?: number;
  width?: number;
  height?: number;
  regions?: DiffRegion[];
  dimensionsChanged?: boolean;
  triage?: TriageVerdict;
};

export type VisualRun = {
  runId: string;
  project: string;
  browser: string;
  mode: VisualRunMode;
  createdAt: string;
  sourceUrl?: string;     // set for quick-capture runs
  snapshots: VisualSnapshot[];
  exitCode: number;
};

export type BaselineInfo = {
  project: string;
  key: string;            // <name>@<browser>
  sizeBytes: number;
  updatedAt: string;
};
