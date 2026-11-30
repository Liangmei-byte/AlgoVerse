<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import ChatPanel from './components/chat/ChatPanel.vue'
import ConfigPanel from './components/experiment/ConfigPanel.vue'
import MetricsPanel from './components/experiment/MetricsPanel.vue'
import SortStage from './components/visualization/SortStage.vue'
import { ApiError, api } from './api/client'
import type {
  AlgorithmCapability,
  ConversationState,
  ExperimentConfig,
  ExperimentResult,
} from './types/contracts'

const ALGO_LABELS: Record<string, string> = {
  bubble_sort: '冒泡排序',
  insertion_sort: '插入排序',
  quick_sort: '快速排序',
  merge_sort: '归并排序',
}

function defaultConfig(): ExperimentConfig {
  return {
    schema_version: '1.0',
    algorithm: 'bubble_sort',
    mode: 'experiment',
    input: { size: 16, distribution: 'random', seed: 42, values: null },
    parameters: {},
    visualization: { enabled: true },
    metrics: ['comparisons', 'swaps', 'elapsed_ms'],
  }
}

const health = ref<'checking' | 'online' | 'offline'>('checking')
const algorithms = ref<AlgorithmCapability[]>([])
const session = ref<ConversationState | null>(null)
const config = ref<ExperimentConfig>(defaultConfig())
const result = ref<ExperimentResult | null>(null)
const busy = ref(false)
const appError = ref<{ code: string; message: string; requestId: string } | null>(null)
const notice = ref<string | null>(null)

const sessionReady = computed(() => Boolean(session.value?.session_id))
const algorithmLabel = computed(() => ALGO_LABELS[config.value.algorithm ?? 'bubble_sort'] ?? '排序实验')
const sessionShort = computed(() => session.value?.session_id.slice(0, 8) ?? '—')
const errorMeta = computed(() => {
  if (!appError.value) return null
  return appError.value.requestId
    ? `${appError.value.code} · ${appError.value.requestId}`
    : appError.value.code
})

onMounted(bootstrap)

function setError(error: unknown) {
  if (error instanceof ApiError) {
    appError.value = { code: error.code, message: error.message, requestId: error.requestId }
  } else {
    appError.value = {
      code: 'UNKNOWN_ERROR',
      message: error instanceof Error ? error.message : '未知错误',
      requestId: '',
    }
  }
}

function flash(message: string) {
  notice.value = message
  setTimeout(() => {
    if (notice.value === message) notice.value = null
  }, 3200)
}

async function bootstrap() {
  appError.value = null
  health.value = 'checking'
  busy.value = true
  try {
    const status = await api.health()
    health.value = status.status === 'ok' ? 'online' : 'offline'
  } catch {
    health.value = 'offline'
  }
  try {
    algorithms.value = await api.algorithms()
  } catch {
    algorithms.value = []
  }
  try {
    await createSession(config.value)
  } catch (error) {
    setError(error)
  } finally {
    busy.value = false
  }
}

async function createSession(next: ExperimentConfig) {
  const state = await api.createConversation(next)
  session.value = state
  config.value = state.last_config ?? next
  result.value = null
}

function diffConfig(base: ExperimentConfig | null | undefined, next: ExperimentConfig) {
  const changes: Record<string, unknown> = {}
  if (!base) return changes

  if ((base.algorithm ?? 'bubble_sort') !== (next.algorithm ?? 'bubble_sort')) {
    changes.algorithm = next.algorithm
  }

  const baseInput = base.input ?? {}
  const nextInput = next.input ?? {}
  const baseValues = baseInput.values ?? null
  const nextValues = nextInput.values ?? null
  if (JSON.stringify(baseValues) !== JSON.stringify(nextValues)) {
    changes['input.values'] = nextValues
  }
  if ((baseInput.size ?? 20) !== (nextInput.size ?? 20)) {
    changes['input.size'] = nextInput.size ?? 20
  }
  if ((baseInput.distribution ?? 'random') !== (nextInput.distribution ?? 'random')) {
    changes['input.distribution'] = nextInput.distribution ?? 'random'
  }
  if ((baseInput.seed ?? 42) !== (nextInput.seed ?? 42)) {
    changes['input.seed'] = nextInput.seed ?? 42
  }

  const baseParams = base.parameters ?? {}
  const nextParams = next.parameters ?? {}
  if (JSON.stringify(baseParams) !== JSON.stringify(nextParams)) {
    if ((baseParams.pivot_strategy ?? 'first') !== (nextParams.pivot_strategy ?? 'first')) {
      changes['parameters.pivot_strategy'] = nextParams.pivot_strategy ?? 'first'
    }
    if (baseParams.seed !== nextParams.seed) {
      changes['parameters.seed'] = nextParams.seed ?? null
    }
  }

  if ((base.visualization?.enabled ?? true) !== (next.visualization?.enabled ?? true)) {
    changes['visualization.enabled'] = next.visualization?.enabled ?? true
  }
  if (JSON.stringify(base.metrics ?? []) !== JSON.stringify(next.metrics ?? [])) {
    changes.metrics = next.metrics ?? []
  }
  return changes
}

