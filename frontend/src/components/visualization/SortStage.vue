<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { ExperimentResult, TraceEvent } from '../../types/contracts'

const props = defineProps<{
  result: ExperimentResult | null
  loading: boolean
  algorithmLabel: string
}>()

type Frame = {
  array: number[]
  type: TraceEvent['type']
  indices: number[]
  step: number
  metadata: Record<string, unknown>
}

const frames = ref<Frame[]>([])
const cursor = ref(0)
const playing = ref(false)
const speed = ref(1)
let timer: ReturnType<typeof setTimeout> | null = null

const EVENT_LABEL: Record<Frame['type'], string> = {
  initial: '初始数组',
  compare: '比较元素',
  swap: '交换元素',
  write: '写入元素',
  pivot: '选定枢轴',
  complete: '排序完成',
}

function buildFrames(result: ExperimentResult): Frame[] {
  let array = [...result.input]
  const output: Frame[] = [
    { array: [...array], type: 'initial', indices: [], step: 0, metadata: {} },
  ]

  const events = [...result.trace].sort((a, b) => a.step - b.step)
  for (const event of events) {
    if (event.type === 'initial') continue
    const indices = [...(event.indices ?? [])]
    if (event.array && event.array.length === array.length) {
      array = [...event.array]
    } else if (event.type === 'swap' && indices.length >= 2) {
      const [left, right] = indices
      ;[array[left], array[right]] = [array[right], array[left]]
    } else if (event.type === 'write' && indices.length >= 1) {
      const value = event.metadata?.value
      if (typeof value === 'number') array[indices[0]] = value
    }
    output.push({
      array: [...array],
      type: event.type,
      indices,
      step: event.step,
      metadata: event.metadata ?? {},
    })
  }
  return output
}

watch(
  () => props.result,
  (result) => {
    stop()
    frames.value = result ? buildFrames(result) : []
    cursor.value = 0
    if (result && frames.value.length > 1) {
      playing.value = true
    }
  },
  { immediate: true },
)

watch(playing, (active) => {
  if (active) schedule()
  else stop()
})

onUnmounted(stop)

function schedule() {
  stop()
  timer = setTimeout(() => {
    if (!playing.value) return
    if (cursor.value >= frames.value.length - 1) {
      playing.value = false
      stop()
      return
    }
    cursor.value += 1
    schedule()
  }, 820 / speed.value)
}

function stop() {
  if (timer) clearTimeout(timer)
  timer = null
}

function togglePlay() {
  if (!frames.value.length) return
  if (!playing.value && cursor.value >= frames.value.length - 1) cursor.value = 0
  playing.value = !playing.value
}

function reset() {
  playing.value = false
  cursor.value = 0
}

function stepBack() {
  playing.value = false
  cursor.value = Math.max(0, cursor.value - 1)
}

function stepForward() {
  playing.value = false
  cursor.value = Math.min(frames.value.length - 1, cursor.value + 1)
}

function setSpeed(value: number) {
  speed.value = value
  if (playing.value) schedule()
}

const current = computed<Frame | null>(() => frames.value[cursor.value] ?? null)
const total = computed(() => frames.value.length)

const bounds = computed(() => {
  const array = current.value?.array ?? []
  const min = array.length ? Math.min(...array) : 0
  const max = array.length ? Math.max(...array) : 1
  return { min, max: max === min ? min + 1 : max }
})

const bars = computed(() => {
  const array = current.value?.array ?? []
  const count = array.length
  if (!count) return []
  const gap = count > 24 ? 0.35 : 0.9
  const width = (100 - gap * (count + 1)) / count
  const { min, max } = bounds.value
  return array.map((value, index) => {
    const ratio = (value - min) / (max - min)
    const height = 3 + ratio * 45
    const active = current.value?.indices.includes(index) ?? false
    return {
      index,
      value,
      x: gap + index * (width + gap),
      y: 54 - height,
      width,
      height,
      active,
      tone: active ? current.value?.type ?? 'compare' : 'idle',
    }
  })
})

const describe = computed(() => {
  const frame = current.value
  if (!frame) return '等待执行'
  const label = EVENT_LABEL[frame.type]
  if (!frame.indices.length) return label
  if (frame.type === 'write') {
    const value = frame.metadata?.value
    return `${label} a[${frame.indices[0]}]${typeof value === 'number' ? ` = ${value}` : ''}`
  }
  return `${label} ${frame.indices.map((index) => `a[${index}]`).join(' ↔ ')}`
})

function displayArray(array: number[] | undefined) {
  if (!array?.length) return '—'
  const shown = array.slice(0, 16).join(', ')
  return array.length > 16 ? `${shown} …` : shown
}
</script>

