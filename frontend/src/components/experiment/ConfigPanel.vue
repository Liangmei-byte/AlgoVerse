<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { AlgorithmCapability, ExperimentConfig, ExperimentInput } from '../../types/contracts'

const props = defineProps<{
  config: ExperimentConfig
  algorithms: AlgorithmCapability[]
  busy: boolean
  sessionReady: boolean
  error: string | null
  errorMeta: string | null
}>()

const emit = defineEmits<{
  (event: 'update:config', value: ExperimentConfig): void
  (event: 'run'): void
  (event: 'reset'): void
  (event: 'parse', text: string): void
}>()

const ALGO_META: Record<string, { label: string; complexity: string }> = {
  bubble_sort: { label: '冒泡排序', complexity: 'O(n²) · 稳定' },
  insertion_sort: { label: '插入排序', complexity: 'O(n²) · 稳定' },
  quick_sort: { label: '快速排序', complexity: 'O(n log n) 平均 · 不稳定' },
  merge_sort: { label: '归并排序', complexity: 'O(n log n) · 稳定' },
}

type Distribution = NonNullable<ExperimentInput['distribution']>

const DISTRIBUTIONS: { value: Distribution; label: string }[] = [
  { value: 'random', label: '随机' },
  { value: 'sorted', label: '有序' },
  { value: 'reversed', label: '逆序' },
]

const customMode = ref(Boolean(props.config.input?.values?.length))
const valuesText = ref((props.config.input?.values ?? []).join(', '))
const parseText = ref('')
const localError = ref('')

const algorithm = computed(() => props.config.algorithm ?? 'bubble_sort')
const input = computed<ExperimentInput>(() => props.config.input ?? {})
const size = computed(() => input.value.size ?? 20)
const parameterSeed = computed(() => props.config.parameters?.seed as number | undefined)
const pivotStrategy = computed(
  () => (props.config.parameters?.pivot_strategy as string | undefined) ?? 'first',
)

watch(
  () => props.config,
  (next) => {
    customMode.value = Boolean(next.input?.values?.length)
    valuesText.value = (next.input?.values ?? []).join(', ')
  },
)

function executability(name: string) {
  if (!props.algorithms.length) return true
  return props.algorithms.find((item) => item.name === name)?.executable ?? false
}

function patchConfig(patch: Partial<ExperimentConfig>) {
  localError.value = ''
  emit('update:config', { ...props.config, ...patch })
}

function patchInput(patch: Partial<ExperimentInput>) {
  patchConfig({ input: { ...input.value, ...patch } })
}

function patchParameters(patch: Record<string, unknown>) {
  patchConfig({ parameters: { ...(props.config.parameters ?? {}), ...patch } })
}

function selectAlgorithm(name: string) {
  if (!executability(name)) return
  const nextParameters = { ...(props.config.parameters ?? {}) }
  if (name === 'quick_sort' && !nextParameters.pivot_strategy) nextParameters.pivot_strategy = 'first'
  patchConfig({ algorithm: name as ExperimentConfig['algorithm'], parameters: nextParameters })
}

function selectDistribution(value: ExperimentInput['distribution']) {
  customMode.value = false
  patchInput({ distribution: value, values: null })
}

function updateSize(raw: string) {
  const next = Number(raw)
  if (!Number.isSafeInteger(next) || next < 1) {
    localError.value = '规模必须是 1 以上的整数'
    return
  }
  customMode.value = false
  patchInput({ size: next, values: null })
}

function updateSeed(raw: string) {
  const next = Number(raw)
  if (!Number.isSafeInteger(next)) {
    localError.value = '随机种子必须是整数'
    return
  }
  patchInput({ seed: next })
}

function toggleCustom() {
  if (customMode.value) {
    customMode.value = false
    patchInput({ values: null })
    return
  }
  customMode.value = true
  if (!valuesText.value.trim()) valuesText.value = '5, 1, 4, 2, 8'
  applyValues()
}

function applyValues() {
  const values = valuesText.value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map(Number)
  if (!values.length || values.some((value) => !Number.isSafeInteger(value))) {
    localError.value = '自定义数组必须是逗号分隔的整数'
    return
  }
  patchInput({ values, size: values.length })
}

function submitParse() {
  const text = parseText.value.trim()
  if (!text) {
    localError.value = '请先输入自然语言配置'
    return
  }
  emit('parse', text)
}
</script>

