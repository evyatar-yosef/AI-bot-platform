/**
 * Self-contained Embeddable AI Chat Widget (Shadow DOM) — Tavor AI Design System.
 * Supports both Floating Bubble (default) and Inline Embedded (data-container) modes,
 * plus custom brand accent color (data-accent="#0037B0").
 */

(function initAiBotWidget() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.getElementById('ai-bot-widget-host')) return;

  const currentScript =
    (document.currentScript as HTMLScriptElement | null) ||
    (document.querySelector('script[data-api-key]') as HTMLScriptElement | null);

  const apiKey = currentScript?.getAttribute('data-api-key')?.trim() || '';
  const apiUrl = (
    currentScript?.getAttribute('data-api-url')?.trim() || 'http://localhost:4000'
  ).replace(/\/$/, '');
  const containerSelector =
    currentScript?.getAttribute('data-container')?.trim() || '';
  const rawAccent = currentScript?.getAttribute('data-accent')?.trim() || '#0037B0';
  const accent = /^#[0-9a-fA-F]{3,8}$/.test(rawAccent) ? rawAccent : '#0037B0';

  if (!apiKey) {
    console.warn('[Tavor AI Widget] Missing data-api-key attribute on <script> tag.');
    return;
  }

  // Inject Heebo + Assistant fonts once into document head for crisp Hebrew typography
  if (!document.getElementById('tavor-ai-fonts')) {
    const link = document.createElement('link');
    link.id = 'tavor-ai-fonts';
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Assistant:wght@400;500;600;700&family=Heebo:wght@500;600;700&display=swap';
    document.head.appendChild(link);
  }

  const STORAGE_VISITOR_KEY = `aibot_visitor_${apiKey.slice(-8)}`;
  const STORAGE_CONV_KEY = `aibot_conv_${apiKey.slice(-8)}`;

  function getOrCreateVisitorId(): string {
    try {
      let id = localStorage.getItem(STORAGE_VISITOR_KEY);
      if (!id) {
        id = `v_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
        localStorage.setItem(STORAGE_VISITOR_KEY, id);
      }
      return id;
    } catch {
      return `v_${Date.now()}`;
    }
  }

  const visitorId = getOrCreateVisitorId();
  let conversationId: string | undefined;
  try {
    conversationId = localStorage.getItem(STORAGE_CONV_KEY) || undefined;
  } catch {
    conversationId = undefined;
  }

  const targetContainer = containerSelector
    ? document.querySelector(containerSelector)
    : null;
  const isInline = Boolean(targetContainer);

  const host = document.createElement('div');
  host.id = 'ai-bot-widget-host';
  host.style.all = 'initial';
  if (isInline) {
    host.style.display = 'block';
    host.style.width = '100%';
    targetContainer!.appendChild(host);
  } else {
    document.body.appendChild(host);
  }

  const shadow = host.attachShadow({ mode: 'open' });

  const botSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/></svg>`;
  const sendSvg = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`;
  const chatSvg = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
  const closeSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  const calSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
  const syncSvg = `<svg class="spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>`;

  shadow.innerHTML = `
    <style>
      :host {
        --accent: ${accent};
        --surface: #FAF8FF;
        --card: #FFFFFF;
        --tint: #F2F3FF;
        --border: #C4C5D7;
        --border-soft: #E0E1F4;
        --text: #131B2E;
        --muted: #434655;
        --success: #006C4A;
        ${
          isInline
            ? 'display: block; width: 100%; max-width: 780px; margin: 16px auto;'
            : 'position: fixed; bottom: 22px; right: 22px; z-index: 2147483647;'
        }
        font-family: 'Assistant', 'Segoe UI', system-ui, sans-serif;
        direction: rtl;
        color: var(--text);
        -webkit-font-smoothing: antialiased;
      }
      * { box-sizing: border-box; }
      @keyframes spin { to { transform: rotate(360deg); } }
      @keyframes bounce {
        0%, 80%, 100% { transform: translateY(0); opacity: 0.45; }
        40% { transform: translateY(-4px); opacity: 1; }
      }
      .spin { animation: spin 1s linear infinite; }

      .launcher {
        ${isInline ? 'display: none;' : 'display: flex;'}
        width: 56px;
        height: 56px;
        border-radius: 9999px;
        border: none;
        background: var(--accent);
        color: #FFFFFF;
        cursor: pointer;
        box-shadow: 0 12px 28px rgba(19, 27, 46, 0.24);
        align-items: center;
        justify-content: center;
        transition: transform 120ms ease-out, opacity 120ms ease-out;
      }
      .launcher:hover { transform: scale(1.05); }

      .panel {
        ${
          isInline
            ? 'display: flex; position: relative; width: 100%; height: 470px;'
            : 'display: none; position: absolute; bottom: 70px; right: 0; width: 380px; max-width: calc(100vw - 28px); height: 520px; max-height: calc(100vh - 108px); box-shadow: 0 22px 54px rgba(19, 27, 46, 0.18);'
        }
        background: var(--card);
        border: 1px solid var(--border);
        border-radius: 16px;
        flex-direction: column;
        overflow: hidden;
      }
      .panel.open { display: flex; }

      .header {
        ${
          isInline
            ? 'background: var(--card); color: var(--text); border-bottom: 1px solid var(--border); padding: 14px 20px;'
            : 'background: var(--accent); color: #FFFFFF; padding: 14px 16px;'
        }
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .header-left {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }
      .avatar-wrap {
        position: relative;
        width: 38px;
        height: 38px;
        border-radius: 9999px;
        background: ${isInline ? 'var(--accent)' : '#FFFFFF'};
        color: ${isInline ? '#FFFFFF' : 'var(--accent)'};
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .online-dot {
        position: absolute;
        bottom: -1px;
        left: -1px;
        width: 10px;
        height: 10px;
        border-radius: 9999px;
        background: var(--success);
        border: 2px solid ${isInline ? '#FFFFFF' : 'var(--accent)'};
      }
      .title {
        font-family: 'Heebo', 'Segoe UI', sans-serif;
        font-weight: 600;
        font-size: 14px;
        line-height: 1.25;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .subtitle {
        font-size: 12px;
        color: ${isInline ? 'var(--muted)' : 'rgba(255,255,255,0.88)'};
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 1px;
      }
      .inline-dot {
        width: 6px;
        height: 6px;
        border-radius: 9999px;
        background: var(--success);
        display: inline-block;
      }
      .cal-pill {
        ${isInline ? 'display: inline-flex;' : 'display: none;'}
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 9999px;
        background: var(--tint);
        color: var(--muted);
        font-family: 'Heebo', sans-serif;
        font-size: 11px;
        font-weight: 500;
        white-space: nowrap;
      }
      .cal-pill svg { color: var(--success); }
      .close-btn {
        ${isInline ? 'display: none;' : 'display: flex;'}
        width: 32px;
        height: 32px;
        border-radius: 9999px;
        border: none;
        background: transparent;
        color: #FFFFFF;
        cursor: pointer;
        align-items: center;
        justify-content: center;
        transition: background 120ms ease-out;
      }
      .close-btn:hover { background: rgba(255, 255, 255, 0.16); }

      .messages {
        flex: 1;
        overflow-y: auto;
        padding: 16px;
        background: var(--surface);
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .msg {
        max-width: 84%;
        padding: 10px 14px;
        border-radius: 12px;
        font-size: 14px;
        line-height: 1.55;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .msg.user {
        align-self: flex-start;
        background: var(--accent);
        color: #FFFFFF;
        border-top-right-radius: 4px;
      }
      .msg.assistant {
        align-self: flex-end;
        background: var(--card);
        color: var(--text);
        border: 1px solid var(--border);
        border-top-left-radius: 4px;
      }

      .tool-pill {
        align-self: flex-end;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 6px 12px;
        border-radius: 9999px;
        background: var(--card);
        border: 1px solid var(--border);
        color: var(--muted);
        font-family: 'Heebo', sans-serif;
        font-size: 11px;
        font-weight: 500;
      }
      .tool-pill svg { color: var(--accent); }

      .typing {
        align-self: flex-end;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 10px 14px;
        border-radius: 12px;
        border-top-left-radius: 4px;
        background: var(--card);
        border: 1px solid var(--border);
      }
      .typing span {
        width: 6px;
        height: 6px;
        border-radius: 9999px;
        background: #747686;
        animation: bounce 1.1s infinite ease-in-out;
      }
      .typing span:nth-child(2) { animation-delay: 0.14s; }
      .typing span:nth-child(3) { animation-delay: 0.28s; }

      .footer {
        padding: 12px;
        background: var(--card);
        border-top: 1px solid var(--border-soft);
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .composer {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .composer input {
        flex: 1;
        min-width: 0;
        background: var(--surface);
        color: var(--text);
        border: 1px solid var(--border);
        border-radius: 8px;
        padding: 9px 12px;
        font-size: 14px;
        font-family: inherit;
        outline: none;
        transition: border-color 120ms ease-out, box-shadow 120ms ease-out;
      }
      .composer input:focus {
        border-color: var(--accent);
        box-shadow: 0 0 0 2px rgba(0, 55, 176, 0.14);
      }
      .composer button {
        height: 38px;
        padding: ${isInline ? '0 16px' : '0 11px'};
        border-radius: 8px;
        border: none;
        background: var(--accent);
        color: #FFFFFF;
        font-family: 'Heebo', sans-serif;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        flex-shrink: 0;
        transition: opacity 120ms ease-out;
      }
      .composer button:hover:not(:disabled) { opacity: 0.92; }
      .composer button:disabled { opacity: 0.5; cursor: not-allowed; }
      .powered {
        text-align: center;
        font-family: 'Heebo', sans-serif;
        font-size: 11px;
        color: var(--muted);
      }
    </style>

    <div class="panel" id="panel">
      <header class="header">
        <div class="header-left">
          <div class="avatar-wrap">
            ${botSvg}
            ${isInline ? '' : '<span class="online-dot"></span>'}
          </div>
          <div style="min-width:0">
            <div class="title" id="bot-title">תבור AI</div>
            <div class="subtitle">
              ${isInline ? '<span class="inline-dot"></span>מחובר ליומן ומאגר הידע' : 'מחובר · זמן תגובה מיידי'}
            </div>
          </div>
        </div>
        <span class="cal-pill">${calSvg}<span>Google Calendar</span></span>
        <button class="close-btn" id="close-btn" aria-label="סגור">${closeSvg}</button>
      </header>

      <div class="messages" id="messages"></div>

      <footer class="footer">
        <form class="composer" id="form">
          <input type="text" id="input" placeholder="הקלידו הודעה..." autocomplete="off" />
          <button type="submit" id="send-btn" aria-label="שלח הודעה">
            ${sendSvg}
            ${isInline ? '<span>שלח</span>' : ''}
          </button>
        </form>
        <div class="powered">מופעל ע״י תבור AI</div>
      </footer>
    </div>

    <button class="launcher" id="launcher" aria-label="פתח צ׳אט">${chatSvg}</button>
  `;

  const panel = shadow.getElementById('panel') as HTMLDivElement;
  const launcher = shadow.getElementById('launcher') as HTMLButtonElement;
  const closeBtn = shadow.getElementById('close-btn') as HTMLButtonElement;
  const titleEl = shadow.getElementById('bot-title') as HTMLDivElement;
  const messagesEl = shadow.getElementById('messages') as HTMLDivElement;
  const form = shadow.getElementById('form') as HTMLFormElement;
  const input = shadow.getElementById('input') as HTMLInputElement;
  const sendBtn = shadow.getElementById('send-btn') as HTMLButtonElement;

  let isStreaming = false;
  let welcomed = false;

  function appendMessage(role: 'user' | 'assistant', text: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = `msg ${role}`;
    el.textContent = text;
    messagesEl.appendChild(el);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return el;
  }

  function createTypingIndicator(): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'typing';
    el.innerHTML = '<span></span><span></span><span></span>';
    messagesEl.appendChild(el);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return el;
  }

  function createToolPill(label: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'tool-pill';
    el.innerHTML = `${syncSvg}<span>${label}</span>`;
    messagesEl.appendChild(el);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return el;
  }

  async function loadConfig() {
    try {
      const res = await fetch(`${apiUrl}/api/v1/widget/config`, {
        headers: { 'X-API-Key': apiKey },
      });
      const cfg = res.ok ? ((await res.json()) as { botName?: string }) : {};
      if (cfg.botName) {
        titleEl.textContent = cfg.botName;
      }

      if (!welcomed) {
        welcomed = true;
        // Restore prior conversation history if the visitor refreshes the page
        let restored = false;
        if (conversationId) {
          try {
            const histRes = await fetch(
              `${apiUrl}/api/v1/widget/conversations/${encodeURIComponent(conversationId)}?visitorId=${encodeURIComponent(visitorId)}`,
              { headers: { 'X-API-Key': apiKey } },
            );
            if (histRes.ok) {
              const hist = (await histRes.json()) as {
                messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
              };
              if (hist.messages && hist.messages.length > 0) {
                for (const m of hist.messages) {
                  appendMessage(m.role, m.content);
                }
                restored = true;
              }
            }
          } catch {
            // Fall back to fresh welcome message
          }
        }

        if (!restored) {
          appendMessage(
            'assistant',
            `שלום! אני ${cfg.botName || 'העוזר הדיגיטלי'}. במה אוכל לעזור לך היום?`,
          );
        }
      }
    } catch {
      if (!welcomed) {
        welcomed = true;
        appendMessage('assistant', 'שלום! במה אוכל לעזור לך היום?');
      }
    }
  }

  function togglePanel(open?: boolean) {
    const next = open ?? !panel.classList.contains('open');
    panel.classList.toggle('open', next);
    if (next) {
      if (!welcomed) void loadConfig();
      setTimeout(() => input.focus(), 50);
    }
  }

  launcher.addEventListener('click', () => togglePanel());
  closeBtn.addEventListener('click', () => togglePanel(false));

  if (isInline) {
    void loadConfig();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || isStreaming) return;

    input.value = '';
    isStreaming = true;
    sendBtn.disabled = true;

    appendMessage('user', text);
    let typingEl: HTMLDivElement | null = createTypingIndicator();
    let toolPillEl: HTMLDivElement | null = null;
    let botBubble: HTMLDivElement | null = null;

    try {
      const res = await fetch(`${apiUrl}/api/v1/widget/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({
          message: text,
          visitorId,
          conversationId,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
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
            conversationId = payload.conversationId;
            try {
              localStorage.setItem(STORAGE_CONV_KEY, payload.conversationId);
            } catch {
              // ignore storage quota errors
            }
          } else if (ev === 'tool_call') {
            typingEl?.remove();
            typingEl = null;
            const label =
              payload.name === 'check_availability'
                ? 'בודק זמינות ביומן Google Calendar...'
                : payload.name === 'book_appointment'
                  ? 'משריין פגישה ביומן Google Calendar...'
                  : `מפעיל ${payload.name}...`;
            toolPillEl = createToolPill(label);
          } else if (ev === 'tool_result') {
            toolPillEl?.remove();
            toolPillEl = null;
            if (!botBubble) typingEl = createTypingIndicator();
          } else if (ev === 'delta' && payload.text) {
            typingEl?.remove();
            typingEl = null;
            if (!botBubble) botBubble = appendMessage('assistant', '');
            botBubble.textContent = (botBubble.textContent || '') + payload.text;
            messagesEl.scrollTop = messagesEl.scrollHeight;
          } else if (ev === 'error') {
            typingEl?.remove();
            typingEl = null;
            if (!botBubble) botBubble = appendMessage('assistant', '');
            botBubble.textContent = 'מצטער, אירעה שגיאה בעיבוד הבקשה.';
          }
        }
      }
    } catch {
      typingEl?.remove();
      toolPillEl?.remove();
      if (!botBubble) botBubble = appendMessage('assistant', '');
      botBubble.textContent = 'לא הצלחתי להתחבר לשרת. נסו שוב בעוד רגע.';
    } finally {
      typingEl?.remove();
      toolPillEl?.remove();
      isStreaming = false;
      sendBtn.disabled = false;
    }
  });
})();
