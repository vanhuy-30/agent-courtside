import { createContext, useContext } from "react";
import type { BoardState } from "../core/api.ts";
import type { Store } from "./store.ts";

export interface Board extends Store {
  state: BoardState;
  /** Old data or no server: nothing may be changed. */
  locked: boolean;
}

const BoardContext = createContext<Board | null>(null);
export const BoardProvider = BoardContext.Provider;

export function useBoard(): Board {
  const board = useContext(BoardContext);
  if (!board) throw new Error("useBoard needs a BoardProvider");
  return board;
}
