export interface SettingRecord {
  id: string;
  value: string;
}

export interface Thread {
  id: string;
  title: string;
  model: string;
  createdAt: number;
  updatedAt: number;
}

export type MessageRole = 'user' | 'assistant' | 'system';

export interface Message {
  id: string;
  threadId: string;
  role: MessageRole;
  content: string;
  model?: string;
  createdAt: number;
}

export interface OpenRouterModel {
  id: string;
  name: string;
  [key: string]: unknown;
}

export interface ApiMessage {
  role: string;
  content: string;
}
