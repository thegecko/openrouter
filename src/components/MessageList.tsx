import type { Message } from '../types';
import { copyMessage } from '../utils';
import { IconBot, IconChat, IconCopy, IconSpinner, IconTrash } from './icons';

interface MessageItemProps {
  msg: Message;
  onDeleteMessage: (msgId: string) => void;
}

function MessageItem({ msg, onDeleteMessage }: MessageItemProps) {
  const copyBtn = (
    <button className="action-btn" onClick={() => copyMessage(msg.content)}>
      <IconCopy size={12} /> Copy
    </button>
  );
  const deleteBtn = (
    <button className="action-btn delete" onClick={() => onDeleteMessage(msg.id)}>
      <IconTrash size={12} /> Delete
    </button>
  );

  return (
    <div className={`message-wrapper ${msg.role}`} id={`msg-${msg.id}`}>
      {msg.role === 'assistant' && msg.model && (
        <div className="message-model-label">
          <IconBot size={12} /> {msg.model}
        </div>
      )}
      <div className="message-content">{msg.content}</div>
      <div className="message-actions">
        {msg.role === 'user' ? (
          <>
            {copyBtn}
            {deleteBtn}
          </>
        ) : (
          <>
            {deleteBtn}
            {copyBtn}
          </>
        )}
      </div>
    </div>
  );
}

interface MessageListProps {
  messages: Message[];
  isLoading: boolean;
  onDeleteMessage: (msgId: string) => void;
}

export function MessageList({ messages, isLoading, onDeleteMessage }: MessageListProps) {
  return (
    <div id="messageHistory">
      {messages.length === 0 && (
        <div className="empty-state" id="emptyState">
          <IconChat size={48} />
          <p>Start a new conversation</p>
        </div>
      )}

      {messages.map((msg) => (
        <MessageItem key={msg.id} msg={msg} onDeleteMessage={onDeleteMessage} />
      ))}

      <div
        className="typing-indicator"
        id="typingIndicator"
        style={isLoading ? { display: 'flex' } : undefined}
      >
        <IconSpinner size={16} />
        Thinking...
      </div>
    </div>
  );
}
