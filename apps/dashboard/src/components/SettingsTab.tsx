import { useEffect, useState, type FormEvent } from 'react';
import type { AiProviderName, TenantDTO } from '@ai-bot/shared';
import { api } from '../api';

interface Props {
  tenant: TenantDTO;
  onTenantUpdated: (t: TenantDTO) => void;
}

export function SettingsTab({ tenant, onTenantUpdated }: Props) {
  const [botName, setBotName] = useState(tenant.botName);
  const [systemPrompt, setSystemPrompt] = useState(tenant.systemPrompt);
  const [aiProvider, setAiProvider] = useState<AiProviderName>(tenant.aiProvider);
  const [originsText, setOriginsText] = useState(tenant.allowedOrigins.join('\n'));
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [calStatus, setCalStatus] = useState<{
    connected: boolean;
    configured: boolean;
  } | null>(null);

  useEffect(() => {
    api.getGoogleCalendarStatus().then(setCalStatus).catch(() => {});
  }, []);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const allowedOrigins = originsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.updateTenant({
        botName,
        systemPrompt,
        aiProvider,
        allowedOrigins,
      });
      onTenantUpdated(res.tenant);
      setStatusMsg('ההגדרות נשמרו בהצלחה ב־AWS RDS!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בשמירת הגדרות');
    } finally {
      setSaving(false);
    }
  }

  async function handleRotateKey() {
    if (!confirm('החלפת API Key תנתק אתרים קיימים עד שתעדכנו בהם את המפתח החדש. להמשיך?')) {
      return;
    }
    const res = await api.rotateApiKey();
    onTenantUpdated(res.tenant);
    setStatusMsg('מפתח ה־Widget API הוחלף בהצלחה.');
  }

  async function handleConnectCalendar() {
    setError(null);
    try {
      const { url } = await api.getGoogleAuthUrl();
      window.open(url, '_blank', 'width=560,height=680');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google OAuth אינו מוגדר בשרת');
    }
  }

  async function handleDisconnectCalendar() {
    await api.disconnectGoogleCalendar();
    setCalStatus((prev) => (prev ? { ...prev, connected: false } : null));
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">הגדרות ויומן</h1>
          <p className="page-subtitle">
            ניהול מנוע ה־AI, אבטחת Per-Tenant CORS, חיבור Google Calendar OAuth 2.0 ומפתח הווידג׳ט.
          </p>
        </div>
      </header>

      {error && (
        <div className="alert alert-error">
          <span className="icon sm">error</span>
          <span>{error}</span>
        </div>
      )}
      {statusMsg && (
        <div className="alert alert-success">
          <span className="icon sm">check_circle</span>
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="grid-12">
        <section className="col-7 card">
          <header className="card-header">
            <h2 className="card-title">
              <span className="icon" style={{ color: 'var(--primary)' }}>tune</span>
              <span>הגדרות מנוע AI ו־CORS</span>
            </h2>
          </header>

          <form onSubmit={handleSave}>
            <div className="field">
              <label>שם הבוט</label>
              <input
                className="input"
                type="text"
                value={botName}
                onChange={(e) => setBotName(e.target.value)}
              />
            </div>

            <div className="field">
              <label>ספק AI</label>
              <select
                className="input"
                value={aiProvider}
                onChange={(e) => setAiProvider(e.target.value as AiProviderName)}
              >
                <option value="gemini">Google Gemini (ברירת מחדל)</option>
                <option value="openai">OpenAI (GPT-4o-mini)</option>
              </select>
            </div>

            <div className="field">
              <label>הנחיות מערכת (System Prompt)</label>
              <textarea
                className="input"
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
              />
            </div>

            <div className="field">
              <label>
                דומיינים מורשים לווידג׳ט — Per-Tenant CORS (שורה לכל דומיין; ריק = הכל מותר בפיתוח)
              </label>
              <textarea
                className="input mono"
                dir="ltr"
                value={originsText}
                onChange={(e) => setOriginsText(e.target.value)}
                placeholder={'http://localhost:5173\nhttps://hazan-fences.vercel.app'}
              />
            </div>

            <button className="btn" disabled={saving}>
              <span className="icon sm">save</span>
              <span>{saving ? 'שומר...' : 'שמור הגדרות'}</span>
            </button>
          </form>
        </section>

        <div className="col-5 stack">
          <section className="card">
            <header className="card-header">
              <h2 className="card-title">
                <span className="icon" style={{ color: 'var(--success)' }}>event_available</span>
                <span>Google Calendar (OAuth 2.0)</span>
              </h2>
              <span className={`badge ${calStatus?.connected ? 'badge-success' : 'badge-warning'}`}>
                <span className={`dot ${calStatus?.connected ? 'dot-success' : 'dot-warning'}`} />
                {calStatus?.connected ? 'מחובר' : 'לא מחובר'}
              </span>
            </header>
            <p className="muted" style={{ marginTop: 0 }}>
              מאפשר לסוכן לבדוק זמינות ולשריין פגישות ישירות ביומן העסק דרך Tool Calling. טוקנים נשמרים מוצפנים ב־AES-256-GCM.
            </p>
            {calStatus?.connected ? (
              <button type="button" className="btn btn-danger" onClick={handleDisconnectCalendar}>
                <span className="icon sm">link_off</span>
                <span>נתק יומן</span>
              </button>
            ) : (
              <button type="button" className="btn" onClick={handleConnectCalendar}>
                <span className="icon sm">calendar_add_on</span>
                <span>חבר Google Calendar</span>
              </button>
            )}
          </section>

          <section className="card">
            <header className="card-header">
              <h2 className="card-title">
                <span className="icon" style={{ color: 'var(--primary)' }}>key</span>
                <span>אבטחת מפתח הווידג׳ט</span>
              </h2>
            </header>
            <p className="muted" style={{ marginTop: 0 }}>
              מפתח ציבורי לזיהוי העסק בלבד. ניתן להחליף אותו בכל רגע במקרה של שימוש לא מורשה.
            </p>
            <pre className="code-pre" style={{ marginBottom: 12 }}>
              {tenant.apiKey}
            </pre>
            <button type="button" className="btn btn-secondary" onClick={handleRotateKey}>
              <span className="icon sm">autorenew</span>
              <span>החלף מפתח (Rotate API Key)</span>
            </button>
          </section>
        </div>
      </div>
    </>
  );
}
