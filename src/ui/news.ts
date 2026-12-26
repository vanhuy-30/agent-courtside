import { useEffect, useRef, useState } from "react";
import type { BoardState } from "../core/api.ts";
import { newsOf } from "../core/street.ts";
import type { Message } from "../core/types.ts";

const KEPT = 12;
export interface NewsLine extends Message {
  id: number;
  at: string;
}

/** What happened while this page was open, the newest first. Nothing of it is stored. */
export function useNews(state: BoardState): readonly NewsLine[] {
  const before = useRef(state);
  const count = useRef(0);
  const [lines, setLines] = useState<readonly NewsLine[]>([]);
  useEffect(() => {
    const news = newsOf(before.current, state);
    before.current = state;
    if (news.length === 0) return;
    const at = new Date().toISOString();
    const made = news.map((m) => ({ ...m, at, id: (count.current += 1) }));
    setLines((old) => [...made, ...old].slice(0, KEPT));
  }, [state]);
  return lines;
}
