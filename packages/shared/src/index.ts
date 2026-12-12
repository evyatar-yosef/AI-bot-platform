export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId?: string;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  environment: string;
  database: 'connected' | 'disconnected';
  uptimeSeconds: number;
  timestamp: string;
}

export type AiProviderName = 'gemini' | 'openai';
export type UserRole = 'SUPER_ADMIN' | 'OWNER' | 'ADMIN' | 'MEMBER';
export type DocumentStatus = 'PENDING' | 'PROCESSING' | 'READY' | 'FAILED';

export interface TenantDTO {
  id: string;
  name: string;
  slug: string;
  apiKey: string;
  allowedOrigins: string[];
  botName: string;
  systemPrompt: string;
  aiProvider: AiProviderName;
  createdAt: string;
}

export interface AuthUserDTO {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  tenantId: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUserDTO;
  tenant: TenantDTO;
}

export interface DocumentDTO {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  chunkCount: number;
  errorMessage?: string | null;
  createdAt: string;
}

export interface RetrievedChunkDTO {
  id: string;
  documentId: string;
  documentTitle: string;
  content: string;
  similarity: number;
}

export interface RagSearchResponse {
  query: string;
  chunks: RetrievedChunkDTO[];
  answer?: string;
}

export interface ChatMessageDTO {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
}
