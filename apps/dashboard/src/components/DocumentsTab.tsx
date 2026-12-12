import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import type { DocumentDTO, RagSearchResponse, TenantDTO } from '@ai-bot/shared';
import { api } from '../api';

interface Props {
  tenant: TenantDTO;
  conversationCount: number;
}

export function DocumentsTab({ tenant, conversationCount }: Props) {
  const [docs, setDocs] = useState<DocumentDTO[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [calConnected, setCalConnected] = useState(false);

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchLatencyMs, setSearchLatencyMs] = useState<number | null>(null);
  const [searchResult, setSearchResult] = useState<RagSearchResponse | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const ragInputRef = useRef<HTMLInputElement>(null);

  async function loadDocs() {
    try {
      const [docRes, calRes] = await Promise.all([
        api.listDocuments(),
        api.getGoogleCalendarStatus().catch(() => ({ connected: false })),
      ]);
      setDocs(docRes.documents);
      setCalConnected(calRes.connected);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בטעינת מסמכים');
    }
  }

  useEffect(() => {
    void loadDocs();
  }, []);

  async function processFile(selectedFile: File) {
    setUploading(true);
    setError(null);
    try {
      await api.uploadDocument(selectedFile, selectedFile.name.replace(/\.[^.]+$/, ''));
      await loadDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בהעלאת הקובץ');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) void processFile(dropped);
  }

  async function handleDelete(id: string) {
    if (!confirm('למחוק את המסמך מ־AWS S3 וממאגר הידע?')) return;
    try {
      await api.deleteDocument(id);
      await loadDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה במחיקת מסמך');
    }
  }

  async function handleSearch(e?: FormEvent, overrideQuery?: string) {
    e?.preventDefault();
    const q = (overrideQuery ?? query).trim();
    if (!q) return;
    setSearching(true);
    setError(null);
    const t0 = performance.now();
    try {
      const res = await api.searchDocuments(q);
      setSearchLatencyMs(Math.round(performance.now() - t0));
      setSearchResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בחיפוש RAG');
    } finally {
      setSearching(false);
    }
  }

  const totalChunks = docs.reduce((sum, d) => sum + d.chunkCount, 0);
  const readyDocs = docs.filter((d) => d.status === 'READY').length;

  function fileIcon(fileName: string) {
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.pdf')) return 'picture_as_pdf';
    if (lower.endsWith('.md')) return 'markdown';
    return 'article';
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">מאגר ידע (RAG)</h1>
          <p className="page-subtitle">
            ניהול מסמכי המקור של הסוכן ב־AWS S3, בקרת אינדוקס מקטעים ב־pgvector ובדיקת איכות השליפה בזמן אמת.
          </p>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => ragInputRef.current?.focus()}
          >
            <span className="icon sm">science</span>
            <span>בדיקת שליפה</span>
          </button>
          <button
            type="button"
            className="btn"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <span className="icon sm">upload_file</span>
            <span>{uploading ? 'מעלה ומאנדקס...' : 'העלה מסמכים'}</span>
          </button>
        </div>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,.md,.csv"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void processFile(f);
        }}
      />

      {error && (
        <div className="alert alert-error">
          <span className="icon sm">error</span>
          <span>{error}</span>
        </div>
      )}

      {/* Top KPI Strip */}
      <section className="kpi-grid" aria-label="מדדי מערכת">
        <article className="kpi-card">
          <div className="kpi-head">
            <span>מסמכים פעילים</span>
            <span className="icon sm" style={{ color: 'var(--primary)' }}>description</span>
          </div>
          <div className="kpi-val-row">
            <span className="kpi-value tabular">{readyDocs}</span>
            <span className="mono" style={{ fontSize: 12, color: 'var(--success)' }}>
              {totalChunks} מקטעים
            </span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span>סה״כ שיחות</span>
            <span className="icon sm" style={{ color: 'var(--primary)' }}>chat_bubble_outline</span>
          </div>
          <div className="kpi-val-row">
            <span className="kpi-value tabular">{conversationCount}</span>
            <span className="muted" style={{ fontSize: 12 }}>נשמר ב־AWS RDS</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span>סטטוס סנכרון יומן</span>
            <span className="icon sm" style={{ color: calConnected ? 'var(--success)' : 'var(--warning)' }}>
              event_available
            </span>
          </div>
          <div className="kpi-val-row" style={{ alignItems: 'center' }}>
            <span className={`badge ${calConnected ? 'badge-success' : 'badge-warning'}`}>
              <span className={`dot ${calConnected ? 'dot-success' : 'dot-warning'}`} />
              {calConnected ? 'מחובר' : 'ממתין לחיבור'}
            </span>
            <span className="muted" style={{ fontSize: 12 }}>Google Calendar</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span>מודל AI פעיל</span>
            <span className="icon sm" style={{ color: 'var(--primary)' }}>neurology</span>
          </div>
          <div className="kpi-val-row">
            <span className="kpi-value mono" style={{ fontSize: 18 }}>
              {tenant.aiProvider === 'openai' ? 'GPT-4o-mini' : 'Gemini 3.5'}
            </span>
            <span className="muted" style={{ fontSize: 12 }}>Streaming SSE</span>
          </div>
        </article>
      </section>

      {/* Main 12-col Split: 7 cols Dropzone + Table | 5 cols Test RAG */}
      <div className="grid-12">
        <div className="col-7 stack">
          <section
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <div className="dropzone-icon">
              <span className="icon">cloud_upload</span>
            </div>
            <div style={{ fontFamily: 'var(--font-headline)', fontWeight: 600, marginBottom: 4 }}>
              גררו לכאן קבצים להעלאה למאגר הידע, או{' '}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--primary)',
                  fontWeight: 700,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  fontSize: 'inherit',
                  padding: 0,
                  textDecoration: 'underline',
                }}
              >
                בחרו קובץ מהמחשב
              </button>
            </div>
            <p className="muted" style={{ margin: '0 0 12px' }}>
              המערכת מעלה מוצפן ל־AWS S3, מחלקת למקטעים ומייצרת וקטורים ב־pgvector.
            </p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <span className="badge badge-neutral mono">PDF</span>
              <span className="badge badge-neutral mono">TXT</span>
              <span className="badge badge-neutral mono">MD</span>
              <span className="muted" style={{ fontSize: 12 }}>עד 10MB לקובץ</span>
            </div>
          </section>

          <section className="card flush">
            <header className="card-header">
              <div className="row">
                <h2 className="card-title">מסמכים במאגר</h2>
                <span className="badge badge-neutral tabular">{docs.length}</span>
              </div>
              <span className="muted tabular">סה״כ {totalChunks} מקטעים פעילים</span>
            </header>

            {docs.length === 0 ? (
              <div style={{ padding: 28, textAlign: 'center' }} className="muted">
                עדיין לא הועלו מסמכים. גררו קובץ PDF או TXT לאזור ההעלאה למעלה כדי להתחיל!
              </div>
            ) : (
              <div className="table-wrap">
                <table className="stitch-table">
                  <thead>
                    <tr>
                      <th>שם המסמך</th>
                      <th>סטטוס</th>
                      <th>מקטעים</th>
                      <th>עודכן</th>
                      <th style={{ textAlign: 'left' }}>פעולה</th>
                    </tr>
                  </thead>
                  <tbody>
                    {docs.map((doc) => (
                      <tr key={doc.id}>
                        <td style={{ maxWidth: 230 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span
                              className="icon sm"
                              style={{
                                color:
                                  doc.status === 'FAILED'
                                    ? 'var(--error)'
                                    : 'var(--primary)',
                              }}
                            >
                              {fileIcon(doc.fileName)}
                            </span>
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                              title={doc.fileName}
                            >
                              {doc.title}
                            </span>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              doc.status === 'READY'
                                ? 'badge-success'
                                : doc.status === 'FAILED'
                                  ? 'badge-error'
                                  : 'badge-warning'
                            }`}
                          >
                            <span
                              className={`dot ${
                                doc.status === 'READY'
                                  ? 'dot-success'
                                  : doc.status === 'FAILED'
                                    ? 'dot-error'
                                    : 'dot-warning'
                              }`}
                            />
                            {doc.status === 'READY'
                              ? 'מוכן'
                              : doc.status === 'FAILED'
                                ? 'נכשל'
                                : 'בעיבוד'}
                          </span>
                        </td>
                        <td className="mono">{doc.chunkCount}</td>
                        <td className="muted tabular" style={{ whiteSpace: 'nowrap' }}>
                          {new Date(doc.createdAt).toLocaleDateString('he-IL')}
                        </td>
                        <td style={{ textAlign: 'left' }}>
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label="מחק מסמך"
                            onClick={() => handleDelete(doc.id)}
                          >
                            <span className="icon sm">delete</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Left Column (5 cols): Interactive Test RAG */}
        <section className="col-5 card stack" style={{ gap: 16 }}>
          <header className="card-header" style={{ marginBottom: 0 }}>
            <h2 className="card-title">
              <span className="icon" style={{ color: 'var(--primary)' }}>manage_search</span>
              <span>בדיקת שליפה (Test RAG)</span>
            </h2>
            <span className="badge badge-neutral mono">Top-K: 4</span>
          </header>

          <form onSubmit={(e) => handleSearch(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                ref={ragInputRef}
                className="input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="הקלידו שאלת לקוח לבדיקת תשובה..."
              />
              <button className="btn" type="submit" disabled={searching || !query.trim()}>
                {searching ? 'בודק...' : 'בדוק'}
              </button>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button
                type="button"
                className="chip"
                onClick={() => {
                  const q = 'מה השירותים והמחירים שלכם?';
                  setQuery(q);
                  void handleSearch(undefined, q);
                }}
              >
                שירותים ומחירים
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => {
                  const q = 'מה שעות הפעילות ואיך יוצרים קשר?';
                  setQuery(q);
                  void handleSearch(undefined, q);
                }}
              >
                שעות פעילות ויצירת קשר
              </button>
            </div>
          </form>

          {searchResult ? (
            <>
              {searchResult.answer && (
                <div
                  style={{
                    borderRadius: 10,
                    background: 'var(--surface-low)',
                    border: '1px solid var(--surface-variant)',
                    padding: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span
                      style={{
                        color: 'var(--primary)',
                        fontFamily: 'var(--font-headline)',
                        fontSize: 12,
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span className="icon sm">auto_awesome</span>
                      תשובת הסוכן
                    </span>
                    {searchLatencyMs !== null && (
                      <span className="mono muted" style={{ fontSize: 12 }}>
                        {searchLatencyMs}ms
                      </span>
                    )}
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
                    {searchResult.answer}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="muted" style={{ fontFamily: 'var(--font-headline)', fontSize: 12 }}>
                  מקורות מצוטטים (Source Snippets — {searchResult.chunks.length})
                </div>
                {searchResult.chunks.map((c) => (
                  <article
                    key={c.id}
                    style={{
                      borderRadius: 8,
                      border: '1px solid var(--outline-variant)',
                      background: 'var(--surface-lowest)',
                      padding: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 12, fontFamily: 'var(--font-headline)' }}>
                        {c.documentTitle}
                      </strong>
                      <span
                        className={`badge mono ${
                          c.similarity >= 0.7 ? 'badge-success' : 'badge-primary'
                        }`}
                      >
                        {(c.similarity * 100).toFixed(1)}%
                      </span>
                    </div>
                    <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                      {c.content}
                    </p>
                  </article>
                ))}
              </div>
            </>
          ) : (
            <div
              style={{
                borderRadius: 10,
                background: 'var(--surface-low)',
                border: '1px solid var(--surface-variant)',
                padding: 18,
                textAlign: 'center',
              }}
              className="muted"
            >
              שאלו שאלה למעלה כדי לראות בזמן אמת אילו מקטעים נשלפים מ־pgvector ואיך Gemini מנסח את התשובה.
            </div>
          )}
        </section>
      </div>
    </>
  );
}
