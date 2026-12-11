import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { test } from 'vitest';

test('release device guard passes its acceptance and rejection cases', () => {
  execFileSync(process.execPath, ['--test', resolve('scripts/device-version.test.cjs')], {
    stdio: 'inherit',
    timeout: 15_000,
  });
}, 20_000);
