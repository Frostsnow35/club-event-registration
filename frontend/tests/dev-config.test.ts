import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('development startup configuration', () => {
  it('starts backend and frontend through the root dev launcher', () => {
    const packageJson = JSON.parse(readFileSync(resolve(process.cwd(), '../package.json'), 'utf8')) as { scripts: { dev: string } };
    expect(packageJson.scripts.dev).toBe('node scripts/dev.js');
  });

  it('loads shared VITE_ configuration from the repository root', () => {
    const viteSource = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    const envExample = readFileSync(resolve(process.cwd(), '../.env.example'), 'utf8');
    expect(viteSource).toContain("envDir: '..'");
    expect(envExample).toContain('VITE_DEV_USER_ID=1');
  });
});