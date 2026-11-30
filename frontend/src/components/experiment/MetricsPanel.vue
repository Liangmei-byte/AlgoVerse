<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ExperimentResult } from '../../types/contracts'

const props = defineProps<{ result: ExperimentResult | null }>()

const copied = ref(false)

const LABELS: Record<string, string> = {
  comparisons: '比较次数',
  swaps: '交换次数',
  writes: '写入次数',
  elapsed_ms: '执行耗时',
  max_recursion_depth: '最大递归深度',
}

const ORDER = ['comparisons', 'swaps', 'writes', 'elapsed_ms', 'max_recursion_depth']

const metrics = computed(() => {
  if (!props.result) return []
  const entries = Object.entries(props.result.metrics)
  return entries
    .sort(([a], [b]) => {
      const left = ORDER.indexOf(a)
      const right = ORDER.indexOf(b)
      return (left === -1 ? 99 : left) - (right === -1 ? 99 : right)
    })
    .map(([key, value]) => ({
      key,
      label: LABELS[key] ?? key,
      value: key === 'elapsed_ms' ? `${value.toFixed(2)} ms` : value.toLocaleString('zh-CN'),
    }))
})

const createdAt = computed(() => {
  if (!props.result) return '—'
  const date = new Date(props.result.created_at)
  return Number.isNaN(date.getTime()) ? props.result.created_at : date.toLocaleString('zh-CN')
})

const outputPreview = computed(() => {
  if (!props.result) return '—'
  const output = props.result.output
  const shown = output.slice(0, 20).join(', ')
  return output.length > 20 ? `${shown} …` : shown
})

async function copyRunId() {
  if (!props.result) return
  try {
    await navigator.clipboard.writeText(props.result.run_id)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1600)
  } catch {
    copied.value = false
  }
}
</script>

<template>
  <section class="panel metrics-panel">
    <header class="panel-head">
      <div>
        <div class="micro-label">Metrics / Validation</div>
        <h2 class="panel-title">执行结果</h2>
      </div>
      <span v-if="result" class="badge" :class="result.validation.valid ? 'badge--ok' : 'badge--bad'">
        {{ result.validation.valid ? 'VALID' : 'INVALID' }}
      </span>
      <span v-else class="badge">NO RUN</span>
    </header>

    <div class="metrics-body">
      <div class="metric-grid">
        <div v-for="metric in metrics" :key="metric.key" class="metric-card">
          <span class="micro-label">{{ metric.key }}</span>
          <strong class="mono">{{ metric.value }}</strong>
          <span class="metric-label">{{ metric.label }}</span>
        </div>
        <div v-if="!metrics.length" class="metric-card metric-card--empty">
          <span class="micro-label">metrics</span>
          <strong class="mono">—</strong>
          <span class="metric-label">运行后显示</span>
        </div>
      </div>

      <div v-if="result" class="validation-row" :class="result.validation.valid ? 'validation-row--ok' : 'validation-row--bad'">
        <span class="validation-mark">{{ result.validation.valid ? '✓' : '!' }}</span>
        <div>
          <strong>{{ result.validation.valid ? '输出校验通过' : '输出校验失败' }}</strong>
          <span>{{ result.validation.valid ? '执行器结果已排序且元素守恒' : result.validation.reason ?? '未提供原因' }}</span>
        </div>
      </div>

      <div v-if="result" class="run-meta">
        <div class="meta-line">
          <span class="micro-label">run_id</span>
          <button class="run-id mono" title="复制 run_id" @click="copyRunId">
            {{ result.run_id }}
            <span class="copy-hint">{{ copied ? '已复制' : '复制' }}</span>
          </button>
        </div>
        <div class="meta-line">
          <span class="micro-label">output</span>
          <span class="mono meta-text">{{ outputPreview }}</span>
        </div>
        <div class="meta-line">
          <span class="micro-label">trace</span>
          <span class="meta-text mono">
            {{ result.trace.length }} events · {{ result.trace_truncated ? 'truncated' : 'complete' }}
          </span>
        </div>
        <div class="meta-line">
          <span class="micro-label">created</span>
          <span class="meta-text mono">{{ createdAt }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.metrics-panel {
  flex: 0 0 auto;
}

.metrics-body {
  padding: 14px 18px 16px;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
  gap: 8px;
}

.metric-card {
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 9px 11px;
  background: rgba(255, 255, 255, 0.018);
  display: grid;
  gap: 2px;
}

.metric-card strong {
  font-size: 19px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--text);
}

.metric-card--empty strong {
  color: var(--faint);
}

.metric-label {
  font-size: 10px;
  color: var(--faint);
}

.validation-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--line);
}

.validation-row--ok {
  border-color: rgba(74, 222, 128, 0.32);
  background: rgba(74, 222, 128, 0.06);
}

.validation-row--bad {
  border-color: rgba(251, 113, 133, 0.4);
  background: rgba(251, 113, 133, 0.07);
}

.validation-mark {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-family: var(--font-mono);
  font-size: 11px;
  border: 1px solid currentColor;
  color: var(--green);
  flex: 0 0 auto;
}

.validation-row--bad .validation-mark {
  color: var(--coral);
}

.validation-row strong {
  display: block;
  font-size: 12px;
}

.validation-row span:not(.validation-mark) {
  font-size: 11px;
  color: var(--muted);
}

.run-meta {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--line);
  display: grid;
  gap: 6px;
}

.meta-line {
  display: grid;
  grid-template-columns: 52px 1fr;
  align-items: baseline;
  gap: 8px;
}

.run-id {
  display: flex;
  align-items: center;
  gap: 8px;
  background: transparent;
  border: none;
  padding: 0;
  font-size: 11px;
  color: var(--mint);
  text-align: left;
  word-break: break-all;
}

.copy-hint {
  font-family: var(--font-body);
  font-size: 9px;
  color: var(--faint);
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 0 4px;
}

.meta-text {
  font-size: 11px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
