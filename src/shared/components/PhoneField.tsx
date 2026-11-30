import { useMemo, useState, type FocusEvent } from 'react';
import { useTranslation } from 'react-i18next';
import PhoneInput, { getCountryCallingCode, type Country } from 'react-phone-number-input/min';
import Select from 'react-select';
import en from 'react-phone-number-input/locale/en.json';
import zh from 'react-phone-number-input/locale/zh.json';
import 'react-phone-number-input/style.css';
import { normalizePhone } from '../utils/phone';
import { CountryFlag, SearchableIndicator } from './CountrySelect';

/** The number starts on the United States (+1); the user can pick any other country. */
const DEFAULT_COUNTRY: Country = 'US';
interface Item { value: string; label: string; }
interface CountrySelectProps { value?: string; onChange: (value?: string) => void; options: Array<{ value?: string; label: string; divider?: boolean }>; disabled?: boolean; onFocus?: () => void; onBlur?: () => void; }

/** Country list for the phone input: flag, searchable by name or calling code. */
function PhoneCountrySelect({ value, onChange, options, disabled, onFocus, onBlur }: CountrySelectProps) {
  const { t } = useTranslation();
  const items = useMemo<Item[]>(() => options.filter((option): option is { value: string; label: string } => !!option.value && !option.divider).map((option) => ({ value: option.value, label: option.label })), [options]);
  const current = items.find((item) => item.value === value) ?? null;
  const [open, setOpen] = useState(false);
  // Escape closes the list, not the dialog around it.
  return <div className="phone-country" onKeyDown={(event) => { if (event.key === 'Escape' && open) event.stopPropagation(); }}>
    <Select<Item, false> classNamePrefix="phone-country" aria-label={t('phoneCountry')} options={items} value={current} isDisabled={disabled} isSearchable isClearable={false} placeholder=""
      noOptionsMessage={() => t('countryNoMatch')} getOptionValue={(item) => item.value}
      filterOption={(option, input) => `${option.data.label} ${option.data.value} +${getCountryCallingCode(option.data.value as Country)}`.toLowerCase().includes(input.trim().toLowerCase())}
      onChange={(item) => onChange(item?.value)} onFocus={onFocus} onBlur={onBlur} onMenuOpen={() => setOpen(true)} onMenuClose={() => setOpen(false)}
      menuPortalTarget={typeof document === 'undefined' ? undefined : document.body} menuPosition="fixed" maxMenuHeight={280}
      styles={{ menuPortal: (base) => ({ ...base, zIndex: 1000 }), menu: (base) => ({ ...base, width: 300 }) }} components={{ DropdownIndicator: SearchableIndicator, IndicatorSeparator: null }}
      formatOptionLabel={(item, meta) => meta.context === 'value'
        ? <CountryFlag code={item.value} />
        : <span className="country-option"><CountryFlag code={item.value} /><span>{item.label}</span><small className="phone-code">+{getCountryCallingCode(item.value as Country)}</small></span>} />
  </div>;
}

interface PhoneFieldProps {
  /** E.164 value, or empty. */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  name?: string;
  disabled?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'data-field'?: string;
  onBlur?: (event: FocusEvent<HTMLElement>) => void;
}

/** International phone input with a country flag and calling code, built on react-phone-number-input. */
export function PhoneField({ value, onChange, id, disabled, onBlur, name: _name, ...aria }: PhoneFieldProps) {
  const { i18n } = useTranslation();
  // The field usually sits inside a <label>. A click in a label focuses its input, which would close the country list the moment it opens.
  return <div className="phone-field-wrap" onClick={(event) => event.preventDefault()}><PhoneInput
    className={`phone-field${aria['aria-invalid'] ? ' invalid' : ''}`}
    international countryCallingCodeEditable={false} defaultCountry={DEFAULT_COUNTRY} value={normalizePhone(value) || undefined} onChange={(next) => onChange(next ?? '')}
    labels={i18n.language.startsWith('zh') ? zh : en} countrySelectComponent={PhoneCountrySelect} disabled={disabled} limitMaxLength focusInputOnCountrySelection={false}
    onBlur={onBlur as unknown as (event: FocusEvent<HTMLInputElement>) => void}
    numberInputProps={{ id, 'data-field': aria['data-field'], 'aria-invalid': aria['aria-invalid'], 'aria-describedby': aria['aria-describedby'], autoComplete: 'tel' }} /></div>;
}
