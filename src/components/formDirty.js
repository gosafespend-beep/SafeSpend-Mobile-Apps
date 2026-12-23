import { createContext, useContext } from 'react';

/**
 * Lets the fields inside a sheet tell it "the person changed something", so the
 * sheet can ask before throwing the entry away. Fields call it on user edits
 * only, never when a form is filled in from saved data.
 */
export const FormDirtyContext = createContext(() => {});
export const useMarkDirty = () => useContext(FormDirtyContext);
