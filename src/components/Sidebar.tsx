import type { OpenRouterModel, Thread } from '../types';
import { IconClose, IconDownload, IconPlus, IconRefresh, IconSettings, IconTrash } from './icons';

export type ModelsStatus = 'loading' | 'loaded' | 'error';

interface SidebarProps {
  open: boolean;
  threads: Thread[];
  currentThreadId: string | null;
  selectedModel: string;
  models: OpenRouterModel[];
  modelsStatus: ModelsStatus;
  refreshing: boolean;
  canInstall: boolean;
  onToggleSidebar: () => void;
  onNewThread: () => void;
  onChangeModel: (model: string) => void;
  onRefreshModels: () => void;
  onSelectThread: (threadId: string) => void;
  onDeleteThread: (threadId: string, e: MouseEvent) => void;
  onInstall: () => void;
  onOpenSettings: () => void;
}

export function Sidebar(props: SidebarProps) {
  return (
    <div id="sidebar" className={props.open ? 'open' : undefined}>
      <div className="sidebar-header">
        <span>Chats</span>
        <button className="menu-btn" onClick={props.onToggleSidebar} style={{ display: 'block' }}>
          <IconClose size={20} />
        </button>
      </div>

      <button className="new-thread-btn" onClick={props.onNewThread}>
        <IconPlus size={16} />
        New Thread
      </button>

      {/* Dynamic Model Selector in Sidebar */}
      <div className="sidebar-model-container">
        <div className="select-wrapper">
          <select
            id="sidebarModelSelector"
            className="sidebar-model-select"
            value={props.selectedModel}
            onChange={(e) => props.onChangeModel(e.currentTarget.value)}
          >
            {props.modelsStatus === 'error' ? (
              <option value="">Failed to fetch models</option>
            ) : props.modelsStatus === 'loaded' ? (
              props.models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name}
                </option>
              ))
            ) : (
              <option value="">Loading models...</option>
            )}
          </select>
        </div>
        <button
          id="refreshModelsBtn"
          className={props.refreshing ? 'refresh-models-btn spin' : 'refresh-models-btn'}
          onClick={props.onRefreshModels}
          title="Refresh Models"
        >
          <IconRefresh size={14} />
        </button>
      </div>

      <div id="threadList">
        {props.threads.map((thread) => (
          <div
            key={thread.id}
            className={`thread-item ${thread.id === props.currentThreadId ? 'active' : ''}`}
            onClick={() => props.onSelectThread(thread.id)}
          >
            <span className="thread-title">{thread.title}</span>
            <button
              className="delete-thread-btn"
              title="Delete Thread"
              onClick={(e) => props.onDeleteThread(thread.id, e)}
            >
              <IconTrash size={14} />
            </button>
          </div>
        ))}
      </div>

      <div className="sidebar-footer">
        <button
          className="sidebar-action-btn"
          id="installBtn"
          style={props.canInstall ? { display: 'flex' } : undefined}
          onClick={props.onInstall}
        >
          <IconDownload size={18} />
          Install App
        </button>
        <button className="sidebar-action-btn" onClick={props.onOpenSettings}>
          <IconSettings size={18} />
          Settings &amp; API
        </button>
      </div>
    </div>
  );
}
