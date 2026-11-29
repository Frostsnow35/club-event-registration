import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('development startup configuration', () => {
  it('starts backend and frontend through the root dev launcher', () => {
    const packageJson = JSON.parse(readFileSync(resolve(process.cwd(), '../package.json'), 'utf8')) as { scripts: { dev: string } };
    expect(packageJson.scripts.dev).toBe('node scripts/dev.js');
  });
});