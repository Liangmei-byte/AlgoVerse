<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { ApiError, api } from '../../api/client'

const props = defineProps<{
  sessionId: string | null
  algorithmLabel: string
}>()

type ChatMessage = {
  id: number
  role: 'user' | 'assistant'
  text: string
  sources?: string[]
  errorCode?: string
  requestId?: string
}

let nextId = 1
const messages = ref<ChatMessage[]>([
  {
    id: 0,
    role: 'assistant',
    text: '我是 AlgoVerse 助教。可以回答排序稳定性、复杂度、负权与字符串匹配等知识问题；回答来自本地知识库检索摘要，不是 Qwen 生成内容。',
  },
])
const draft = ref('')
const busy = ref(false)
const listEl = ref<HTMLElement | null>(null)

const quickPrompts = [
  '四种排序哪些是稳定的？',
  '快速排序最坏情况出现在什么输入？',
  '归并排序的空间开销是多少？',
]

watch(
  () => props.sessionId,
  () => {
    messages.value = [
      {
        id: nextId++,
        role: 'assistant',
        text: '已建立新的实验会话。你可以继续提问，或在右侧确认配置后运行四种排序。',
      },
    ]
  },
)

async function scrollToBottom() {
  await nextTick()
  if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
}

async function send(text?: string) {
  const content = (text ?? draft.value).trim()
  if (!content || busy.value) return
  if (!props.sessionId) {
    messages.value.push({
      id: nextId++,
      role: 'assistant',
      text: '会话尚未建立，暂不能提问。请先确认后端在线并刷新页面。',
      errorCode: 'NO_SESSION',
    })
    return
  }

  messages.value.push({ id: nextId++, role: 'user', text: content })
  draft.value = ''
  busy.value = true
  await scrollToBottom()

  try {
    const result = await api.chat(props.sessionId, content)
    messages.value.push({
      id: nextId++,
      role: 'assistant',
      text: result.answer,
      sources: result.sources,
    })
  } catch (error) {
    const apiError = error instanceof ApiError ? error : null
    messages.value.push({
      id: nextId++,
      role: 'assistant',
      text: apiError?.message ?? '提问失败，请稍后重试。',
      errorCode: apiError?.code ?? 'UNKNOWN_ERROR',
      requestId: apiError?.requestId,
    })
  } finally {
    busy.value = false
    await scrollToBottom()
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    void send()
  }
}
</script>

<template>
  <section class="panel chat-panel">
    <header class="panel-head">
      <div>
        <div class="micro-label">Assist / Retrieval</div>
        <h2 class="panel-title">AI 助教</h2>
      </div>
      <span class="badge" :class="sessionId ? 'badge--ok' : 'badge--bad'">
        {{ sessionId ? '会话在线' : '无会话' }}
      </span>
    </header>

    <div ref="listEl" class="chat-list">
      <article
        v-for="message in messages"
        :key="message.id"
        class="message"
        :class="`message--${message.role}`"
      >
        <div class="message-role mono">{{ message.role === 'user' ? 'YOU' : 'AV' }}</div>
        <div class="bubble">
          <p>{{ message.text }}</p>
          <div v-if="message.sources?.length" class="sources">
            <span class="micro-label">sources</span>
            <span v-for="source in message.sources" :key="source" class="source-chip mono">
              {{ source }}
            </span>
          </div>
          <div v-if="message.errorCode" class="message-error mono">
            {{ message.errorCode }}
            <template v-if="message.requestId"> · {{ message.requestId }}</template>
          </div>
        </div>
      </article>

      <div v-if="busy" class="typing mono">检索知识库中…</div>
    </div>

    <div class="prompt-row">
      <button
        v-for="prompt in quickPrompts"
        :key="prompt"
        class="prompt-chip"
        :disabled="busy || !sessionId"
        @click="send(prompt)"
      >
        {{ prompt }}
      </button>
    </div>

    <footer class="composer">
      <textarea
        v-model="draft"
        class="textarea"
        rows="2"
        placeholder="问排序稳定性、复杂度，或当前实验配置…"
        :disabled="busy || !sessionId"
        @keydown="onKeydown"
      />
      <div class="composer-foot">
        <span class="micro-label">Enter 发送 · Shift+Enter 换行</span>
        <button class="btn btn--primary" :disabled="busy || !draft.trim() || !sessionId" @click="send()">
          发送
        </button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.chat-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.chat-list {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.message {
  display: grid;
  gap: 5px;
  max-width: 92%;
}

.message--user {
  align-self: flex-end;
  justify-items: end;
}

.message-role {
  font-size: 9px;
  letter-spacing: 0.2em;
  color: var(--faint);
}

.message--user .message-role {
  color: rgba(94, 234, 212, 0.7);
}

.bubble {
  border: 1px solid var(--line);
  border-radius: 14px 14px 14px 4px;
  background: rgba(255, 255, 255, 0.025);
  padding: 10px 13px;
}

.message--user .bubble {
  border-radius: 14px 14px 4px 14px;
  border-color: rgba(94, 234, 212, 0.28);
  background: rgba(94, 234, 212, 0.09);
}

.bubble p {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 13px;
  line-height: 1.65;
}

.sources {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px dashed var(--line);
}

.source-chip {
  font-size: 10px;
  color: var(--mint);
  border: 1px solid rgba(94, 234, 212, 0.3);
  border-radius: 999px;
  padding: 1px 8px;
}

.message-error {
  margin-top: 8px;
  font-size: 10px;
  color: var(--coral);
}

.typing {
  font-size: 11px;
  color: var(--muted);
  letter-spacing: 0.08em;
  padding-left: 4px;
}

.prompt-row {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 0 14px 10px;
}

.prompt-chip {
  flex: 0 0 auto;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--muted);
  border-radius: 999px;
  padding: 5px 10px;
  font-size: 11px;
  transition: color 0.18s ease, border-color 0.18s ease;
}

.prompt-chip:hover:not(:disabled) {
  color: var(--mint);
  border-color: rgba(94, 234, 212, 0.45);
}

.prompt-chip:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.composer {
  border-top: 1px solid var(--line);
  padding: 12px 14px 14px;
}

.composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}
</style>