<template>
  <section class="panel config-panel">
    <header class="panel-head">
      <div>
        <div class="micro-label">Configure / Confirm</div>
        <h2 class="panel-title">实验配置</h2>
      </div>
      <span class="badge" :class="sessionReady ? 'badge--ok' : 'badge--bad'">
        {{ sessionReady ? '会话已确认' : '待建会话' }}
      </span>
    </header>

    <div class="config-scroll">
      <section class="block">
        <div class="block-head">
          <span class="index mono">01</span>
          <h3>算法</h3>
          <span class="micro-label">algorithm</span>
        </div>
        <div class="algo-grid">
          <button
            v-for="(meta, name) in ALGO_META"
            :key="name"
            class="algo-card"
            :class="{ 'algo-card--active': algorithm === name, 'algo-card--off': !executability(name) }"
            :disabled="!executability(name)"
            @click="selectAlgorithm(name)"
          >
            <span class="algo-name">{{ meta.label }}</span>
            <span class="algo-meta mono">{{ meta.complexity }}</span>
            <span v-if="!executability(name)" class="algo-off micro-label">不可执行</span>
          </button>
        </div>
      </section>

      <section class="block">
        <div class="block-head">
          <span class="index mono">02</span>
          <h3>输入</h3>
          <span class="micro-label">dataset</span>
        </div>

        <div class="field-label">
          <span>数据分布</span>
          <span class="mono">{{ input.values?.length ? '自定义数组' : input.distribution ?? 'random' }}</span>
        </div>
        <div class="segmented">
          <button
            v-for="item in DISTRIBUTIONS"
            :key="item.value"
            class="segmented-item"
            :class="{ 'segmented-item--active': !customMode && input.distribution === item.value }"
            :disabled="customMode"
            @click="selectDistribution(item.value)"
          >
            {{ item.label }}
          </button>
        </div>

        <div class="inline-fields">
          <label class="field">
            <span class="field-label">规模 <span class="mono">{{ size }}</span></span>
            <input
              class="number-input"
              type="number"
              min="1"
              max="2000"
              :value="size"
              @change="updateSize(($event.target as HTMLInputElement).value)"
            />
          </label>
          <label class="field">
            <span class="field-label">随机种子</span>
            <input
              class="number-input"
              type="number"
              :value="input.seed ?? 42"
              @change="updateSeed(($event.target as HTMLInputElement).value)"
            />
          </label>
        </div>

        <input
          class="range"
          type="range"
          min="2"
          max="40"
          step="1"
          :value="Math.min(size, 40)"
          aria-label="动画可展示规模"
          @input="updateSize(($event.target as HTMLInputElement).value)"
        />
        <p v-if="size > 40" class="hint">
          规模超过 40 时后端不返回数组快照。动画仍按事件推导，但更建议用 ≤ 40 做演示。
        </p>

        <div class="custom-row">
          <button class="btn btn--ghost custom-toggle" @click="toggleCustom">
            {{ customMode ? '关闭自定义数组' : '使用自定义数组' }}
          </button>
        </div>
        <div v-if="customMode" class="custom-values">
          <input
            v-model="valuesText"
            class="text-input mono"
            placeholder="5, 1, 4, 2, 8"
            @blur="applyValues"
            @keydown.enter="applyValues"
          />
          <span class="hint">提交时会同步 size，并清空分布模式。</span>
        </div>
      </section>

      <section class="block">
        <div class="block-head">
          <span class="index mono">03</span>
          <h3>参数</h3>
          <span class="micro-label">parameters</span>
        </div>

        <template v-if="algorithm === 'quick_sort'">
          <label class="field">
            <span class="field-label">枢轴策略</span>
            <select
              class="select-input"
              :value="pivotStrategy"
              @change="patchParameters({ pivot_strategy: ($event.target as HTMLSelectElement).value })"
            >
              <option value="first">first · 首元素</option>
              <option value="random">random · 随机</option>
            </select>
          </label>
          <label v-if="pivotStrategy === 'random'" class="field top-gap">
            <span class="field-label">枢轴随机种子</span>
            <input
              class="number-input"
              type="number"
              :value="parameterSeed ?? input.seed ?? 42"
              @change="patchParameters({ seed: Number(($event.target as HTMLInputElement).value) })"
            />
          </label>
        </template>
        <p v-else class="hint">该算法没有额外参数，使用统一输入配置。</p>

        <label class="switch-row">
          <span>
            <strong>记录可视化轨迹</strong>
            <span class="hint">关闭后仍执行并返回指标</span>
          </span>
          <input
            type="checkbox"
            class="switch"
            :checked="props.config.visualization?.enabled ?? true"
            @change="patchConfig({ visualization: { enabled: ($event.target as HTMLInputElement).checked } })"
          />
        </label>
      </section>

      <section class="block">
        <div class="block-head">
          <span class="index mono">04</span>
          <h3>自然语言解析</h3>
          <span class="micro-label">/parse</span>
        </div>
        <textarea
          v-model="parseText"
          class="textarea"
          rows="2"
          placeholder="例如：用快速排序跑 30 个逆序数，随机种子 7"
        />
        <button class="btn parse-btn" :disabled="busy" @click="submitParse">
          解析并新建会话
        </button>
        <p class="hint">解析依赖后端 Qwen Provider；不可用时会返回 503/504 错误码，不会伪造配置。</p>
      </section>
    </div>

    <div v-if="localError || error" class="footer-error">
      <div v-if="localError" class="error-box">
        <strong>INPUT_INVALID</strong>
        <span>{{ localError }}</span>
      </div>
      <div v-if="error" class="error-box">
        <strong>{{ errorMeta ?? 'REQUEST_FAILED' }}</strong>
        <span>{{ error }}</span>
      </div>
    </div>

    <footer class="config-actions">
      <button class="btn btn--ghost" :disabled="busy" @click="emit('reset')">重置为会话配置</button>
      <button class="btn btn--primary run-btn" :disabled="busy || !sessionReady" @click="emit('run')">
        {{ busy ? '执行中…' : '确认配置并运行' }}
      </button>
    </footer>
  </section>
