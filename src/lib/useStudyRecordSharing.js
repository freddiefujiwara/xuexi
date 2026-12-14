import { computed, onMounted, ref } from 'vue';
import { buildShareText, encodeTransfer } from './study.js';
import { buildShareCanvas, prefersShareSheet, shareCanvasImage } from './shareImage.js';

export function useStudyRecordSharing({
  byDate,
  viewYear,
  viewMonth,
  today,
  todaySeconds,
  streakDays,
  doneDates,
}) {
  const transferUrl = ref('');
  const transferCopied = ref(false);

  function makeTransferLink() {
    const encoded = encodeTransfer(byDate.value, doneDates.value);
    transferUrl.value = `https://freddiefujiwara.com/xuexi/record/#import=${encoded}`;
  }

  // クリップボードへコピーし、成功したら2秒だけ「コピーしました」を出す共通処理。
  async function copyText(text, flag, failMessage) {
    try {
      await navigator.clipboard.writeText(text);
      flag.value = true;
      setTimeout(() => (flag.value = false), 2000);
    } catch {
      shareNote.value = failMessage;
    }
  }

  function copyTransferLink() {
    return copyText(transferUrl.value, transferCopied, 'コピーできませんでした。リンクを長押しでコピーしてください。');
  }

  const imageNote = ref('');
  const shareNote = ref('');
  const showShareFallback = ref(false);
  const copied = ref(false);

  const shareTextValue = computed(() =>
    buildShareText({ seconds: todaySeconds.value, streakDays: streakDays.value })
  );
  const PAGE_URL = 'https://freddiefujiwara.com/xuexi';
  const xIntent = computed(
    () =>
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareTextValue.value)}&url=${encodeURIComponent(PAGE_URL)}`
  );
  const facebookIntent = computed(
    () => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(PAGE_URL)}`
  );
  const lineIntent = computed(
    () => `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(PAGE_URL)}`
  );
  const threadsIntent = computed(
    () =>
      `https://www.threads.net/intent/post?text=${encodeURIComponent(`${shareTextValue.value}\n${PAGE_URL}`)}`
  );

  function copyShareText() {
    return copyText(shareTextValue.value, copied, 'コピーできませんでした。上の文を長押しでコピーしてください。');
  }

  // 共有シートで出すのは「ファイル共有ができて、タッチ主体の端末」のときだけ。
  // PC では最初からコピー＋投稿リンクの形にする（PCにも navigator.share はあるため）。
  const sheetMode = ref(false);
  onMounted(() => {
    let canFiles = false;
    try {
      canFiles = !!(
        navigator.canShare &&
        navigator.canShare({ files: [new File(['x'], 'x.png', { type: 'image/png' })] })
      );
    } catch {
      canFiles = false;
    }
    sheetMode.value = prefersShareSheet({
      hasShare: !!navigator.share,
      canShareFiles: canFiles,
      coarsePointer: !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches),
    });
  });

  function buildCanvas() {
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    return buildShareCanvas({
      year: viewYear.value,
      month: viewMonth.value,
      byDate: byDate.value,
      todaySeconds: todaySeconds.value,
      streakDays: streakDays.value,
      dark,
      today,
    });
  }

  async function saveImageOnly() {
    imageNote.value = '';
    try {
      const canvas = await buildCanvas();
      const how = await shareCanvasImage(canvas);
      imageNote.value = how === 'shared' ? '共有しました。' : '画像をダウンロードしました。';
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      imageNote.value = '画像を作れませんでした。';
    }
  }

  async function shareAll() {
    imageNote.value = '';
    shareNote.value = '';
    try {
      const canvas = await buildCanvas();
      const how = await shareCanvasImage(canvas, shareTextValue.value);
      if (how === 'shared') {
        imageNote.value = '共有しました。';
      } else {
        // 共有シートが無い環境では、画像を保存して投稿文の貼り付け先を出す。
        imageNote.value = '画像をダウンロードしました。投稿文は下からどうぞ。';
        showShareFallback.value = true;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      imageNote.value = '共有できませんでした。';
    }
  }

  return {
    transferUrl,
    transferCopied,
    makeTransferLink,
    copyTransferLink,
    imageNote,
    shareNote,
    showShareFallback,
    copied,
    shareTextValue,
    xIntent,
    facebookIntent,
    lineIntent,
    threadsIntent,
    copyShareText,
    sheetMode,
    saveImageOnly,
    shareAll,
  };
}
