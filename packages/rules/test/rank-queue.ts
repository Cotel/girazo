import { Array } from "effect";

/**
 * What waits at each rank, handed out from the lowest up. Later additions may
 * only go to higher ranks. The ranks in use are far apart, so a list of all of
 * them would mostly be gaps.
 */
export const rankQueue = <Layer>() => {
  const layers = new Map<number, Layer>();
  const heap: number[] = [];

  const at = (index: number) => heap[index] ?? Number.POSITIVE_INFINITY;

  const swap = (one: number, other: number) => {
    const rank = at(one);

    heap[one] = at(other);
    heap[other] = rank;
  };

  const push = (rank: number) => {
    let index = heap.length;

    heap.push(rank);

    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);

      if (at(parent) <= rank) {
        break;
      }

      swap(index, parent);
      index = parent;
    }
  };

  const pop = () => {
    const lowest = at(0);
    const last = heap.pop() ?? lowest;

    if (Array.isArrayNonEmpty(heap)) {
      heap[0] = last;
    }

    let index = 0;

    for (;;) {
      const left = 2 * index + 1;
      const child = at(left + 1) < at(left) ? left + 1 : left;

      if (at(index) <= at(child)) {
        return lowest;
      }

      swap(index, child);
      index = child;
    }
  };

  return {
    layerAt: (rank: number, create: () => Layer): Layer => {
      const known = layers.get(rank);

      if (known !== undefined) {
        return known;
      }

      const created = create();

      layers.set(rank, created);
      push(rank);

      return created;
    },
    *visit() {
      while (Array.isReadonlyArrayNonEmpty(heap)) {
        const rank = pop();
        const layer = layers.get(rank);

        if (layer !== undefined) {
          yield layer;
        }

        // Large turns need this memory back.
        layers.delete(rank);
      }
    },
  };
};
