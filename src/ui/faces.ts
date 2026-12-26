import { createContext, useContext } from "react";

/** Pictures of the people in the street, by the place of their project in the config. Empty without 3D. */
const FacesContext = createContext<ReadonlyMap<number, string>>(new Map());
export const FacesProvider = FacesContext.Provider;
export const useFaces = (): ReadonlyMap<number, string> => useContext(FacesContext);
