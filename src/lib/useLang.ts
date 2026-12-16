import { createContext, useContext } from 'react';
import { DICTS, type Lang } from './i18n';

export const LangContext = createContext<Lang>('en');
export const useT = () => DICTS[useContext(LangContext)];
export const useLang = () => useContext(LangContext);
