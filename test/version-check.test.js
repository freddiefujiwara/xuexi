import { describe, expect, test, vi } from 'vitest';
import {
  appRootUrl,
  buildReloadUrl,
  currentEntryScriptName,
  deployedEntryScriptName,
  detectNewVersion,
  extractEntryScriptName,
  versionStatus,
} from '../src/lib/versionCheck.js';

const HTML = (name) =>
  `<!DOCTYPE html><html><head></head><body><script type="module" crossorigin src="/xuexi/assets/${name}"></script></body></html>`;

function fakeDoc(src) {
  return {
    querySelectorAll: (sel) => (sel === 'script[src]' ? [{ src }] : []),
  };
}

describe('extractEntryScriptName', () => {
  test('HTML からエントリ JS のファイル名を抜く', () => {
    expect(extractEntryScriptName(HTML('main-Bqc3ll_Y.js'))).toBe('main-Bqc3ll_Y.js');
  });
  test('src の URL からも抜く', () => {
    expect(extractEntryScriptName('https://freddiefujiwara.com/xuexi/assets/main-Ab12cd34.js')).toBe(
      'main-Ab12cd34.js'
    );
  });
  test('無ければ null', () => {
    expect(extractEntryScriptName('<html></html>')).toBeNull();
    expect(extractEntryScriptName(null)).toBeNull();
    expect(extractEntryScriptName(undefined)).toBeNull();
  });
});

describe('currentEntryScriptName / appRootUrl', () => {
  const doc = fakeDoc('https://freddiefujiwara.com/xuexi/assets/main-Bqc3ll_Y.js');
  test('いまのエントリ名を返す', () => {
    expect(currentEntryScriptName(doc)).toBe('main-Bqc3ll_Y.js');
  });
  test('アプリのルート URL を組み立てる', () => {
    expect(appRootUrl(doc)).toBe('https://freddiefujiwara.com/xuexi/');
  });
  test('エントリが無ければ null', () => {
    const empty = fakeDoc('https://www.googletagmanager.com/gtag/js?id=G-XXX');
    expect(currentEntryScriptName(empty)).toBeNull();
    expect(appRootUrl(empty)).toBeNull();
  });
});

describe('deployedEntryScriptName', () => {
  test('配信中 HTML からエントリ名を返す（キャッシュ回避つき）', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, text: async () => HTML('main-Zzzz9999.js') }));
    await expect(deployedEntryScriptName('https://example.com/xuexi/', fetchImpl)).resolves.toBe(
      'main-Zzzz9999.js'
    );
    expect(fetchImpl).toHaveBeenCalledWith('https://example.com/xuexi/', { cache: 'no-store' });
  });
  test('失敗・異常応答は null', async () => {
    await expect(
      deployedEntryScriptName('https://example.com/', async () => ({ ok: false }))
    ).resolves.toBeNull();
    await expect(
      deployedEntryScriptName('https://example.com/', async () => {
        throw new Error('network');
      })
    ).resolves.toBeNull();
    await expect(deployedEntryScriptName(null)).resolves.toBeNull();
  });
});

describe('versionStatus', () => {
  test('同じなら current、違えば update、不明なら unknown', () => {
    expect(versionStatus('main-a.js', 'main-a.js')).toBe('current');
    expect(versionStatus('main-a.js', 'main-b.js')).toBe('update');
    expect(versionStatus(null, 'main-b.js')).toBe('unknown');
    expect(versionStatus('main-a.js', null)).toBe('unknown');
  });
});

describe('detectNewVersion', () => {
  const doc = fakeDoc('https://freddiefujiwara.com/xuexi/assets/main-Bqc3ll_Y.js');
  test('配信中が新しければ true', async () => {
    const fetchImpl = async () => ({ ok: true, text: async () => HTML('main-Newhash1.js') });
    await expect(detectNewVersion({ doc, fetchImpl })).resolves.toBe(true);
  });
  test('同じ版なら false', async () => {
    const fetchImpl = async () => ({ ok: true, text: async () => HTML('main-Bqc3ll_Y.js') });
    await expect(detectNewVersion({ doc, fetchImpl })).resolves.toBe(false);
  });
  test('取得できなければ false（静かに諦める）', async () => {
    const fetchImpl = async () => {
      throw new Error('offline');
    };
    await expect(detectNewVersion({ doc, fetchImpl })).resolves.toBe(false);
  });
});

describe('buildReloadUrl', () => {
  test('パスに時刻クエリを付け、ハッシュは残す', () => {
    expect(buildReloadUrl({ pathname: '/xuexi/record/', hash: '#import=abc' }, 123)).toBe(
      '/xuexi/record/?v=123#import=abc'
    );
    expect(buildReloadUrl({ pathname: '/xuexi/', hash: '' }, 5)).toBe('/xuexi/?v=5');
  });
});
