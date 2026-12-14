import { useState, type FormEvent } from 'react';
import type { TenantDTO } from '@ai-bot/shared';
import { API_BASE, api } from '../api';

interface Props {
  tenant: TenantDTO;
  onTenantUpdated: (t: TenantDTO) => void;
}

interface LiveMsg {
  role: 'user' | 'assistant';
  content: string;
}

const ACCENT_PRESETS = [
  { label: 'כחול קובלט', hex: '#0037B0' },
  { label: 'ירוק אמרלד', hex: '#006C4A' },
  { label: 'צפחה כהה', hex: '#283044' },
  { label: 'טרקוטה', hex: '#7F2500' },
];

export function EmbedTab({ tenant, onTenantUpdated }: Props) {
  const widgetScriptUrl =
    import.meta.env.VITE_WIDGET_URL ||
    (typeof window !== 'undefined' && window.location.hostname !== 'localhost'
      ? `${window.location.origin}/widget.iife.js`
      : 'http://localhost:5174/widget.iife.js');

  const [mode, setMode] = useState<'floating' | 'inline'>('floating');
  const [accent, setAccent] = useState('#0037B0');
  const [botNameDraft, setBotNameDraft] = useState(tenant.botName);
  const [savingName, setSavingName] = useState(false);
  const [copied, setCopied] = useState(false);

  const [messages, setMessages] = useState<LiveMsg[]>([
    {
      role: 'assistant',
      content: `שלום! אני ${tenant.botName}. אשמח לענות על שאלות מתוך מאגר הידע או לבדוק זמינות ביומן.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [toolNotice, setToolNotice] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | undefined>();

  const embedSnippet =
    mode === 'inline'
      ? `<div id="ai-bot-slot"></div>\n<script\n  src="${widgetScriptUrl}"\n  data-api-key="${tenant.apiKey}"\n  data-api-url="${API_BASE}"\n  data-container="#ai-bot-slot"\n  data-accent="${accent}"\n  async\n></script>`
      : `<script\n  src="${widgetScriptUrl}"\n  data-api-key="${tenant.apiKey}"\n  data-api-url="${API_BASE}"\n  data-accent="${accent}"\n  async\n></script>`;

  async function handleCopy() {
    await navigator.clipboard.writeText(embedSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleSaveBotName() {
    if (!botNameDraft.trim() || botNameDraft === tenant.botName) return;
    setSavingName(true);
    try {
      const res = await api.updateTenant({ botName: botNameDraft.trim() });
      onTenantUpdated(res.tenant);
    } finally {
      setSavingName(false);
    }
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || streaming) return;

    setInput('');
    setStreaming(true);
    setToolNotice(null);
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: text },
      { role: 'assistant', content: '' },
    ]);

    try {
      const res = await fetch(`${API_BASE}/api/v1/widget/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': tenant.apiKey,
        },
        body: JSON.stringify({
          message: text,
          visitorId: 'dashboard-preview',
          conversationId,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Stream error (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() ?? '';

        for (const block of blocks) {
          const ev = block.match(/^event:\s*(.+)$/m)?.[1]?.trim();
          const dataRaw = block.match(/^data:\s*(.+)$/m)?.[1];
          if (!ev || !dataRaw) continue;
          const payload = JSON.parse(dataRaw);

          if (ev === 'meta' && payload.conversationId) {
            setConversationId(payload.conversationId);
          } else if (ev === 'tool_call') {
            setToolNotice(
              payload.name === 'check_availability'
                ? 'בודק זמינות ביומן Google Calendar...'
                : payload.name === 'book_appointment'
                  ? 'משריין פגישה ביומן Google Calendar...'
                  : `מפעיל כלי: ${payload.name}...`,
            );
          } else if (ev === 'tool_result') {
            setToolNotice(null);
          } else if (ev === 'delta' && payload.text) {
            setMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              next[next.length - 1] = {
                ...last,
                content: last.content + payload.text,
              };
              return next;
            });
          }
        }
      }
    } catch (err) {
      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = {
          role: 'assistant',
          content: `שגיאה: ${err instanceof Error ? err.message : 'תקלה בחיבור'}`,
        };
        return next;
      });
    } finally {
      setStreaming(false);
      setToolNotice(null);
    }
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">הטמעה ותצוגה מקדימה</h1>
          <p className="page-subtitle">
            התאימו את מראה הווידג׳ט, העתיקו את קוד ההטמעה לאתר, ובדקו שיחה חיה בזמן אמת (SSE Streaming).
          </p>
        </div>
      </header>

      <div className="grid-12">
        {/* Right Column (5 cols): Customizer & Embed Script */}
        <div className="col-5 stack">
          <section className="card stack" style={{ gap: 18 }}>
            <div>
              <div style={{ fontFamily: 'var(--font-headline)', fontSize: 12, fontWeight: 500, marginBottom: 8 }}>
                מצב תצוגה באתר
              </div>
              <div className="segmented">
                <button
                  type="button"
                  className={mode === 'floating' ? 'active' : ''}
                  onClick={() => setMode('floating')}
                >
                  בועה צפה (Floating)
                </button>
                <button
                  type="button"
                  className={mode === 'inline' ? 'active' : ''}
                  onClick={() => setMode('inline')}
                >
                  מוטבע בדף (Inline)
                </button>
              </div>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label>שם הנציג בווידג׳ט</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  type="text"
                  value={botNameDraft}
                  onChange={(e) => setBotNameDraft(e.target.value)}
                />
                {botNameDraft.trim() !== tenant.botName && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={savingName}
                    onClick={handleSaveBotName}
                  >
                    {savingName ? '...' : 'שמור'}
                  </button>
                )}
              </div>
            </div>

            <div>
              <div style={{ fontFamily: 'var(--font-headline)', fontSize: 12, fontWeight: 500, marginBottom: 8 }}>
                ערכת צבעים ראשית
              </div>
              <div className="swatch-row">
                {ACCENT_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    aria-label={p.label}
                    title={p.label}
                    className={`swatch ${accent === p.hex ? 'active' : ''}`}
                    style={{ background: p.hex }}
                    onClick={() => setAccent(p.hex)}
                  />
                ))}
              </div>
            </div>
          </section>

          <section className="card stack" style={{ gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="card-title" style={{ fontSize: 14 }}>קוד הטמעה (&lt;script&gt;)</h2>
              <span className="mono muted" style={{ fontSize: 12 }}>HTML / React / Next.js</span>
            </div>
            <p className="muted" style={{ margin: 0 }}>
              הדביקו את התגית לפני סגירת <code className="mono">&lt;/body&gt;</code> באתר שלכם. הווידג׳ט מבודד ב־Shadow DOM.
            </p>
            <pre className="code-pre">{embedSnippet}</pre>
            <button type="button" className="btn" style={{ width: '100%' }} onClick={handleCopy}>
              <span className="icon sm">{copied ? 'check' : 'content_copy'}</span>
              <span>{copied ? 'הועתק ללוח!' : 'העתק קוד הטמעה'}</span>
            </button>
          </section>
        </div>

        {/* Left Column (7 cols): Simulated Browser + Live Preview */}
        <section className="col-7 browser-frame" aria-label="תצוגה מקדימה חיה">
          <div className="browser-bar">
            <div className="browser-dots">
              <span />
              <span />
              <span />
            </div>
            <div className="browser-url">https://{tenant.slug}.co.il</div>
            <span className="badge badge-success">Live Preview</span>
          </div>

          <div className={`preview-stage ${mode === 'inline' ? 'inline' : ''}`}>
            <div className="preview-widget">
              {mode === 'floating' ? (
                <header
                  style={{
                    background: accent,
                    color: '#fff',
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span className="icon sm">smart_toy</span>
                    </div>
                    <div>
                      <div style={{ fontFamily: 'var(--font-headline)', fontWeight: 600, fontSize: 14 }}>
                        {botNameDraft || tenant.botName}
                      </div>
                      <div style={{ fontSize: 12, opacity: 0.9, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="dot" style={{ background: '#82F5C1' }} />
                        מחובר כעת · זמן תגובה מיידי
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="אפס שיחה"
                    onClick={() => {
                      setConversationId(undefined);
                      setMessages([
                        {
                          role: 'assistant',
                          content: `שלום! אני ${botNameDraft || tenant.botName}. איך אוכל לעזור היום?`,
                        },
                      ]);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#fff',
                      cursor: 'pointer',
                      opacity: 0.85,
                    }}
                  >
                    <span className="icon sm">refresh</span>
                  </button>
                </header>
              ) : (
                <header
                  style={{
                    background: '#fff',
                    borderBottom: '1px solid var(--outline-variant)',
                    padding: '14px 18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 999,
                        background: accent,
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span className="icon sm">smart_toy</span>
                    </div>
                    <div>
                      <div style={{ fontFamily: 'var(--font-headline)', fontWeight: 600, fontSize: 14 }}>
                        {botNameDraft || tenant.botName}
                      </div>
                      <div className="muted" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="dot dot-success" />
                        מענה מיידי ותיאום פגישות
                      </div>
                    </div>
                  </div>
                  <span className="badge badge-neutral">
                    <span className="icon xs" style={{ color: 'var(--success)' }}>event_available</span>
                    Google Calendar
                  </span>
                </header>
              )}

              <div
                style={{
                  padding: 16,
                  background: 'var(--surface)',
                  minHeight: 300,
                  maxHeight: 340,
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                {messages.map((m, i) => (
                  <div key={i} className={`msg-row ${m.role}`}>
                    <div
                      className={`bubble ${m.role}`}
                      style={m.role === 'user' ? { background: accent } : undefined}
                    >
                      {m.content || (streaming && i === messages.length - 1 ? '...' : '')}
                    </div>
                  </div>
                ))}

                {toolNotice && (
                  <div className="msg-row assistant">
                    <span className="tool-pill">
                      <span className="icon xs spin" style={{ color: accent }}>sync</span>
                      <span>{toolNotice}</span>
                    </span>
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSend}
                style={{
                  padding: 12,
                  background: '#fff',
                  borderTop: '1px solid var(--surface-variant)',
                  display: 'flex',
                  gap: 8,
                }}
              >
                <input
                  className="input"
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="כתבו הודעה לבדיקה חיה..."
                />
                <button
                  type="submit"
                  className="btn"
                  disabled={streaming}
                  style={{ background: accent, padding: '0 14px' }}
                >
                  <span className="icon sm">send</span>
                </button>
              </form>
            </div>

            {mode === 'floating' && (
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 999,
                  background: accent,
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 10px 24px rgba(0, 55, 176, 0.28)',
                }}
              >
                <span className="icon">keyboard_arrow_down</span>
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
