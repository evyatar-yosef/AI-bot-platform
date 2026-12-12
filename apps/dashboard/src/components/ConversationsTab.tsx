import { useEffect, useState } from 'react';
import { api } from '../api';

interface ConversationSummary {
  id: string;
  visitorId: string;
  messageCount: number;
  lastMessage: string | null;
  updatedAt: string;
}

interface MessageItem {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

interface Props {
  onCountChange?: (count: number) => void;
}

export function ConversationsTab({ onCountChange }: Props) {
  const [list, setList] = useState<ConversationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    api.listConversations().then((res) => {
      setList(res.conversations);
      onCountChange?.(res.conversations.length);
      if (res.conversations.length > 0) {
        setSelectedId(res.conversations[0].id);
      }
    });
  }, [onCountChange]);

  useEffect(() => {
    if (!selectedId) return;
    api.getConversationMessages(selectedId).then((res) => {
      setMessages(res.messages);
    });
  }, [selectedId]);

  const filtered = list.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.visitorId.toLowerCase().includes(q) ||
      (c.lastMessage ?? '').toLowerCase().includes(q)
    );
  });

  const activeConv = list.find((c) => c.id === selectedId) ?? null;

  return (
    <div className="inbox-grid">
      {/* Master List */}
      <section className="inbox-list-pane" aria-label="רשימת שיחות">
        <header className="inbox-list-head">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h1 className="page-title" style={{ fontSize: 20 }}>תיבת שיחות</h1>
            <span className="badge badge-neutral tabular">{list.length} שיחות</span>
          </div>

          <div className="search-wrap">
            <span className="icon sm">search</span>
            <input
              className="input"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="חיפוש לפי מזהה מבקר או הודעה..."
            />
          </div>
        </header>

        <div className="conv-list">
          {filtered.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center' }} className="muted">
              עדיין אין שיחות. נסו לשלוח הודעה לבוט בלשונית ״הטמעה ותצוגה מקדימה״!
            </div>
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`conv-item ${selectedId === c.id ? 'active' : ''}`}
                onClick={() => setSelectedId(c.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="dot dot-success" />
                    <span className="mono" style={{ fontSize: 12, fontWeight: 600 }}>
                      #{c.visitorId.slice(-8).toUpperCase()}
                    </span>
                  </div>
                  <span className="muted tabular" style={{ fontSize: 12 }}>
                    {new Date(c.updatedAt).toLocaleTimeString('he-IL', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p
                  className="muted"
                  style={{
                    margin: 0,
                    overflow: 'hidden',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                  }}
                >
                  {c.lastMessage || 'שיחה חדשה'}
                </p>
                <div className="row" style={{ gap: 6 }}>
                  <span className="badge badge-neutral">{c.messageCount} הודעות</span>
                  <span className="badge badge-success">נענה ע״י AI</span>
                </div>
              </button>
            ))
          )}
        </div>
      </section>

      {/* Detail Transcript */}
      <section className="inbox-detail-pane" aria-label="תמלול שיחה מלא">
        {activeConv ? (
          <>
            <header className="inbox-detail-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="avatar mono" style={{ width: 40, height: 40 }}>
                  {activeConv.visitorId.slice(-2).toUpperCase()}
                </div>
                <div>
                  <div className="row" style={{ gap: 8 }}>
                    <strong className="mono" style={{ fontSize: 15 }}>
                      #{activeConv.visitorId.slice(-8).toUpperCase()}
                    </strong>
                    <span className="badge badge-success">פעיל · AWS RDS</span>
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    מזהה מבקר: {activeConv.visitorId} · עודכן ב־
                    {new Date(activeConv.updatedAt).toLocaleString('he-IL')}
                  </div>
                </div>
              </div>
            </header>

            <div className="transcript-scroll">
              {messages.map((m) => {
                const isUser = m.role === 'user';
                return (
                  <div
                    key={m.id}
                    className={`msg-row ${isUser ? 'user' : 'assistant'}`}
                  >
                    <div className={`bubble ${isUser ? 'user' : 'assistant'}`}>
                      {m.content}
                    </div>
                    <span className="msg-meta tabular">
                      {isUser ? 'מבקר באתר' : 'סוכן AI'} ·{' '}
                      {new Date(m.createdAt).toLocaleTimeString('he-IL', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            className="muted"
          >
            בחרו שיחה מהרשימה כדי לצפות בתמלול המלא.
          </div>
        )}
      </section>
    </div>
  );
}
