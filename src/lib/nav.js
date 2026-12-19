// タブごとのURL（マルチページ構成）。パスから初期タブとリンク先を決める。
export function tabFromPath(pathname) {
  if (/\/(drill)\/?$/.test(pathname)) return 'drill';
  if (/\/(oral)\/?$/.test(pathname)) return 'oral';
  if (/\/(vocabulary)\/?$/.test(pathname)) return 'vocab';
  if (/\/(record)\/?$/.test(pathname)) return 'record';
  return 'cards';
}

export function appBaseFromPath(pathname) {
  return pathname.replace(/(drill|oral|vocabulary|record)\/?$/, '');
}

export function tabHrefs(pathname) {
  const base = appBaseFromPath(pathname);
  return {
    cards: base,
    drill: `${base}drill/`,
    oral: `${base}oral/`,
    vocab: `${base}vocabulary/`,
    record: `${base}record/`,
  };
}
