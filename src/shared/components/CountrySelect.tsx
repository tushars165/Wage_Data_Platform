import { useEffect, useId, useMemo, useState, type FocusEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Search } from 'lucide-react';
import Select, { components, type DropdownIndicatorProps, type SingleValue } from 'react-select';
import 'flag-icons/css/flag-icons.min.css';
import { countryCode, countryOptions, localizedCountry, type CountryOption } from '../utils/countries';

interface CountrySelectProps {
  /** English country name, as stored. */
  value: string;
  onChange: (country: string) => void;
  name?: string;
  inputId?: string;
  disabled?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'data-field'?: string;
  onBlur?: (event: FocusEvent<HTMLElement>) => void;
}

/** Chevron when closed, magnifier when open, so it is clear the list can be searched by typing. */
export function SearchableIndicator(props: DropdownIndicatorProps<any, false>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  return <components.DropdownIndicator {...props}>{props.selectProps.menuIsOpen ? <Search size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}</components.DropdownIndicator>;
}
export const matchesCountry = (option: { label: string; value: string; code?: string }, input: string): boolean => `${option.label} ${option.value} ${option.code ?? ''}`.toLowerCase().includes(input.trim().toLowerCase());

export function CountryFlag({ code }: { code?: string }) {
  return code ? <span className={`fi fi-${code.toLowerCase()} country-flag`} aria-hidden="true" /> : <span className="country-flag country-flag-empty" aria-hidden="true" />;
}
/** Read-only flag and name, for tables and detail views. */
export function CountryLabel({ country }: { country: string }) {
  const { i18n } = useTranslation();
  if (!country) return <>-</>;
  return <span className="country-label"><CountryFlag code={countryCode(country)} /><span>{localizedCountry(country, i18n.language)}</span></span>;
}

/** Searchable country picker with flags. Typing filters the list; free text is never accepted. */
export function CountrySelect({ value, onChange, name, inputId, disabled, onBlur, ...aria }: CountrySelectProps) {
  const { t, i18n } = useTranslation();
  const options = useMemo(() => countryOptions(i18n.language), [i18n.language]);
  const [open, setOpen] = useState(false);
  // A stored value that is not a known country (older data) stays visible until the user picks a real one.
  const selected: CountryOption | null = options.find((option) => option.value === value) ?? (value ? { code: '', value, label: value } : null);
  const generated = useId();
  const id = inputId ?? `country-${generated}`;
  const field = aria['data-field']; const describedBy = aria['aria-describedby'];
  // react-select owns its input element, so form hooks reach it by id: they find it with data-field and describe it with the error message.
  useEffect(() => {
    const input = document.getElementById(id);
    if (!input) return;
    if (field) input.setAttribute('data-field', field); else input.removeAttribute('data-field');
    if (describedBy) input.setAttribute('aria-describedby', describedBy); else input.removeAttribute('aria-describedby');
  }, [id, field, describedBy]);
  return <Select<CountryOption, false>
    className={`country-select${aria['aria-invalid'] ? ' invalid' : ''}`} classNamePrefix="country-select"
    inputId={id} name={name} options={options} value={selected} isDisabled={disabled} isSearchable isClearable={false}
    placeholder={t(open ? 'countrySearchPlaceholder' : 'countryPlaceholder')} controlShouldRenderValue={!open} noOptionsMessage={() => t('countryNoMatch')} aria-invalid={aria['aria-invalid']} aria-label={t('country')}
    getOptionValue={(option) => option.value} filterOption={(option, input) => matchesCountry(option.data, input)}
    onChange={(option: SingleValue<CountryOption>) => { if (option) onChange(option.value); }}
    onBlur={(event) => onBlur?.(event as unknown as FocusEvent<HTMLElement>)}
    onMenuOpen={() => setOpen(true)} onMenuClose={() => setOpen(false)}
    // Escape should close the list, not the dialog around it.
    onKeyDown={(event) => { if (event.key === 'Escape' && open) event.stopPropagation(); }}
    components={{ DropdownIndicator: SearchableIndicator, IndicatorSeparator: null }}
    menuPortalTarget={typeof document === 'undefined' ? undefined : document.body} menuPosition="fixed" maxMenuHeight={264}
    styles={{ menuPortal: (base) => ({ ...base, zIndex: 1000 }) }}
    formatOptionLabel={(option) => <span className="country-option"><CountryFlag code={option.code} /><span>{option.label}</span></span>}
  />;
}
