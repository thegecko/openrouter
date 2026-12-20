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

export interface ChatCompletionResult {
  content: string;
  model: string;
}

/**
 * Send a (non-streaming) chat completion — same request shape and
 * error handling as the original single-file app.
 */
export async function sendChatCompletion(args: {
  apiKey: string;
  model: string;
  messages: ApiMessage[];
}): Promise<ChatCompletionResult> {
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
    }),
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

  const data = await response.json();
  return {
    content: data.choices[0]?.message?.content || 'No response',
    model: data.model || args.model,
  };
}
