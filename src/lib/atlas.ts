import type { AtlasGroup } from '@da/schema';

export function groupBreadcrumb(groupId: string, groups: AtlasGroup[]): AtlasGroup[] {
  const byId = new Map(groups.map((group) => [group.id, group]));
  const path: AtlasGroup[] = [];
  let current = byId.get(groupId);
  while (current) {
    path.unshift(current);
    current = current.parent ? byId.get(current.parent) : undefined;
  }
  return path;
}
