
export interface CoachAdvice {
  id: string;
  text: string;
  timestamp: number;
  type: 'objection' | 'closing' | 'product_info' | 'general' | 'historical_context';
}

export interface TranscriptMessage {
  id: string;
  sender: 'User' | 'Client' | 'Coach';
  text: string;
  timestamp: number;
}

export interface ProductContext {
  name: string;
  usp: string;
  price: string;
  competitors: string;
  deploymentOptions: string;
  integrationChallenges: string;
}

export interface CustomerHistory {
  purchaseHistory: string[];
  supportTickets: { id: string; subject: string; status: 'resolved' | 'open'; summary: string }[];
  pastInteractions: string;
}

export interface CustomerContext {
  id: string;
  name: string;
  company: string;
  history: CustomerHistory;
}

export enum SessionStatus {
  IDLE = 'IDLE',
  CONNECTING = 'CONNECTING',
  ACTIVE = 'ACTIVE',
  ERROR = 'ERROR'
}
