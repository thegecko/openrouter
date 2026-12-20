import { IconClose } from './icons';

interface SettingsModalProps {
  open: boolean;
  apiKeyDraft: string;
  saveStatus: string;
  onApiKeyDraftChange: (value: string) => void;
  onClose: () => void;
  onSave: () => void;
  onWipe: () => void;
}

export function SettingsModal(props: SettingsModalProps) {
  return (
    <div id="settingsModal" style={{ display: props.open ? 'flex' : 'none' }}>
      <div className="modal-content">
        <div className="modal-header">
          <span>Settings</span>
          <button className="close-btn" onClick={props.onClose}>
            <IconClose size={20} />
          </button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <label>OpenRouter API Key</label>
            <input
              type="password"
              id="apiKeyInput"
              className="form-control"
              placeholder="sk-or-v1-..."
              value={props.apiKeyDraft}
              onInput={(e) => props.onApiKeyDraftChange(e.currentTarget.value)}
            />
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
              Stored securely in browser IndexedDB.
            </div>
          </div>

          <button className="btn-primary" onClick={props.onSave}>
            Save API Key
          </button>
          <div
            id="saveStatus"
            style={{ color: 'var(--accent-green)', fontSize: 12, textAlign: 'center', marginTop: 8, height: 16 }}
          >
            {props.saveStatus}
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '24px 0 16px 0' }} />

          <div style={{ color: 'var(--accent-red)', fontSize: 14, fontWeight: 500, marginBottom: 8 }}>
            Danger Zone
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Deletes all threads, messages, and your API key from this device. Cannot be undone.
          </div>
          <button className="btn-danger" onClick={props.onWipe}>
            Wipe All Data
          </button>
        </div>
      </div>
    </div>
  );
}
