import { getAndroidDict, type AndroidDict } from './android';
import { EN_DICT } from './en';
import { HI_DICT, type Dict } from './hi';

export type { AndroidDict, Dict };

export function getDict(lang: 'hi' | 'en'): Dict {
  return lang === 'en' ? EN_DICT : HI_DICT;
}

export { getAndroidDict };
