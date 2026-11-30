import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { readLanguage, writeLanguage } from '../../storage/local-storage';
import enCommon from './locales/en/common';
import zhCommon from './locales/zh-CN/common';

const resources = {
  en: { common: enCommon },
  'zh-CN': { common: zhCommon },
};

void i18n.use(initReactI18next).init({ resources, lng: readLanguage() ?? 'en', fallbackLng: 'en', defaultNS: 'common', ns: ['common'], interpolation: { escapeValue: false } });
i18n.on('languageChanged', writeLanguage);
export default i18n;