async function runExperiment() {
  if (busy.value) return
  busy.value = true
  appError.value = null
  try {
    if (!session.value) await createSession(config.value)
    const active = session.value
    if (!active) throw new Error('会话未建立')

    const changes = diffConfig(active.last_config, config.value)
    let runningConfig = active.last_config ?? config.value
    if (Object.keys(changes).length) {
      const revised = await api.reviseConversation(active.session_id, changes)
      session.value = revised
      runningConfig = revised.last_config ?? config.value
      config.value = runningConfig
    }

    result.value = await api.runExperiment(runningConfig, active.session_id)
  } catch (error) {
    setError(error)
    if (error instanceof ApiError && error.status === 409) {
      flash('会话状态冲突，正在重建会话后重试')
    }
  } finally {
    busy.value = false
  }
}

function resetConfig() {
  if (session.value?.last_config) {
    config.value = session.value.last_config
    flash('已恢复为会话确认配置')
  }
}

async function handleParse(text: string) {
  if (busy.value) return
  busy.value = true
  appError.value = null
  try {
    const parsed = await api.parseText(text)
    if (!parsed.session_id) throw new Error('解析响应缺少 session_id')
    session.value = {
      session_id: parsed.session_id,
      current_algorithm: parsed.config.algorithm,
      last_config: parsed.config,
      last_run_id: null,
      summary: '',
      modified_fields: [],
    }
    config.value = parsed.config
    result.value = null
    flash(`解析完成（source=${parsed.source}），已新建会话`)
  } catch (error) {
    setError(error)
  } finally {
    busy.value = false
  }
}

async function newSession() {
  if (busy.value) return
  busy.value = true
  appError.value = null
  try {
    await createSession(config.value)
    flash('已新建会话')
  } catch (error) {
    setError(error)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark mono">AV</div>
        <div>
          <h1>AlgoVerse</h1>
          <p class="micro-label">Algorithm Observatory · D7 Integration</p>
        </div>
      </div>

      <div class="status-strip">
        <span class="badge" :class="health === 'online' ? 'badge--ok' : health === 'offline' ? 'badge--bad' : ''">
          <i class="status-dot" :class="`status-dot--${health}`" />
          {{ health === 'online' ? '后端在线' : health === 'offline' ? '后端离线' : '检测中' }}
        </span>
        <span class="badge mono">session {{ sessionShort }}</span>
        <span class="badge badge--warn">真实接口 · 无模拟轨迹</span>
        <button class="btn btn--ghost new-session" :disabled="busy" @click="newSession">新会话</button>
      </div>
    </header>

    <div v-if="notice" class="notice mono">{{ notice }}</div>

    <div v-if="appError" class="app-error-wrap">
      <div class="error-box">
        <strong>{{ appError.code }}{{ appError.requestId ? ` · ${appError.requestId}` : '' }}</strong>
        <span>{{ appError.message }}</span>
      </div>
      <button class="btn btn--ghost" @click="appError = null">关闭</button>
    </div>

    <main class="workspace">
      <ChatPanel
        :key="session?.session_id ?? 'no-session'"
        :session-id="session?.session_id ?? null"
        :algorithm-label="algorithmLabel"
      />

      <div class="stage-col">
        <SortStage :result="result" :loading="busy" :algorithm-label="algorithmLabel" />
        <MetricsPanel :result="result" />
      </div>

      <ConfigPanel
        :config="config"
        :algorithms="algorithms"
        :busy="busy"
        :session-ready="sessionReady"
        :error="appError?.message ?? null"
        :error-meta="errorMeta"
        @update:config="config = $event"
        @run="runExperiment"
        @reset="resetConfig"
        @parse="handleParse"
      />
    </main>

    <footer class="footline">
      <span class="micro-label">POST /chat · /parse · /run · GET /experiments/&#123;run_id&#125;</span>
      <span class="micro-label">D7 preview · 真实后端联调</span>
    </footer>
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 22px 12px;
  min-height: 100vh;
  max-width: 1720px;
  margin: 0 auto;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-mark {
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border-radius: 12px;
  border: 1px solid rgba(94, 234, 212, 0.45);
  background: rgba(94, 234, 212, 0.08);
  color: var(--mint);
  font-size: 13px;
  letter-spacing: 0.1em;
}

.brand h1 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 600;
  letter-spacing: 0.1em;
  line-height: 1.1;
}

.brand p {
  margin: 2px 0 0;
}

.status-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--muted);
}

.status-dot--online {
  background: var(--green);
  box-shadow: 0 0 8px rgba(74, 222, 128, 0.7);
}

.status-dot--offline {
  background: var(--coral);
}

.new-session {
  padding: 4px 10px;
  font-size: 11px;
}

.notice {
  border: 1px solid rgba(94, 234, 212, 0.3);
  background: rgba(94, 234, 212, 0.07);
  color: var(--mint);
  border-radius: 8px;
  padding: 6px 12px;
  font-size: 11px;
  letter-spacing: 0.05em;
}

.app-error-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.app-error-wrap .error-box {
  flex: 1;
}

.workspace {
  flex: 1;
  min-height: 660px;
  display: grid;
  grid-template-columns: 330px minmax(0, 1fr) 352px;
  gap: 12px;
  align-items: stretch;
}

.stage-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  min-height: 0;
}

.chat-panel,
.config-panel {
  height: calc(100vh - 148px);
  min-height: 620px;
}

.footline {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding-top: 2px;
}

@media (max-width: 1180px) {
  .workspace {
    grid-template-columns: 1fr;
    min-height: 0;
  }

  .chat-panel,
  .config-panel {
    height: 620px;
  }
}
</style>
