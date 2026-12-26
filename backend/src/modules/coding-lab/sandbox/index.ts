import { Judge0Adapter } from './judge0.adapter';
import { MockSandboxAdapter } from './mockSandbox.adapter';
import type { SandboxProvider } from './sandbox.interface';

let overrideProvider: SandboxProvider | null = null;

export function setSandboxProviderForTests(provider: SandboxProvider | null): void {
  overrideProvider = provider;
}

export function getSandboxProvider(): SandboxProvider {
  if (overrideProvider) {
    return overrideProvider;
  }
  const mode = (process.env.SANDBOX_PROVIDER || 'mock').toLowerCase();
  if (mode === 'judge0') {
    return new Judge0Adapter();
  }
  return new MockSandboxAdapter();
}

export * from './sandbox.interface';
export * from './outputEvaluator';
export * from './judge0.adapter';
export * from './mockSandbox.adapter';
