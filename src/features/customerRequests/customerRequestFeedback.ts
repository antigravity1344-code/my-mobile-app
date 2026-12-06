export function customerRequestAddressTone(address: string, touched: boolean): 'neutral' | 'entered' | 'error' {
  return address.trim() ? 'entered' : touched ? 'error' : 'neutral';
}

export function createCustomerRequestSubmissionGate() {
  let phase: 'idle' | 'pending' | 'submitted' = 'idle';
  return {
    begin() {
      if (phase !== 'idle') return false;
      phase = 'pending';
      return true;
    },
    finish(success: boolean) {
      if (phase === 'pending') phase = success ? 'submitted' : 'idle';
    },
    reset() {
      if (phase === 'submitted') phase = 'idle';
    },
  };
}
