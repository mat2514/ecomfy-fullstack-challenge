export type CallStatus =
  | 'RECEIVED' | 'QUEUED' | 'RINGING' | 'ASSIGNED' | 'IN_PROGRESS'
  | 'COMPLETED' | 'NO_ANSWER' | 'ABANDONED' | 'FAILED';

export type AgentStatus = 'DISCONNECTED' | 'AVAILABLE' | 'RINGING' | 'BUSY' | 'WRAP_UP';
export type SettableAgentStatus = 'AVAILABLE' | 'BUSY' | 'DISCONNECTED';
export type AttemptState = 'RINGING' | 'WON' | 'LOST' | 'REJECTED' | 'CANCELLED';

export const PRODUCTS = ['AUTO', 'HEALTH', 'LIFE', 'MEDICARE', 'HOME'] as const;
export type Product = (typeof PRODUCTS)[number];

/** Transiciones válidas de la llamada (ADR-003). */
export const CALL_TRANSITIONS: Record<CallStatus, readonly CallStatus[]> = {
  RECEIVED: ['RINGING', 'QUEUED', 'NO_ANSWER', 'ABANDONED'],
  QUEUED: ['RINGING', 'NO_ANSWER', 'ABANDONED'],
  RINGING: ['ASSIGNED', 'QUEUED', 'NO_ANSWER', 'ABANDONED'],
  ASSIGNED: ['IN_PROGRESS', 'COMPLETED', 'FAILED'],
  IN_PROGRESS: ['COMPLETED', 'FAILED'],
  COMPLETED: [],
  NO_ANSWER: [],
  ABANDONED: [],
  FAILED: [],
};

export const TERMINAL_CALL_STATUSES: readonly CallStatus[] = ['COMPLETED', 'NO_ANSWER', 'ABANDONED', 'FAILED'];

export function canTransition(from: CallStatus, to: CallStatus): boolean {
  return CALL_TRANSITIONS[from].includes(to);
}

/** Estado visible en la API pública: disponible / ocupado / desconectado (enunciado, req. A). */
export function publicAgentStatus(s: AgentStatus): 'disponible' | 'ocupado' | 'desconectado' {
  if (s === 'AVAILABLE') return 'disponible';
  if (s === 'DISCONNECTED') return 'desconectado';
  return 'ocupado';
}

export type ClaimResult =
  | { result: 'WON'; callId: string; agentId: string; assignmentMs: number }
  | { result: 'ALREADY_TAKEN'; winnerAgentId: string | null }
  | { result: 'EXPIRED'; status: CallStatus }
  | { result: 'NOT_OFFERED' }
  | { result: 'NOT_FOUND' };

export class DomainError extends Error {
  constructor(public code: string, message: string, public httpStatus = 400) {
    super(message);
  }
}