<template>
  <section class="panel stage-panel">
    <header class="panel-head">
      <div>
        <div class="micro-label">Visualization / SVG Trace</div>
        <h2 class="panel-title">{{ algorithmLabel }}</h2>
      </div>
      <div class="stage-badges">
        <span v-if="result" class="badge mono">STEP {{ cursor }} / {{ total - 1 }}</span>
        <span v-if="result?.trace_truncated" class="badge badge--warn">轨迹截断</span>
        <span v-if="playing" class="badge badge--ok">播放中</span>
      </div>
    </header>

    <div class="stage-body">
      <div class="stage-meta">
        <div class="meta-row">
          <span class="micro-label">input</span>
          <span class="mono meta-value">{{ displayArray(result?.input) }}</span>
        </div>
        <div class="meta-row">
          <span class="micro-label">output</span>
          <span class="mono meta-value meta-value--ok">{{ displayArray(result?.output) }}</span>
        </div>
      </div>

      <div class="canvas">
        <svg v-if="bars.length" viewBox="0 0 100 60" preserveAspectRatio="none" role="img" aria-label="排序过程柱状动画">
          <line x1="0" y1="54.4" x2="100" y2="54.4" class="axis" />
          <g v-for="bar in bars" :key="bar.index">
            <rect
              :x="bar.x"
              :y="bar.y"
              :width="bar.width"
              :height="bar.height"
              rx="0.45"
              class="bar"
              :class="`bar--${bar.tone}`"
            />
            <text
              v-if="bars.length <= 20"
              :x="bar.x + bar.width / 2"
              :y="bar.y - 1.2"
              class="bar-value"
              text-anchor="middle"
            >
              {{ bar.value }}
            </text>
          </g>
        </svg>

        <div v-else class="empty-state">
          <div class="empty-grid" />
          <p>确认右侧配置并运行后，真实执行轨迹将在这里逐帧回放。</p>
          <span class="micro-label">No trace loaded</span>
        </div>

        <div v-if="loading" class="loading-veil">
          <span class="pulse" />
          正在调用 /run 执行…
        </div>
      </div>

      <div class="event-row">
        <span class="event-type mono" :class="`event-type--${current?.type ?? 'initial'}`">
          {{ current?.type ?? 'idle' }}
        </span>
        <span class="event-text">{{ describe }}</span>
        <span v-if="current?.step" class="micro-label mono">step {{ current.step }}</span>
      </div>
    </div>

    <footer class="stage-controls">
      <div class="control-group">
        <button class="btn btn--icon" title="重置" aria-label="重置" :disabled="!result" @click="reset">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M3 8a5 5 0 1 0 1.6-3.7" fill="none" stroke="currentColor" stroke-width="1.5" />
            <path d="M3 2.5V6h3.5" fill="none" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </button>
        <button class="btn btn--icon" title="上一个事件" aria-label="上一个事件" :disabled="!result || cursor === 0" @click="stepBack">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </button>
        <button class="btn btn--icon btn--play" :title="playing ? '暂停' : '播放'" :aria-label="playing ? '暂停' : '播放'" :disabled="!result" @click="togglePlay">
          <svg v-if="!playing" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M4 2.8 13 8l-9 5.2z" fill="currentColor" />
          </svg>
          <svg v-else viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <rect x="3.5" y="2.8" width="3.2" height="10.4" fill="currentColor" />
            <rect x="9.3" y="2.8" width="3.2" height="10.4" fill="currentColor" />
          </svg>
        </button>
        <button class="btn btn--icon" title="下一个事件" aria-label="下一个事件" :disabled="!result || cursor >= total - 1" @click="stepForward">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </button>
      </div>

      <div class="progress">
        <div class="progress-track">
          <div class="progress-fill" :style="{ width: total > 1 ? `${(cursor / (total - 1)) * 100}%` : '0%' }" />
        </div>
        <span class="micro-label mono">{{ cursor }} / {{ Math.max(total - 1, 0) }}</span>
      </div>

      <div class="speed-group">
        <span class="micro-label">speed</span>
        <button
          v-for="item in [0.5, 1, 2, 4]"
          :key="item"
          class="speed-btn mono"
          :class="{ 'speed-btn--active': speed === item }"
          @click="setSpeed(item)"
        >
          {{ item }}×
        </button>
      </div>
    </footer>

    <div class="legend">
      <span><i class="dot dot--compare" />比较</span>
      <span><i class="dot dot--swap" />交换</span>
      <span><i class="dot dot--write" />写入</span>
      <span><i class="dot dot--pivot" />枢轴</span>
      <span><i class="dot dot--complete" />完成</span>
    </div>
  </section>
