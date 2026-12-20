import { useEffect, useRef, useState } from 'preact/hooks';
import { db } from './db';
import { fetchModels as fetchModelsApi, streamChatCompletion } from './api';
import { generateUUID } from './utils';
import { usePWAInstall } from './pwa';
import type { Message, OpenRouterModel, SettingRecord, Thread } from './types';
import { Sidebar, type ModelsStatus } from './components/Sidebar';
import { MessageList } from './components/MessageList';
import { SettingsModal } from './components/SettingsModal';
import { IconMenu, IconSend, IconStop } from './components/icons';

interface AppState {
  apiKey: string;
  selectedModel: string;
  threads: Thread[];
  currentThreadId: string | null;
  messages: Message[];
  isLoading: boolean;
}

const initialState: AppState = {
  apiKey: '',
  selectedModel: '',
  threads: [],
  currentThreadId: null,
  messages: [],
  isLoading: false,
};

export function App() {
  const [state, setState] = useState(initialState);
  const stateRef = useRef(state);
  const [models, setModels] = useState<OpenRouterModel[]>([]);
  const [modelsStatus, setModelsStatus] = useState<ModelsStatus>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [draftInput, setDraftInput] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [saveStatus, setSaveStatus] = useState('');
  const userInputRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [streamingStarted, setStreamingStarted] = useState(false);
  const { canInstall, install } = usePWAInstall();

  // Synchronous mirror of state so async handlers always read/write the
  // latest values (equivalent to the original app's mutable global state).
  function updateState(patch: Partial<AppState>) {
    const next = { ...stateRef.current, ...patch };
    stateRef.current = next;
    setState(next);
  }

  function toggleSidebar() {
    setSidebarOpen((prev) => !prev);
  }

  function closeSidebarOnMobile() {
    if (window.innerWidth <= 768) {
      setSidebarOpen((prev) => (prev ? false : prev));
    }
  }

  function scrollToBottom(): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      const el = document.getElementById('messageHistory');
      if (el) el.scrollTop = el.scrollHeight;
    }, 50);
  }

  useEffect(() => {
    const timer = scrollToBottom();
    return () => clearTimeout(timer);
  }, [state.messages, state.isLoading]);

  // Typing indicator only until the first streamed token arrives
  const showTypingIndicator = state.isLoading && !streamingStarted;

  function stopStreaming() {
    abortControllerRef.current?.abort();
  }

  // --- MODELS LOGIC ---
  async function fetchModels(forceRefresh = false) {
    try {
      if (forceRefresh) setRefreshing(true);
      setModelsStatus('loading');
      setModels([]);

      const modelsList = await fetchModelsApi(stateRef.current.apiKey);
      setModels(modelsList);
      setModelsStatus('loaded');

      // Set the dropdown to current state model
      const currentModel = stateRef.current.selectedModel;
      if (currentModel && modelsList.some((m) => m.id === currentModel)) {
        // controlled select already reflects state.selectedModel
      } else if (modelsList.length > 0) {
        updateState({ selectedModel: modelsList[0].id });
        void db.put('settings', { id: 'selectedModel', value: modelsList[0].id });
      }
    } catch (error) {
      console.error('Error fetching models:', error);
      setModelsStatus('error');
    } finally {
      if (forceRefresh) setRefreshing(false);
    }
  }

  async function changeModel(newModel: string) {
    if (!newModel) return;

    updateState({ selectedModel: newModel });

    // Save globally so new threads use this model
    await db.put('settings', { id: 'selectedModel', value: newModel });

    // Save to active thread
    const threadId = stateRef.current.currentThreadId;
    if (threadId) {
      const thread = stateRef.current.threads.find((t) => t.id === threadId);
      if (thread) {
        const updatedThread: Thread = { ...thread, model: newModel, updatedAt: Date.now() };
        await db.put('threads', updatedThread);
        const threads = stateRef.current.threads
          .map((t) => (t.id === threadId ? updatedThread : t))
          .sort((a, b) => b.updatedAt - a.updatedAt);
        updateState({ threads });
      }
    }
  }

  // --- THREADS ---
  async function createNewThread() {
    if (stateRef.current.isLoading) return;
    const newThread: Thread = {
      id: generateUUID(),
      title: 'New Chat',
      model: stateRef.current.selectedModel,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await db.put('threads', newThread);
    updateState({ threads: [newThread, ...stateRef.current.threads] });
    await selectThread(newThread.id);
    closeSidebarOnMobile();
  }

  async function selectThread(threadId: string) {
    if (stateRef.current.isLoading) return;
    const thread = stateRef.current.threads.find((t) => t.id === threadId);

    updateState({
      currentThreadId: threadId,
      ...(thread?.model ? { selectedModel: thread.model } : {}),
    });

    const messages = await db.getByIndex<Message>('messages', 'threadId', threadId);
    messages.sort((a, b) => a.createdAt - b.createdAt);
    updateState({ messages });
    closeSidebarOnMobile();
  }

  async function deleteThread(threadId: string, event: MouseEvent) {
    event.stopPropagation();
    if (stateRef.current.isLoading) return;
    if (!confirm('Delete this thread and all its messages?')) return;

    await db.delete('threads', threadId);
    const threadMessages = await db.getByIndex<Message>('messages', 'threadId', threadId);
    for (const msg of threadMessages) {
      await db.delete('messages', msg.id);
    }

    const threads = stateRef.current.threads.filter((t) => t.id !== threadId);
    updateState({ threads });

    if (stateRef.current.currentThreadId === threadId) {
      if (threads.length > 0) {
        await selectThread(threads[0].id);
      } else {
        await createNewThread();
      }
    }
  }

  // --- MESSAGES ---
  async function deleteMessage(msgId: string) {
    if (!confirm('Delete this message?')) return;

    await db.delete('messages', msgId);
    updateState({ messages: stateRef.current.messages.filter((m) => m.id !== msgId) });
  }

  async function sendMessage() {
    const text = (userInputRef.current?.value ?? draftInput).trim();
    if (!text) return;

    if (!stateRef.current.apiKey) {
      alert('Please set your OpenRouter API Key in Settings first.');
      openSettings();
      return;
    }

    const model = stateRef.current.selectedModel;
    if (!model) {
      alert('Please wait for models to load or select a valid model.');
      return;
    }

    if (userInputRef.current) {
      userInputRef.current.value = '';
      userInputRef.current.style.height = 'auto';
    }
    setDraftInput('');
    updateState({ isLoading: true });

    const userMsg: Message = {
      id: generateUUID(),
      threadId: stateRef.current.currentThreadId!,
      role: 'user',
      content: text,
      createdAt: Date.now(),
    };

    await db.put('messages', userMsg);
    updateState({ messages: [...stateRef.current.messages, userMsg] });

    const currentThread = stateRef.current.threads.find(
      (t) => t.id === stateRef.current.currentThreadId,
    );
    if (currentThread) {
      const updatedThread: Thread = {
        ...currentThread,
        updatedAt: Date.now(),
        title:
          currentThread.title === 'New Chat'
            ? text.length > 25
              ? text.substring(0, 25) + '...'
              : text
            : currentThread.title,
      };
      await db.put('threads', updatedThread);
      const threads = stateRef.current.threads
        .map((t) => (t.id === currentThread.id ? updatedThread : t))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      updateState({ threads });
    }

    const apiMessages = stateRef.current.messages.map((m) => ({
      role: m.role === 'system' ? 'assistant' : m.role,
      content: m.content,
    }));

    // Stream the response into a placeholder bubble, token by token.
    // The placeholder is persisted to IndexedDB only once, when the
    // stream completes, is stopped, or errors (with any partial text).
    const threadId = stateRef.current.currentThreadId!;
    const assistantPlaceholder: Message = {
      id: generateUUID(),
      threadId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };
    updateState({ messages: [...stateRef.current.messages, assistantPlaceholder] });

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setStreamingStarted(false);

    let assistantContent = '';
    let responseModelId = model;
    let receivedDelta = false;
    let lastFlush = 0;
    let flushTimer: ReturnType<typeof setTimeout> | undefined;

    const flushToState = () => {
      lastFlush = Date.now();
      updateState({
        messages: stateRef.current.messages.map((m) =>
          m.id === assistantPlaceholder.id ? { ...m, content: assistantContent } : m,
        ),
      });
    };

    try {
      for await (const chunk of streamChatCompletion(
        {
          apiKey: stateRef.current.apiKey,
          model,
          messages: apiMessages,
        },
        controller.signal,
      )) {
        assistantContent += chunk.delta;
        responseModelId = chunk.model;
        if (!receivedDelta) {
          receivedDelta = true;
          setStreamingStarted(true);
        }
        // Coalesce rapid token deltas into at most ~20 state updates/sec
        if (Date.now() - lastFlush >= 50) {
          flushToState();
        } else if (!flushTimer) {
          flushTimer = setTimeout(() => {
            flushTimer = undefined;
            flushToState();
          }, 50);
        }
      }

      const finalMsg: Message = {
        ...assistantPlaceholder,
        content: assistantContent || 'No response',
        model: responseModelId,
      };
      await db.put('messages', finalMsg);
      updateState({
        messages: stateRef.current.messages.map((m) =>
          m.id === assistantPlaceholder.id ? finalMsg : m,
        ),
      });
    } catch (error) {
      const isAbort =
        controller.signal.aborted || (error as Error)?.name === 'AbortError';

      if (assistantContent) {
        // Keep whatever was generated before the stop/error
        const partialMsg: Message = {
          ...assistantPlaceholder,
          content: assistantContent,
          model: responseModelId,
        };
        await db.put('messages', partialMsg);
        updateState({
          messages: stateRef.current.messages.map((m) =>
            m.id === assistantPlaceholder.id ? partialMsg : m,
          ),
        });
      } else {
        // Nothing arrived — remove the empty placeholder bubble
        updateState({
          messages: stateRef.current.messages.filter((m) => m.id !== assistantPlaceholder.id),
        });
      }

      if (!isAbort) {
        console.error('Chat API Error:', error);
        const sysMsg: Message = {
          id: generateUUID(),
          threadId,
          role: 'system',
          content: `Error: ${(error as Error).message}`,
          createdAt: Date.now(),
        };
        await db.put('messages', sysMsg);
        updateState({ messages: [...stateRef.current.messages, sysMsg] });
      }
    } finally {
      if (flushTimer) clearTimeout(flushTimer);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setStreamingStarted(false);
      updateState({ isLoading: false });
      userInputRef.current?.focus();
    }
  }

  // --- SETTINGS ---
  function openSettings() {
    setApiKeyDraft(stateRef.current.apiKey);
    setSaveStatus('');
    setSettingsOpen(true);
    if (window.innerWidth <= 768) toggleSidebar();
  }

  function closeSettings() {
    setSettingsOpen(false);
  }

  async function saveSettings() {
    const key = apiKeyDraft.trim();
    updateState({ apiKey: key });
    await db.put('settings', { id: 'apiKey', value: key });

    setSaveStatus('API Key saved securely.');

    // Re-fetch the models specifically using the saved API key
    await fetchModels();

    setTimeout(() => {
      setSaveStatus('');
    }, 3000);
  }

  async function wipeAllData() {
    if (!confirm('Are you ABSOLUTELY sure? This deletes ALL threads, messages, and settings.'))
      return;

    await db.clearAll();

    updateState({ apiKey: '', selectedModel: '', threads: [], messages: [], currentThreadId: null });
    setApiKeyDraft('');
    setSettingsOpen(false);

    await createNewThread();
  }

  // --- INITIALIZATION ---
  async function initApp() {
    try {
      await db.init();

      // Load Settings
      const keyRecord = await db.get<SettingRecord>('settings', 'apiKey');
      if (keyRecord) updateState({ apiKey: keyRecord.value });

      const modelRecord = await db.get<SettingRecord>('settings', 'selectedModel');
      if (modelRecord) updateState({ selectedModel: modelRecord.value });

      // Load Threads
      const threads = await db.getAll<Thread>('threads');
      threads.sort((a, b) => b.updatedAt - a.updatedAt);
      updateState({ threads });

      if (threads.length > 0) {
        await selectThread(threads[0].id);
      } else {
        await createNewThread();
      }

      // Fetch Models from API asynchronously
      void fetchModels();
    } catch (error) {
      console.error('Initialization failed:', error);
      alert('Failed to initialize database. Please ensure you are not in private browsing mode.');
    }
  }

  useEffect(() => {
    void initApp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentThread = state.threads.find((t) => t.id === state.currentThreadId);
  const currentChatTitle = currentThread
    ? currentThread.title
    : state.currentThreadId
      ? 'Chat'
      : 'New Chat';
  // While streaming the button becomes Stop, so it stays enabled
  const sendDisabled = !state.isLoading && draftInput.trim() === '';

  return (
    <>
      {/* Sidebar Overlay */}
      <div
        id="sidebarOverlay"
        style={{ display: sidebarOpen ? 'block' : 'none' }}
        onClick={toggleSidebar}
      ></div>

      <Sidebar
        open={sidebarOpen}
        threads={state.threads}
        currentThreadId={state.currentThreadId}
        selectedModel={state.selectedModel}
        models={models}
        modelsStatus={modelsStatus}
        refreshing={refreshing}
        canInstall={canInstall}
        onToggleSidebar={toggleSidebar}
        onNewThread={() => void createNewThread()}
        onChangeModel={(model) => void changeModel(model)}
        onRefreshModels={() => void fetchModels(true)}
        onSelectThread={(threadId) => void selectThread(threadId)}
        onDeleteThread={(threadId, e) => void deleteThread(threadId, e)}
        onInstall={() => void install()}
        onOpenSettings={openSettings}
      />

      {/* Main Chat Area */}
      <div id="mainChat">
        <div className="chat-header">
          <div className="header-left">
            <button className="menu-btn" onClick={toggleSidebar}>
              <IconMenu size={24} />
            </button>
            <span className="chat-title" id="currentChatTitle">
              {currentChatTitle}
            </span>
          </div>
          <div className="status-badge">
            <div className={`status-dot ${state.apiKey ? 'active' : ''}`} id="apiStatusDot"></div>
            <span id="apiStatusText">{state.apiKey ? 'API Active' : 'No Key'}</span>
          </div>
        </div>

        <MessageList
          messages={state.messages}
          isLoading={showTypingIndicator}
          onDeleteMessage={(msgId) => void deleteMessage(msgId)}
        />

        <div className="input-area">
          <div className="input-container">
            <textarea
              id="userInput"
              ref={userInputRef}
              placeholder="Message OpenRouter..."
              rows={1}
              value={draftInput}
              onInput={(e) => {
                const el = e.currentTarget;
                el.style.height = 'auto';
                el.style.height = el.scrollHeight + 'px';
                setDraftInput(el.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (!stateRef.current.isLoading && e.currentTarget.value.trim() !== '') {
                    void sendMessage();
                  }
                }
              }}
            ></textarea>
            <button
              id="sendBtn"
              onClick={() => (state.isLoading ? stopStreaming() : void sendMessage())}
              disabled={sendDisabled}
              title={state.isLoading ? 'Stop generating' : undefined}
            >
              {state.isLoading ? <IconStop size={18} /> : <IconSend size={18} />}
            </button>
          </div>
          <div className="input-hint">Press Enter to send, Shift+Enter for new line</div>
        </div>
      </div>

      <SettingsModal
        open={settingsOpen}
        apiKeyDraft={apiKeyDraft}
        saveStatus={saveStatus}
        onApiKeyDraftChange={setApiKeyDraft}
        onClose={closeSettings}
        onSave={() => void saveSettings()}
        onWipe={() => void wipeAllData()}
      />
    </>
  );
}
