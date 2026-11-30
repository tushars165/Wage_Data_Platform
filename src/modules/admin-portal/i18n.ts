import i18n from '../../shared/i18n';
import en from './locales/en';
import zhCN from './locales/zh-CN';

// Always (re)register so edited locale files take effect during hot reload; adding the same bundle twice is harmless.
i18n.addResourceBundle('en', 'admin', en, true, true);
i18n.addResourceBundle('zh-CN', 'admin', zhCN, true, true);

export const adminNamespace = 'admin';
