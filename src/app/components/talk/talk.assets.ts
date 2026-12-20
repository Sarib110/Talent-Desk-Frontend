import { getAgentBaseUrl } from '../../agent-base-url';

/** An icon of the app's own assets, from the agent's folder, as the portal embeds the app elsewhere. */
export function talkAsset(name: string): string {
  return `${getAgentBaseUrl()}assets/icons/${name}`;
}