</template>

<style scoped>
.stage-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.stage-badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.stage-body {
  padding: 14px 18px 6px;
}

.stage-meta {
  display: grid;
  gap: 6px;
  margin-bottom: 12px;
}

.meta-row {
  display: grid;
  grid-template-columns: 48px 1fr;
  align-items: baseline;
  gap: 8px;
}

.meta-value {
  font-size: 11px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta-value--ok {
  color: rgba(94, 234, 212, 0.9);
}

.canvas {
  position: relative;
  height: 300px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background:
    linear-gradient(rgba(160, 190, 210, 0.05) 1px, transparent 1px) 0 0 / 100% 25%,
    linear-gradient(90deg, rgba(160, 190, 210, 0.04) 1px, transparent 1px) 0 0 / 8.33% 100%,
    radial-gradient(600px 260px at 50% 110%, rgba(94, 234, 212, 0.06), transparent 70%),
    rgba(4, 9, 14, 0.5);
  overflow: hidden;
}

.canvas svg {
  width: 100%;
  height: 100%;
  display: block;
}

.axis {
  stroke: rgba(160, 190, 210, 0.28);
  stroke-width: 0.15;
}

.bar {
  transition: x 0.18s ease, y 0.18s ease, width 0.18s ease, height 0.18s ease, fill 0.2s ease;
}

.bar--idle {
  fill: #31465a;
}

.bar--compare {
  fill: var(--amber);
}

.bar--swap {
  fill: var(--coral);
}

.bar--write {
  fill: var(--teal);
}

.bar--pivot {
  fill: var(--violet);
}

.bar--complete {
  fill: var(--green);
}

.bar-value {
  fill: rgba(232, 240, 246, 0.72);
  font-family: var(--font-mono);
  font-size: 2.1px;
}

.empty-state {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 6px;
  text-align: center;
  padding: 20px;
}

.empty-state p {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  max-width: 300px;
}

.empty-grid {
  width: 54px;
  height: 54px;
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  background:
    linear-gradient(90deg, transparent 45%, var(--line) 45%, var(--line) 55%, transparent 55%),
    linear-gradient(transparent 45%, var(--line) 45%, var(--line) 55%, transparent 55%);
  margin-bottom: 6px;
}

.loading-veil {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: rgba(4, 9, 14, 0.66);
  color: var(--mint);
  font-size: 12px;
  letter-spacing: 0.08em;
}

.pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--mint);
  animation: pulse 1s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 0.3; transform: scale(0.8); }
  50% { opacity: 1; transform: scale(1.2); }
}

.event-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 10px;
  min-height: 30px;
}

.event-type {
  font-size: 9px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--line-strong);
  color: var(--muted);
}

.event-type--compare { color: var(--amber); border-color: rgba(245, 182, 66, 0.4); }
.event-type--swap { color: var(--coral); border-color: rgba(251, 113, 133, 0.4); }
.event-type--write { color: var(--teal); border-color: rgba(56, 189, 248, 0.4); }
.event-type--pivot { color: var(--violet); border-color: rgba(167, 139, 250, 0.4); }
.event-type--complete { color: var(--green); border-color: rgba(74, 222, 128, 0.4); }

.event-text {
  font-size: 12px;
  color: var(--text);
}

.event-row .micro-label {
  margin-left: auto;
}

.stage-controls {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 18px;
  border-top: 1px solid var(--line);
  flex-wrap: wrap;
}

.control-group {
  display: flex;
  gap: 6px;
}

.btn--play {
  color: var(--mint);
  border-color: rgba(94, 234, 212, 0.5);
}

.progress {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 120px;
}

.progress-track {
  flex: 1;
  height: 3px;
  border-radius: 99px;
  background: rgba(160, 190, 210, 0.14);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--mint), var(--teal));
  transition: width 0.18s ease;
}

.speed-group {
  display: flex;
  align-items: center;
  gap: 5px;
}

.speed-btn {
  border: 1px solid var(--line);
  background: transparent;
  color: var(--muted);
  border-radius: 6px;
  padding: 2px 6px;
  font-size: 10px;
}

.speed-btn--active {
  color: var(--mint);
  border-color: rgba(94, 234, 212, 0.5);
  background: rgba(94, 234, 212, 0.1);
}

.legend {
  display: flex;
  gap: 16px;
  padding: 0 18px 14px;
  color: var(--faint);
  font-size: 10px;
}

.legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 2px;
  display: inline-block;
}

.dot--compare { background: var(--amber); }
.dot--swap { background: var(--coral); }
.dot--write { background: var(--teal); }
.dot--pivot { background: var(--violet); }
.dot--complete { background: var(--green); }
</style>
