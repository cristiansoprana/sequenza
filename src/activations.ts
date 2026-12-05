import type { Item } from './model';

export interface Activation {
  participant: string;
  /** Index of the call that starts it and of the reply that ends it. */
  start: number;
  end: number;
}

/**
 * A synchronous call activates its target until the target replies to the caller.
 * Calls that never get a reply draw no bar. In a block with branches each branch
 * may reply on its own, and the bar lasts until the last of those replies.
 */
export function findActivations(items: Item[]): Activation[] {
  type Call = Activation & { caller: string };
  const all: Call[] = [];
  let active: Call[] = [];
  const blocks: { before: Call[]; unanswered: Call[] }[] = [];
  /** Keeps the calls made in the branch just ended that still wait for their reply. */
  const endBranch = () => {
    const block = blocks[blocks.length - 1];
    block.unanswered.push(...active.filter((c) => !block.before.includes(c)));
    return block;
  };
  items.forEach((item, n) => {
    if (item.type === 'open') blocks.push({ before: [...active], unanswered: [] });
    else if (item.type === 'else') active = [...endBranch().before];
    else if (item.type === 'close') {
      const { before, unanswered } = endBranch();
      blocks.pop();
      active = [...before, ...unanswered].filter((c) => c.end < 0);
    }
    else if (item.type !== 'message') return;
    else if (item.style === 'sync') {
      const call = { participant: item.to, caller: item.from, start: n, end: -1 };
      all.push(call);
      active.push(call);
    } else if (item.style === 'reply') {
      for (let i = active.length - 1; i >= 0; i--) {
        if (active[i].participant === item.from && active[i].caller === item.to) {
          active[i].end = n;
          active.splice(i, 1);
          break;
        }
      }
    }
  });
  return all.filter((c) => c.end >= 0).map(({ participant, start, end }) => ({ participant, start, end }));
}
