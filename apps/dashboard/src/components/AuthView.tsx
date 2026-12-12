import { useState, type FormEvent } from 'react';
import type { AuthResponse } from '@ai-bot/shared';
import { api, setStoredToken } from '../api';

interface Props {
  onSuccess: (auth: AuthResponse) => void;
}

export function AuthView({ onSuccess }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [businessName, setBusinessName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await api.register({ businessName, name, email, password })
          : await api.login({ email, password });
      setStoredToken(res.token);
      onSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בהתחברות');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-left" style={{ marginBottom: 20 }}>
          <div className="brand-mark">
            <span className="icon sm">smart_toy</span>
          </div>
          <div>
            <div className="brand-title">תבור AI</div>
            <div className="brand-sub">פלטפורמת סוכני AI וזימון תורים לעסקים</div>
          </div>
        </div>

        <h1 className="page-title" style={{ fontSize: 20, marginBottom: 6 }}>
          {mode === 'login' ? 'התחברות ללוח הניהול' : 'פתיחת חשבון עסק חדש'}
        </h1>
        <p className="muted" style={{ marginTop: 0, marginBottom: 20 }}>
          {mode === 'login'
            ? 'הזינו את פרטי החשבון לניהול מאגר הידע, השיחות והווידג׳ט.'
            : 'הקימו סוכן AI מבודד לעסק שלכם תוך פחות מדקה.'}
        </p>

        {error && (
          <div className="alert alert-error">
            <span className="icon sm">error</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <div className="field">
                <label>שם העסק</label>
                <input
                  className="input"
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="לדוגמה: חזן גדרות"
                />
              </div>
              <div className="field">
                <label>שם מלא</label>
                <input
                  className="input"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="אביתר יוסף"
                />
              </div>
            </>
          )}

          <div className="field">
            <label>כתובת אימייל</label>
            <input
              className="input"
              type="email"
              required
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@business.co.il"
            />
          </div>

          <div className="field">
            <label>סיסמה (לפחות 8 תווים)</label>
            <input
              className="input"
              type="password"
              required
              minLength={8}
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button className="btn" style={{ width: '100%', marginTop: 6 }} disabled={loading}>
            <span className="icon sm">{mode === 'login' ? 'login' : 'rocket_launch'}</span>
            <span>
              {loading
                ? 'מעבד...'
                : mode === 'login'
                  ? 'התחבר למערכת'
                  : 'צור עסק והתחל'}
            </span>
          </button>
        </form>

        <div style={{ marginTop: 18, textAlign: 'center', paddingTop: 14, borderTop: '1px solid var(--surface-variant)' }}>
          <button
            type="button"
            className="chip"
            style={{ fontSize: 13, padding: '6px 14px' }}
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setError(null);
            }}
          >
            {mode === 'login'
              ? 'עדיין אין לכם חשבון? הירשמו כעסק חדש'
              : 'כבר רשומים? חזרו למסך ההתחברות'}
          </button>
        </div>
      </div>
    </div>
  );
}
