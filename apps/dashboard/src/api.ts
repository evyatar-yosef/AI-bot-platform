import type {
  AuthResponse,
  AuthUserDTO,
  DocumentDTO,
  RagSearchResponse,
  TenantDTO,
} from '@ai-bot/shared';

export const API_BASE =
  import.meta.env.VITE_API_URL?.replace(/\/$/, '') ||
  (typeof window !== 'undefined' && window.location.hostname !== 'localhost'
    ? window.location.origin
    : 'http://localhost:4000');

const TOKEN_KEY = 'aibot_jwt_token';
const ACTIVE_TENANT_KEY = 'aibot_active_tenant_id';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(ACTIVE_TENANT_KEY);
  }
}

export function getActiveTenantId(): string | null {
  return localStorage.getItem(ACTIVE_TENANT_KEY);
}

export function setActiveTenantId(tenantId: string | null): void {
  if (tenantId) {
    localStorage.setItem(ACTIVE_TENANT_KEY, tenantId);
  } else {
    localStorage.removeItem(ACTIVE_TENANT_KEY);
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const activeTenantId = getActiveTenantId();
  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (activeTenantId) {
    headers.set('X-Tenant-Id', activeTenantId);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }

  return data as T;
}

export const api = {
  register(body: {
    businessName: string;
    name: string;
    email: string;
    password: string;
  }) {
    return apiFetch<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  login(body: { email: string; password: string }) {
    return apiFetch<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  me() {
    return apiFetch<{ user: AuthUserDTO; tenant: TenantDTO }>('/api/v1/auth/me');
  },

  updateTenant(body: Partial<Pick<TenantDTO, 'name' | 'botName' | 'systemPrompt' | 'aiProvider' | 'allowedOrigins'>>) {
    return apiFetch<{ tenant: TenantDTO }>('/api/v1/tenant', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  rotateApiKey() {
    return apiFetch<{ tenant: TenantDTO }>('/api/v1/tenant/rotate-api-key', {
      method: 'POST',
    });
  },

  listDocuments() {
    return apiFetch<{ documents: DocumentDTO[] }>('/api/v1/documents');
  },

  uploadDocument(file: File, title: string) {
    const form = new FormData();
    form.append('file', file);
    if (title.trim()) form.append('title', title.trim());
    return apiFetch<{ document: DocumentDTO }>('/api/v1/documents', {
      method: 'POST',
      body: form,
    });
  },

  deleteDocument(id: string) {
    return apiFetch<void>(`/api/v1/documents/${id}`, { method: 'DELETE' });
  },

  searchDocuments(query: string) {
    return apiFetch<RagSearchResponse>('/api/v1/documents/search', {
      method: 'POST',
      body: JSON.stringify({ query, topK: 4, generateAnswer: true }),
    });
  },

  listConversations() {
    return apiFetch<{
      conversations: Array<{
        id: string;
        visitorId: string;
        messageCount: number;
        lastMessage: string | null;
        updatedAt: string;
      }>;
    }>('/api/v1/conversations');
  },

  getConversationMessages(id: string) {
    return apiFetch<{
      conversationId: string;
      visitorId: string;
      messages: Array<{
        id: string;
        role: string;
        content: string;
        createdAt: string;
      }>;
    }>(`/api/v1/conversations/${id}/messages`);
  },

  getGoogleCalendarStatus() {
    return apiFetch<{
      connected: boolean;
      configured: boolean;
      calendarId: string | null;
      updatedAt: string | null;
    }>('/api/v1/integrations/google/status');
  },

  getGoogleAuthUrl() {
    return apiFetch<{ url: string }>('/api/v1/integrations/google/auth-url');
  },

  disconnectGoogleCalendar() {
    return apiFetch<void>('/api/v1/integrations/google/disconnect', {
      method: 'DELETE',
    });
  },

  listAllTenants() {
    return apiFetch<{
      tenants: Array<
        TenantDTO & {
          documentCount: number;
          conversationCount: number;
          userCount: number;
        }
      >;
    }>('/api/v1/admin/tenants');
  },

  createClientTenant(body: {
    businessName: string;
    botName?: string;
    ownerName?: string;
    ownerEmail?: string;
    ownerPassword?: string;
  }) {
    return apiFetch<{
      tenant: TenantDTO & {
        documentCount: number;
        conversationCount: number;
        userCount: number;
      };
    }>('/api/v1/admin/tenants', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
};
