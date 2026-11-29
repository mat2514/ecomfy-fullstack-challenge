/**
 * Puerto de telefonía (ADR-005). El dominio solo conoce estos tipos;
 * ningún SDK de proveedor se importa fuera de src/providers/*.
 */
export interface CallRef {
  callId: string;
  providerCallId: string;
  campaignId: string;
  product: string;
  fromNumber: string;
}
export interface AgentEndpoint {
  agentId: string;
  name: string;
}

export interface TelephonyProvider {
  readonly name: string;
  ringAgents(call: CallRef, agents: AgentEndpoint[], opts: { timeoutMs: number }): Promise<void>;
  cancelRing(call: CallRef, agentIds: string[], reason: string): Promise<void>;
  bridge(call: CallRef, agent: AgentEndpoint): Promise<void>;
  hangup(call: CallRef): Promise<void>;
}

export interface NormalizedProviderEvent {
  provider: string;
  providerEventId: string;
  providerCallId: string;
  type: 'incoming' | 'bridged' | 'hangup';
  occurredAt: string; // ISO, reloj del proveedor
  fromNumber?: string;
  campaignId?: string;
  product?: string;
}
