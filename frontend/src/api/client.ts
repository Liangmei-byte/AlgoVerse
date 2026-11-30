import type {
  APIResponse,
  AlgorithmCapability,
  ConversationState,
  ExperimentConfig,
  ExperimentResult,
  ParseResult,
} from '../types/contracts'

export type ChatAnswer = {
  session_id: string
  answer: string
  sources: string[]
  state: ConversationState
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly requestId: string
  readonly details: Record<string, unknown> | null

  constructor(
    status: number,
    code: string,
    message: string,
    requestId = '',
    details: Record<string, unknown> | null = null,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.requestId = requestId
    this.details = details
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')

  let response: Response
  try {
    response = await fetch(path, { ...init, headers })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接后端服务，请确认 127.0.0.1:8000 已启动')
  }

  let payload: APIResponse<T> | null = null
  try {
    payload = (await response.json()) as APIResponse<T>
  } catch {
    payload = null
  }

  if (response.ok && payload && !payload.error && payload.data !== null) {
    return payload.data
  }

  const error = payload?.error
  throw new ApiError(
    response.status,
    error?.code ?? `HTTP_${response.status}`,
    error?.message ?? `请求失败（HTTP ${response.status}）`,
    payload?.request_id ?? '',
    error?.details ?? null,
  )
}

export const api = {
  health: () => request<{ status: string }>('/api/v1/health'),

  algorithms: () => request<AlgorithmCapability[]>('/api/v1/algorithms'),

  createConversation: (config: ExperimentConfig) =>
    request<ConversationState>('/api/v1/conversations', {
      method: 'POST',
      body: JSON.stringify({ config }),
    }),

  reviseConversation: (sessionId: string, changes: Record<string, unknown>) =>
    request<ConversationState>(`/api/v1/conversations/${sessionId}/revise`, {
      method: 'POST',
      body: JSON.stringify({ changes }),
    }),

  chat: (sessionId: string, message: string) =>
    request<ChatAnswer>('/api/v1/chat', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId, message }),
    }),

  parseText: (text: string) =>
    request<ParseResult>('/api/v1/experiments/parse', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  runExperiment: (config: ExperimentConfig, sessionId?: string) =>
    request<ExperimentResult>('/api/v1/experiments/run', {
      method: 'POST',
      headers: sessionId ? { 'X-Session-ID': sessionId } : undefined,
      body: JSON.stringify(config),
    }),
}
