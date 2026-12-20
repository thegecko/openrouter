import type { ApiMessage, OpenRouterModel } from './types';

const MODELS_URL = 'https://openrouter.ai/api/v1/models';
const CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

/** Fetch the available OpenRouter models, sorted by name. */
export async function fetchModels(apiKey: string): Promise<OpenRouterModel[]> {
  const headers: Record<string, string> = {};
  // If the user has an API key, include it to fetch their specific available models
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const response = await fetch(MODELS_URL, { headers });

  if (!response.ok) {
    throw new Error('Network response was not ok');
  }

  const data = await response.json();
  const modelsList = data.data as OpenRouterModel[];
  modelsList.sort((a, b) => a.name.localeCompare(b.name));
  return modelsList;
}

export interface StreamChunk {
  /** Text fragment from choices[0].delta.content */
  delta: string;
  /** Model id reported by the chunk (routing may differ from requested) */
  model: string;
}

/**
 * Stream a chat completion from OpenRouter via SSE.
 *
 * POSTs with `stream: true` and yields each content delta as it arrives,
 * instead of buffering the whole response. Keep-alive comment lines
 * (`: OPENROUTER PROCESSING`) and the trailing usage chunk (empty delta)
 * are handled; the stream ends at `data: [DONE]`. A mid-stream provider
 * error (sent after HTTP 200 as a chunk `error`) is thrown.
 *
 * Pass an AbortSignal from an AbortController to cancel the request.
 */
export async function* streamChatCompletion(
  args: {
    apiKey: string;
    model: string;
    messages: ApiMessage[];
  },
  signal?: AbortSignal,
): AsyncGenerator<StreamChunk> {
  const response = await fetch(CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${args.apiKey}`,
      'HTTP-Referer': window.location.origin,
      'X-Title': 'Vanilla HTML Client',
    },
    body: JSON.stringify({
      model: args.model,
      messages: args.messages,
      stream: true,
    }),
    signal,
  });

  if (!response.ok) {
    let errText = await response.text();
    try {
      errText = JSON.parse(errText).error.message;
    } catch {
      // keep raw response text
    }
    throw new Error(errText || `HTTP error ${response.status}`);
  }

  if (!response.body) {
    throw new Error('Streaming is not supported by this browser.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let responseModel = args.model;
  let buffer = '';
  let streamDone = false;

  const processLine = (line: string): StreamChunk | undefined => {
    const trimmed = line.trim();
    // Skip blank lines and SSE comments (e.g. ": OPENROUTER PROCESSING")
    if (!trimmed || trimmed.startsWith(':')) return undefined;
    if (!trimmed.startsWith('data:')) return undefined;

    const data = trimmed.slice(5).trim();
    if (data === '[DONE]') {
      streamDone = true;
      return undefined;
    }

    let chunk: any;
    try {
      chunk = JSON.parse(data);
    } catch {
      return undefined;
    }

    if (typeof chunk?.model === 'string' && chunk.model) {
      responseModel = chunk.model;
    }

    if (chunk?.error) {
      const message =
        typeof chunk.error === 'string'
          ? chunk.error
          : chunk.error.message || 'Unknown streaming error';
      throw new Error(message);
    }

    const delta: unknown = chunk?.choices?.[0]?.delta?.content;
    if (typeof delta === 'string' && delta) {
      return { delta, model: responseModel };
    }
    // Final usage chunk: content-free delta, nothing to yield
    return undefined;
  };

  try {
    while (!streamDone) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIndex: number;
      while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newlineIndex);
        buffer = buffer.slice(newlineIndex + 1);
        const out = processLine(line);
        if (out) yield out;
        if (streamDone) break;
      }
    }

    // Flush any trailing line not terminated by a newline
    if (!streamDone && buffer.trim()) {
      const out = processLine(buffer);
      if (out) yield out;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // reader already closed/aborted
    }
    reader.releaseLock();
  }
}