</template>

<style scoped>
.config-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.config-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 4px 18px 18px;
}

.block {
  padding: 16px 0;
  border-bottom: 1px solid var(--line);
}

.block:last-child {
  border-bottom: none;
}

.block-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 12px;
}

.block-head h3 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.block-head .micro-label {
  margin-left: auto;
}

.index {
  font-size: 10px;
  color: var(--amber);
  letter-spacing: 0.12em;
}

.algo-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.algo-card {
  position: relative;
  display: grid;
  gap: 4px;
  text-align: left;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.015);
  padding: 10px 12px;
  transition: border-color 0.18s ease, background 0.18s ease;
}

.algo-card:hover:not(:disabled) {
  border-color: rgba(94, 234, 212, 0.42);
}

.algo-card--active {
  border-color: var(--mint);
  background: rgba(94, 234, 212, 0.08);
  box-shadow: inset 0 0 0 1px rgba(94, 234, 212, 0.18);
}

.algo-card--off {
  opacity: 0.45;
  cursor: not-allowed;
}

.algo-name {
  font-family: var(--font-display);
  font-size: 15px;
  letter-spacing: 0.05em;
}

.algo-meta {
  font-size: 9px;
  color: var(--muted);
}

.algo-off {
  position: absolute;
  top: 6px;
  right: 8px;
  color: var(--coral);
}

.segmented {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: rgba(0, 0, 0, 0.24);
}

.segmented-item {
  border: none;
  background: transparent;
  color: var(--muted);
  border-radius: 8px;
  padding: 6px 4px;
  font-size: 12px;
  transition: background 0.18s ease, color 0.18s ease;
}

.segmented-item--active {
  background: rgba(94, 234, 212, 0.13);
  color: var(--mint);
}

.segmented-item:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.inline-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 12px;
}

.field {
  display: block;
}

.top-gap {
  margin-top: 12px;
}

.range {
  width: 100%;
  margin: 14px 0 4px;
  accent-color: var(--mint);
}

.hint {
  margin: 4px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--faint);
}

.custom-row {
  margin-top: 12px;
}

.custom-toggle {
  font-size: 11px;
  padding: 6px 11px;
}

.custom-values {
  margin-top: 9px;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
}

.switch-row strong {
  display: block;
  font-size: 12px;
  font-weight: 600;
}

.switch {
  appearance: none;
  width: 38px;
  height: 21px;
  border-radius: 999px;
  border: 1px solid var(--line-strong);
  background: rgba(0, 0, 0, 0.35);
  position: relative;
  transition: background 0.18s ease, border-color 0.18s ease;
}

.switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: var(--muted);
  transition: transform 0.18s ease, background 0.18s ease;
}

.switch:checked {
  background: rgba(94, 234, 212, 0.22);
  border-color: rgba(94, 234, 212, 0.6);
}

.switch:checked::after {
  transform: translateX(17px);
  background: var(--mint);
}

.parse-btn {
  margin-top: 8px;
  width: 100%;
}

.footer-error {
  display: grid;
  gap: 8px;
  padding: 0 18px 10px;
}

.config-actions {
  display: flex;
  gap: 8px;
  padding: 14px 18px;
  border-top: 1px solid var(--line);
  background: rgba(7, 11, 16, 0.6);
}

.run-btn {
  flex: 1;
}
</style>
