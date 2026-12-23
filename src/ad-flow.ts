// The free-with-ads unlock for episodes 7 to 20, kept free of React and the ad SDK so every branch is tested.
export type AdOutcome = 'shown' | 'closed' | 'unavailable';
export type AdProof = { ticket: string; outcome: AdOutcome } | { cleared: string };
export type AdUnlock = { source: string; cleared: string };

export type AdFlowDependencies = {
  /** A rewatch token kept on this phone for an episode whose ad was already seen or closed. */
  cleared?: string;
  startAd: () => Promise<string>;
  showAd: () => Promise<AdOutcome>;
  unlock: (proof: AdProof) => Promise<AdUnlock>;
};

/**
 * Returns the episode source, or null when the server could not be reached (the viewer then sees a retry or the plan).
 * An ad that cannot load or show still unlocks the episode: the viewer is never blocked by the ad network.
 * The server cannot see an ad being watched, so this is a client-reported signal, never proof of viewing.
 */
export async function unlockWithAd({ cleared, startAd, showAd, unlock }: AdFlowDependencies): Promise<AdUnlock | null> {
  if (cleared) {
    try {
      return await unlock({ cleared });
    } catch {
      // A token the server no longer accepts falls back to a normal ad.
    }
  }
  try {
    const ticket = await startAd();
    const outcome = await showAd().catch((): AdOutcome => 'unavailable');
    return await unlock({ ticket, outcome });
  } catch {
    return null;
  }
}

export function decodeCleared(raw: string | null): Record<string, string> {
  try {
    const decoded: unknown = raw ? JSON.parse(raw) : null;
    if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) return {};
    return Object.fromEntries(Object.entries(decoded).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length > 0 && entry[1].length < 200));
  } catch {
    return {};
  }
}
