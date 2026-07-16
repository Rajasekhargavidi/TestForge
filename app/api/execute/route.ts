import { NextRequest, NextResponse } from "next/server";
import type { GeneratedFile, ValidationResult, TestCase, SyntaxIssue } from "@/types";

const SPEC_PATTERNS = [/\.spec\.[tj]s$/, /\.test\.[tj]s$/, /\.cy\.[tj]s$/, /test_.*\.py$/, /.*Test\.java$/, /.*_spec\.rb$/];

function isSpecFile(path: string): boolean {
  return SPEC_PATTERNS.some(p => p.test(path));
}

function extractTestCases(filePath: string, content: string): TestCase[] {
  const cases: TestCase[] = [];
  const lines = content.split("\n");
  let currentSuite: string | undefined;

  lines.forEach((line, idx) => {
    // JavaScript / TypeScript: describe(...)
    const describeMatch = line.match(/^\s*(?:describe|suite)\s*\(\s*['"`](.*?)['"`]/);
    if (describeMatch) currentSuite = describeMatch[1];

    // JavaScript / TypeScript: test(...) or it(...)
    const jsTestMatch = line.match(/^\s*(?:test|it)\s*\(\s*['"`](.*?)['"`]/);
    if (jsTestMatch) {
      cases.push({ name: jsTestMatch[1], suite: currentSuite, file: filePath, line: idx + 1 });
    }

    // Python pytest: def test_...
    const pyTestMatch = line.match(/^\s*def\s+(test_\w+)\s*\(/);
    if (pyTestMatch) {
      cases.push({ name: pyTestMatch[1].replace(/_/g, " "), file: filePath, line: idx + 1 });
    }

    // Java JUnit: @Test / public void test...
    const javaTestMatch = line.match(/^\s*(?:public\s+void\s+)(test\w+)\s*\(/);
    if (javaTestMatch) {
      cases.push({ name: javaTestMatch[1], file: filePath, line: idx + 1 });
    }
  });

  return cases;
}

function checkSyntax(filePath: string, content: string): SyntaxIssue[] {
  const issues: SyntaxIssue[] = [];
  const lines = content.split("\n");
  let braces = 0;
  let parens = 0;

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    const stripped = line.replace(/(['"`])(?:(?!\1)[^\\]|\\.)*\1/g, '""').replace(/\/\/.*/, "");

    braces += (stripped.match(/\{/g) || []).length - (stripped.match(/\}/g) || []).length;
    parens  += (stripped.match(/\(/g) || []).length - (stripped.match(/\)/g) || []).length;

    // Missing await before Playwright page actions
    if (
      /\.(?:click|fill|goto|check|uncheck|press|hover|dblclick|selectOption|setInputFiles|waitFor)\s*\(/.test(line) &&
      !/await\s+/.test(line) &&
      !/\/\//.test(line) &&
      !/const|let|var|return/.test(line)
    ) {
      issues.push({ file: filePath, message: `Possible missing 'await' before page action`, line: lineNum });
    }

    // Hardcoded credentials risk
    if (/password\s*[:=]\s*['"][^'"]{3,}['"]/.test(line) && !/process\.env|fixture|testData/.test(line)) {
      issues.push({ file: filePath, message: `Hardcoded password detected — use environment variables or fixtures`, line: lineNum });
    }
  });

  if (braces !== 0) {
    issues.push({ file: filePath, message: `Unbalanced braces (${braces > 0 ? "missing" : "extra"} closing \`}\`)` });
  }
  if (parens !== 0) {
    issues.push({ file: filePath, message: `Unbalanced parentheses (${parens > 0 ? "missing" : "extra"} closing \`)\`)` });
  }

  return issues;
}

export async function POST(req: NextRequest) {
  try {
    const { files }: { files: GeneratedFile[] } = await req.json();

    const testCases: TestCase[] = [];
    const issues: SyntaxIssue[] = [];

    const specFiles = files.filter(f => isSpecFile(f.path));

    for (const file of specFiles) {
      testCases.push(...extractTestCases(file.path, file.content));
      issues.push(...checkSyntax(file.path, file.content));
    }

    const hasIssues = issues.length > 0;
    const summary = hasIssues
      ? `Found ${testCases.length} test case${testCases.length !== 1 ? "s" : ""} across ${specFiles.length} file${specFiles.length !== 1 ? "s" : ""}. ${issues.length} potential issue${issues.length !== 1 ? "s" : ""} detected — review before running.`
      : `Found ${testCases.length} test case${testCases.length !== 1 ? "s" : ""} across ${specFiles.length} file${specFiles.length !== 1 ? "s" : ""}. No issues detected.`;

    return NextResponse.json({ testCases, issues, summary } satisfies ValidationResult);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { testCases: [], issues: [], summary: `Validation error: ${msg}` } satisfies ValidationResult,
      { status: 500 }
    );
  }
}
