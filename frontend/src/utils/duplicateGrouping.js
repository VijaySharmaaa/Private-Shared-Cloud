export function pickDuplicateGroup(media) {
  const groups = Array.isArray(media?.duplicate_groups)
    ? media.duplicate_groups
    : [];
  if (groups.length === 0) return null;

  // Prioritize exact duplicates, then similar duplicates
  const exact = groups.find((g) => g?.type === "exact");
  const similar = groups.find((g) => g?.type === "similar");
  
  return exact || similar || null;
}

export function groupMediaByDuplicate(mediaFiles) {
  const ordered = [];
  const groups = new Map();

  mediaFiles.forEach((media) => {
    const group = pickDuplicateGroup(media);
    if (!group) {
      ordered.push({ type: "single", media });
      return;
    }

    const groupId = String(group.id);
    if (!groups.has(groupId)) {
      groups.set(groupId, { items: [media], groupType: group.type });
      ordered.push({ type: "group", groupId });
    } else {
      groups.get(groupId).items.push(media);
    }
  });

  return ordered
    .map((entry) => {
      if (entry.type === "single") {
        return entry;
      }

      const group = groups.get(entry.groupId);
      if (!group || group.items.length < 2) {
        const loneItem = group?.items?.[0];
        return loneItem ? { type: "single", media: loneItem } : null;
      }

      return {
        type: "group",
        groupId: entry.groupId,
        items: group.items,
        groupType: group.groupType,
      };
    })
    .filter(Boolean);
}
