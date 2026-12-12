import { useEffect, useState, type FormEvent } from 'react';
import type { AuthUserDTO, TenantDTO } from '@ai-bot/shared';
import {
  api,
  getStoredToken,
  setActiveTenantId,
  setStoredToken,
} from './api';
import { AuthView } from './components/AuthView';
import { ConversationsTab } from './components/ConversationsTab';
import { DocumentsTab } from './components/DocumentsTab';
import { EmbedTab } from './components/EmbedTab';
import { SettingsTab } from './components/SettingsTab';

type Tab = 'documents' | 'conversations' | 'embed' | 'settings';

interface AdminTenantSummary extends TenantDTO {
  documentCount: number;
  conversationCount: number;
  userCount: number;
}

export function App() {
  const [user, setUser] = useState<AuthUserDTO | null>(null);
  const [tenant, setTenant] = useState<TenantDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('documents');
  const [conversationCount, setConversationCount] = useState<number>(0);

  // SUPER_ADMIN multi-project switcher state
  const [allTenants, setAllTenants] = useState<AdminTenantSummary[]>([]);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newBizName, setNewBizName] = useState('');
  const [newBotName, setNewBotName] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newOwnerPassword, setNewOwnerPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  async function hydrateSession() {
    const res = await api.me();
    setUser(res.user);
    setTenant(res.tenant);

    const convs = await api.listConversations().catch(() => ({ conversations: [] }));
    setConversationCount(convs.conversations.length);

    if (res.user.role === 'SUPER_ADMIN') {
      const list = await api.listAllTenants().catch(() => ({ tenants: [] }));
      setAllTenants(list.tenants);
    } else {
      setAllTenants([]);
    }
  }

  useEffect(() => {
    if (!getStoredToken()) {
      setLoading(false);
      return;
    }
    hydrateSession()
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSwitchTenant(targetId: string) {
    setSwitcherOpen(false);
    setActiveTenantId(targetId);
    try {
      await hydrateSession();
    } catch {
      setActiveTenantId(null);
    }
  }

  async function handleCreateClient(e: FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await api.createClientTenant({
        businessName: newBizName.trim(),
        ...(newBotName.trim() ? { botName: newBotName.trim() } : {}),
        ...(newOwnerEmail.trim()
          ? {
              ownerName: newOwnerName.trim(),
              ownerEmail: newOwnerEmail.trim(),
              ownerPassword: newOwnerPassword,
            }
          : {}),
      });
      setCreateModalOpen(false);
      setNewBizName('');
      setNewBotName('');
      setNewOwnerName('');
      setNewOwnerEmail('');
      setNewOwnerPassword('');
      await handleSwitchTenant(res.tenant.id);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'שגיאה ביצירת פרויקט');
    } finally {
      setCreating(false);
    }
  }

  if (loading) {
    return (
      <div className="auth-page">
        <span className="muted">טוען את לוח הניהול...</span>
      </div>
    );
  }

  if (!user || !tenant) {
    return (
      <AuthView
        onSuccess={(auth) => {
          setActiveTenantId(null);
          setUser(auth.user);
          setTenant(auth.tenant);
          void hydrateSession();
        }}
      />
    );
  }

  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] ?? '')
    .join('')
    .toUpperCase();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div>
          <div className="brand-row">
            <div className="brand-left">
              <div className="brand-mark">
                <span className="icon sm">smart_toy</span>
              </div>
              <div>
                <div className="brand-title">תבור AI</div>
                <div className="brand-sub">ניהול סוכן חכם</div>
              </div>
            </div>
            <span className="version-pill">v2.4</span>
          </div>

          <nav className="nav-list" aria-label="ניווט ראשי">
            <button
              type="button"
              className={`nav-item ${tab === 'documents' ? 'active' : ''}`}
              onClick={() => setTab('documents')}
            >
              <span className="nav-item-label">
                <span className={`icon ${tab === 'documents' ? 'fill' : ''}`}>
                  library_books
                </span>
                <span>מאגר ידע (RAG)</span>
              </span>
            </button>

            <button
              type="button"
              className={`nav-item ${tab === 'conversations' ? 'active' : ''}`}
              onClick={() => setTab('conversations')}
            >
              <span className="nav-item-label">
                <span className={`icon ${tab === 'conversations' ? 'fill' : ''}`}>
                  forum
                </span>
                <span>תיבת שיחות</span>
              </span>
              {conversationCount > 0 && (
                <span className="nav-count tabular">{conversationCount}</span>
              )}
            </button>

            <button
              type="button"
              className={`nav-item ${tab === 'embed' ? 'active' : ''}`}
              onClick={() => setTab('embed')}
            >
              <span className="nav-item-label">
                <span className={`icon ${tab === 'embed' ? 'fill' : ''}`}>
                  code_blocks
                </span>
                <span>הטמעה ותצוגה מקדימה</span>
              </span>
            </button>

            <button
              type="button"
              className={`nav-item ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
            >
              <span className="nav-item-label">
                <span className={`icon ${tab === 'settings' ? 'fill' : ''}`}>
                  calendar_month
                </span>
                <span>הגדרות ויומן</span>
              </span>
            </button>
          </nav>
        </div>

        <div className="sidebar-footer">
          {/* Multi-Project Switcher (Interactive for SUPER_ADMIN, Locked to own tenant for clients) */}
          <div className="switcher-wrap">
            {isSuperAdmin && switcherOpen && (
              <div className="switcher-menu">
                <div
                  className="muted"
                  style={{
                    fontSize: 11,
                    fontFamily: 'var(--font-headline)',
                    padding: '4px 10px',
                  }}
                >
                  כל הפרויקטים והלקוחות ({allTenants.length})
                </div>
                {allTenants.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`switcher-item ${t.id === tenant.id ? 'active' : ''}`}
                    onClick={() => handleSwitchTenant(t.id)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 13,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {t.name}
                      </div>
                      <div className="muted" style={{ fontSize: 11 }}>
                        {t.documentCount} מסמכים · {t.conversationCount} שיחות
                      </div>
                    </div>
                    {t.id === tenant.id && (
                      <span className="icon sm">check</span>
                    )}
                  </button>
                ))}
                <div
                  style={{
                    borderTop: '1px solid var(--surface-variant)',
                    marginTop: 4,
                    paddingTop: 4,
                  }}
                >
                  <button
                    type="button"
                    className="switcher-item"
                    style={{ color: 'var(--primary)', fontWeight: 600 }}
                    onClick={() => {
                      setSwitcherOpen(false);
                      setCreateModalOpen(true);
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="icon sm">add_circle</span>
                      <span>פרויקט / לקוח חדש</span>
                    </span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              className={`tenant-box ${isSuperAdmin ? 'clickable' : ''}`}
              onClick={() => {
                if (isSuperAdmin) setSwitcherOpen((o) => !o);
              }}
              title={
                isSuperAdmin
                  ? 'לחץ להחלפת פרויקט או הוספת לקוח חדש'
                  : tenant.name
              }
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span className="dot dot-success" />
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: 'var(--font-headline)',
                      fontSize: 12,
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {tenant.name}
                  </div>
                  <div className="muted" style={{ fontSize: 11 }}>
                    {isSuperAdmin
                      ? `Super Admin · ${allTenants.length} פרויקטים`
                      : 'תוכנית Pro · פעיל'}
                  </div>
                </div>
              </div>
              {isSuperAdmin && (
                <span className="icon sm" style={{ color: 'var(--on-surface-variant)' }}>
                  unfold_more
                </span>
              )}
            </button>
          </div>

          <div className="user-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div className="avatar">{initials || 'AI'}</div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontFamily: 'var(--font-headline)',
                    fontSize: 12,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {user.name}
                </div>
                <div
                  className="muted"
                  style={{
                    fontSize: 11,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {user.email}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn-icon"
              title="התנתק"
              aria-label="התנתק"
              onClick={() => {
                setStoredToken(null);
                setUser(null);
                setTenant(null);
              }}
            >
              <span className="icon sm">logout</span>
            </button>
          </div>
        </div>
      </aside>

      <main className={`main-area ${tab === 'conversations' ? 'flush' : ''}`}>
        {tab === 'documents' && (
          <DocumentsTab
            key={tenant.id}
            tenant={tenant}
            conversationCount={conversationCount}
          />
        )}
        {tab === 'conversations' && (
          <ConversationsTab
            key={tenant.id}
            onCountChange={setConversationCount}
          />
        )}
        {tab === 'embed' && (
          <EmbedTab
            key={tenant.id}
            tenant={tenant}
            onTenantUpdated={setTenant}
          />
        )}
        {tab === 'settings' && (
          <SettingsTab
            key={tenant.id}
            tenant={tenant}
            onTenantUpdated={setTenant}
          />
        )}
      </main>

      {/* Create New Client Project Modal (SUPER_ADMIN only) */}
      {createModalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setCreateModalOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="card-header">
              <h2 className="card-title">
                <span className="icon" style={{ color: 'var(--primary)' }}>
                  domain_add
                </span>
                <span>הקמת פרויקט / לקוח חדש</span>
              </h2>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setCreateModalOpen(false)}
              >
                <span className="icon sm">close</span>
              </button>
            </div>

            {createError && (
              <div className="alert alert-error">
                <span className="icon sm">error</span>
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateClient}>
              <div className="field">
                <label>שם העסק / הפרויקט *</label>
                <input
                  className="input"
                  type="text"
                  required
                  value={newBizName}
                  onChange={(e) => setNewBizName(e.target.value)}
                  placeholder="לדוגמה: מרפאת אסתטיקה ת״א"
                />
              </div>

              <div className="field">
                <label>שם הבוט (אופציונלי)</label>
                <input
                  className="input"
                  type="text"
                  value={newBotName}
                  onChange={(e) => setNewBotName(e.target.value)}
                  placeholder="נועה · עוזרת אישית"
                />
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--surface-variant)',
                  margin: '14px 0',
                  paddingTop: 12,
                }}
              >
                <div
                  className="muted"
                  style={{ fontSize: 12, marginBottom: 10 }}
                >
                  אופציונלי — יצירת משתמש כניסה מבודד ללקוח (יראה רק פרויקט זה):
                </div>
                <div className="field">
                  <label>שם בעל העסק</label>
                  <input
                    className="input"
                    type="text"
                    value={newOwnerName}
                    onChange={(e) => setNewOwnerName(e.target.value)}
                    placeholder="דניאל לוי"
                  />
                </div>
                <div className="field">
                  <label>אימייל ללקוח</label>
                  <input
                    className="input"
                    type="email"
                    dir="ltr"
                    value={newOwnerEmail}
                    onChange={(e) => setNewOwnerEmail(e.target.value)}
                    placeholder="client@business.co.il"
                  />
                </div>
                <div className="field">
                  <label>סיסמה ראשונית ללקוח (לפחות 8 תווים)</label>
                  <input
                    className="input"
                    type="password"
                    dir="ltr"
                    minLength={newOwnerEmail ? 8 : undefined}
                    value={newOwnerPassword}
                    onChange={(e) => setNewOwnerPassword(e.target.value)}
                  />
                </div>
              </div>

              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCreateModalOpen(false)}
                >
                  ביטול
                </button>
                <button type="submit" className="btn" disabled={creating}>
                  <span className="icon sm">add</span>
                  <span>{creating ? 'מקים...' : 'צור פרויקט ועבור אליו'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
