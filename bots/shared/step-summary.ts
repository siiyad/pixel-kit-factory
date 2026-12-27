import fs from 'node:fs';

export interface StepSummaryRow {
  candidate: string;
  slug: string;
  licenseOrigin: string;
  pass1Providers: string;
  pass2Providers: string;
  step1Result: string;
  step2Result: string;
  visionScore: string;
  outcome: string;
}

function escapeCell(value: string): string {
  return value.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim() || '—';
}

export function formatStepSummaryMarkdown(params: {
  title: string;
  builtCount: number;
  llmCallsUsed: number;
  maxLlmCalls: number;
  rows: StepSummaryRow[];
}): string {
  const lines = [
    `## ${params.title}`,
    '',
    `- **Built / PRs Opened:** \`${params.builtCount}\``,
    `- **LLM Budget Used:** \`${params.llmCallsUsed}/${params.maxLlmCalls}\``,
    '',
  ];

  if (params.rows.length === 0) {
    lines.push('_No candidates were processed in this run._', '');
    return lines.join('\n');
  }

  lines.push(
    '| Candidate | License / Origin | Pass 1 Provider(s) | Pass 2 / Repair / Vision | Step 1 | Step 2 | Vision | Draft PR / Reason |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  );

  for (const row of params.rows) {
    lines.push(
      `| ${escapeCell(`${row.candidate} (\`${row.slug}\`)`)} | ${escapeCell(row.licenseOrigin)} | ${escapeCell(row.pass1Providers)} | ${escapeCell(row.pass2Providers)} | ${escapeCell(row.step1Result)} | ${escapeCell(row.step2Result)} | ${escapeCell(row.visionScore)} | ${escapeCell(row.outcome)} |`,
    );
  }

  lines.push('');
  return lines.join('\n');
}

export function appendGitHubStepSummary(markdown: string): boolean {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY?.trim();
  if (!summaryPath) return false;
  fs.appendFileSync(summaryPath, markdown.endsWith('\n') ? markdown : `${markdown}\n`, 'utf8');
  return true;
}
