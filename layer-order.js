'use strict';

// The panel lists the frontmost sibling first. The renderer paints it last.
const LayerOrder = (() => {
  function range(visible, anchor, id, previous = []) {
    const start = visible.indexOf(anchor);
    const end = visible.indexOf(id);
    if (start < 0 || end < 0) return [id];
    const rows = visible.slice(Math.min(start, end), Math.max(start, end) + 1);
    if (start > end) rows.reverse();
    const selected = new Set([...previous, ...rows]);
    selected.delete(id);
    return [...selected, id];
  }

  // Traversing the tree also keeps paint order when siblings from different groups are combined.
  // If the selection includes a group, its children travel with it exactly once.
  function movable(tree, ids) {
    const picked = new Set(ids);
    const roots = [];
    function visit(layer) {
      if (layer.locked) return;
      if (picked.has(layer.id)) roots.push(layer);
      else if (DK.group(layer)) tree.children(layer.id).forEach(visit);
    }
    tree.children().forEach(visit);
    return roots;
  }

  function canDrop(tree, moving, parent, sibling) {
    if (!moving.length || moving.includes(sibling)) return false;
    if (!parent) return true;
    return DK.group(parent) && ![parent, ...tree.ancestors(parent)].some((l) => l.locked || moving.includes(l));
  }

  function insert(layers, moving, sibling, above) {
    const picked = new Set(moving);
    const next = layers.filter((l) => !picked.has(l));
    const index = sibling ? next.indexOf(sibling) + Number(above) : next.length;
    next.splice(index, 0, ...moving);
    return next;
  }

  // Only permute slots belonging to the same parent. Other groups and hidden descendants keep their order.
  function arrange(layers, moving, forward, all) {
    const picked = new Set(moving);
    const slots = new Map(moving.map((l) => [l.parent, []]));
    layers.forEach((l, i) => slots.get(l.parent)?.push(i));
    for (const indices of slots.values()) {
      if (!forward) indices.reverse();
      const row = indices.map((i) => layers[i]);
      if (all) {
        row.sort((a, b) => Number(picked.has(a)) - Number(picked.has(b)));
      } else {
        for (let i = row.length - 2; i >= 0; i--) {
          if (picked.has(row[i]) && !picked.has(row[i + 1])) {
            [row[i], row[i + 1]] = [row[i + 1], row[i]];
          }
        }
      }
      indices.forEach((index, i) => (layers[index] = row[i]));
    }
  }

  function colorIndex(tree, layer, length) {
    const id = (tree.ancestors(layer).at(-1) || layer).id;
    let hash = 0;
    for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
    return hash % length;
  }
  return { range, movable, canDrop, insert, arrange, colorIndex };
})();
if (typeof module !== 'undefined') module.exports = LayerOrder;
