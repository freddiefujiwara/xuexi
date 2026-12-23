import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { resolveApiUrl } from '../src/config.js';

describe('main entry', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = '<div id="app"></div>';
    window.history.replaceState(null, '', '/xuexi/');
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, json: async () => ({ cards: [] }), text: async () => '<html></html>',
    })));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    document.body.innerHTML = '';
  });

  test('mounts the app without a staging banner in production', async () => {
    vi.stubEnv('VITE_STAGING', '');
    await import('../src/main.js');
    expect(document.getElementById('app').textContent).toContain('レッスンの復習');
    expect(document.body.textContent).not.toContain('STAGING');
  });

  test('shows the staging banner on staging builds', async () => {
    vi.stubEnv('VITE_STAGING', '1');
    await import('../src/main.js');
    expect(document.body.textContent).toContain('STAGING');
  });

  test('resolveApiUrl accepts only http URLs', () => {
    expect(resolveApiUrl('https://example.com/exec')).toBe('https://example.com/exec');
    expect(resolveApiUrl('<API>')).toBe('');
  });
});
