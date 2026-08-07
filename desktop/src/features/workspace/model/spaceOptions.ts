import type { Community } from "../../../features/communities/types";

export type SpaceOption = {
  id: string;
  label: string;
  detail: string;
  isActive: boolean;
};

function extractHost(relayUrl: string): string {
  try {
    return new URL(relayUrl).host;
  } catch {
    return relayUrl;
  }
}

export function spaceOptions(
  communities: Community[],
  activeId: string | null,
): SpaceOption[] {
  return communities.map((community) => {
    const host = extractHost(community.relayUrl);
    const trimmedName = community.name.trim();
    const label = trimmedName || host;

    return {
      id: community.id,
      label,
      detail: host,
      isActive: community.id === activeId,
    };
  });
}
