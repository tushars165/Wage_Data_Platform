import i18n from '../../shared/i18n';
import en from './locales/en';
import zhCN from './locales/zh-CN';

// Always (re)register: adding the same bundle twice is harmless, and it lets edited locale files take effect during hot reload.
i18n.addResourceBundle('en', 'supplier', en, true, true);
i18n.addResourceBundle('zh-CN', 'supplier', zhCN, true, true);

export const supplierNamespace = 'supplier';
