export function initial() {
  return {
    phase: 'Idle',
    runId: '',
    group: 0,
    total: 0,
    seen: 0,
    known: 0,
    duplicate: 0,
    fresh: 0,
    analyzed: 0,
    pending: 0,
    active: 0,
    roles: 0,
    matches: 0,
    calls: 0,
    tokens: 0,
    reasons: [] as string[],
    issue: '',
  };
}
export type Progress = ReturnType<typeof initial>;
export type Status = Progress & {
  cloud: {
    status: string;
    account: string;
    code: string;
    confirm: boolean;
    linked: boolean;
    queued: number;
    syncing: boolean;
  };
  version: 1;
  requestId: number;
  busy: boolean;
  finished: boolean;
  ready: {
    gmail?: {
      configured: boolean;
      connected: boolean;
      providers: string[];
      count: number;
      connecting: boolean;
      error: string;
    };
    boardCount?: number;
    edge: boolean;
    codex: boolean;
    profile: boolean;
    total: number;
  };
  recent: {
    started: number;
    status: string;
    fresh: number;
    sources: {
      source: string;
      reason: string;
      fresh: number;
      known: number;
      duplicate: number;
      newCount?: number;
      updated?: number;
      cacheHits?: number;
      calls?: number;
      missing?: number;
    }[];
  }[];
};
