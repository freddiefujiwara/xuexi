<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import { ORAL_SETS, oralQuestions } from '../lib/oral.js';
import { speakChinese, stopAudio } from '../lib/audio.js';

const emit = defineEmits(['finished']);
const setIndex = ref(0);
const index = ref(0);
const revealed = ref(false);
const remaining = ref(0);
const recording = ref(false);
const recordedUrl = ref('');
let timer = null;
let recorder = null;
let chunks = [];

const questions = computed(() => oralQuestions(ORAL_SETS[setIndex.value]));
const current = computed(() => questions.value[index.value]);
const isLast = computed(() => index.value === questions.value.length - 1);

function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
  remaining.value = 0;
}
function startTimer() {
  stopTimer();
  remaining.value = current.value.seconds;
  timer = setInterval(() => {
    remaining.value -= 1;
    if (remaining.value <= 0) stopTimer();
  }, 1000);
}
function reset() {
  stopTimer();
  stopAudio();
  revealed.value = false;
  if (recordedUrl.value) URL.revokeObjectURL(recordedUrl.value);
  recordedUrl.value = '';
}
function move(delta) {
  reset();
  index.value = Math.min(questions.value.length - 1, Math.max(0, index.value + delta));
}
function changeSet(i) {
  reset();
  setIndex.value = i;
  index.value = 0;
}
async function toggleRecord() {
  if (recording.value) {
    recorder?.stop();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      recording.value = false;
      stream.getTracks().forEach((t) => t.stop());
      if (recordedUrl.value) URL.revokeObjectURL(recordedUrl.value);
      recordedUrl.value = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
    };
    recorder.start();
    recording.value = true;
    startTimer();
  } catch {
    window.alert('マイクを使えませんでした。タイマーだけでも練習できます。');
  }
}
onBeforeUnmount(reset);
</script>

<template>
  <section class="panel">
    <div class="row">
      <button v-for="(s, i) in ORAL_SETS" :key="s.id" type="button" class="ghost" :disabled="i === setIndex" @click="changeSet(i)">
        セット{{ i + 1 }}
      </button>
      <span class="meta">{{ index + 1 }} / {{ questions.length }} 問</span>
    </div>
    <p class="meta">{{ current.label }}（目安 {{ current.seconds }} 秒）</p>

    <template v-if="current.kind === 'repeat'">
      <p class="hint">音声を聞いて、そのまま中国語で言ってください。</p>
      <div class="row">
        <button type="button" class="primary" @click="speakChinese(current.zh)">▶ 聞く</button>
        <button type="button" class="ghost" @click="revealed = !revealed">{{ revealed ? '文を隠す' : '文を見る' }}</button>
      </div>
      <p v-if="revealed" class="zh">{{ current.zh }}</p>
    </template>
    <template v-else-if="current.kind === 'picture'">
      <p class="hint">この場面を写真だと思って、中国語で説明してください。</p>
      <p class="big">{{ current.scene }}</p>
    </template>
    <template v-else>
      <p class="zh">{{ current.zh }}</p>
      <div class="row">
        <button type="button" class="ghost" @click="speakChinese(current.zh)">▶ 質問を聞く</button>
      </div>
    </template>

    <div class="row">
      <button type="button" class="primary" @click="toggleRecord">{{ recording ? '■ 録音を止める' : '● 録音して話す' }}</button>
      <button type="button" class="ghost" @click="startTimer">タイマー開始</button>
      <span v-if="remaining > 0" class="big">{{ remaining }} 秒</span>
    </div>
    <audio v-if="recordedUrl" :src="recordedUrl" controls></audio>

    <div class="row">
      <button type="button" class="ghost" :disabled="index === 0" @click="move(-1)">前へ</button>
      <button v-if="!isLast" type="button" class="primary" @click="move(1)">次へ</button>
      <button v-else type="button" class="primary" @click="emit('finished')">終わる</button>
    </div>
  </section>
</template>
