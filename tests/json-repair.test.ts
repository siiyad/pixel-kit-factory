import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { parseAndValidateJson } from '../bots/shared/json-repair.js';

describe('json-repair', () => {
  it('strips thinking blocks, markdown fences, comments, and trailing commas', () => {
    const raw = `<think>reasoning about layout...</think>
\`\`\`json
{
  // comment
  overallScore: 9,
  pass: true,
  tags: ["ogl", "webgl",],
}
\`\`\``;
    const schema = z.object({
      overallScore: z.number(),
      pass: z.boolean(),
      tags: z.array(z.string()),
    });
    const parsed = parseAndValidateJson(raw, schema);
    expect(parsed).toEqual({ overallScore: 9, pass: true, tags: ['ogl', 'webgl'] });
  });

  it('throws clear validation error when schema mismatches', () => {
    const schema = z.object({ count: z.number() });
    expect(() => parseAndValidateJson('{"count": "bad"}', schema)).toThrow(
      /JSON schema validation failed/,
    );
  });

  it('preserves valid JSON containing nested markdown code fences inside string fields', () => {
    const raw = JSON.stringify({
      slug: 'iridescent-ferrofluid',
      promptMd: '# Install\n\n```bash\nnpm install ogl\n```\n\nDone.',
    });
    const schema = z.object({
      slug: z.string(),
      promptMd: z.string(),
    });
    const parsed = parseAndValidateJson(raw, schema);
    expect(parsed.slug).toBe('iridescent-ferrofluid');
    expect(parsed.promptMd).toContain('```bash');
    expect(parsed.promptMd).toContain('npm install ogl');
  });
});
