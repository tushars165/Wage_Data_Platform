import { Globe2, MapPin } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Select, { type SingleValue } from 'react-select';
import { countryCode, localizedCountry } from '../utils/countries';
import { CountryFlag, SearchableIndicator, matchesCountry } from './CountrySelect';

interface FilterOption { value: string; label: string; code?: string; kind: 'all' | 'country' | 'other'; }
interface CountryFilterProps {
  label: string;
  /** `all`, or one of the option values. */
  value: string;
  onChange: (value: string) => void;
  /** English country names. Other text, like a region name, is listed too and shown without a flag. */
  options: string[];
  allLabel: string;
}

/** Filter dropdown for country lists: flags, and typing narrows the list. */
export function CountryFilter({ label, value, onChange, options, allLabel }: CountryFilterProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const items = useMemo<FilterOption[]>(() => {
    const unique = [...new Set(options)].map((item): FilterOption => { const code = countryCode(item); return code ? { value: item, label: localizedCountry(item, i18n.language), code, kind: 'country' } : { value: item, label: item, kind: 'other' }; });
    unique.sort((a, b) => a.label.localeCompare(b.label, i18n.language));
    return [{ value: 'all', label: allLabel, kind: 'all' }, ...unique];
  }, [options, allLabel, i18n.language]);
  const selected = items.find((item) => item.value === value) ?? items[0];
  return <div className="country-filter" onKeyDown={(event) => { if (event.key === 'Escape' && open) event.stopPropagation(); }}>
    <Globe2 size={16} className="country-filter-icon" aria-hidden="true" />
    <Select<FilterOption, false> classNamePrefix="country-select" className="country-select" aria-label={label} options={items} value={selected} isSearchable isClearable={false}
      placeholder={t('countrySearchPlaceholder')} controlShouldRenderValue={!open} noOptionsMessage={() => t('countryNoMatch')}
      getOptionValue={(option) => option.value} filterOption={(option, input) => option.data.kind === 'all' ? !input.trim() : matchesCountry(option.data, input)}
      onChange={(option: SingleValue<FilterOption>) => { if (option) onChange(option.value); }}
      onMenuOpen={() => setOpen(true)} onMenuClose={() => setOpen(false)}
      menuPortalTarget={typeof document === 'undefined' ? undefined : document.body} menuPosition="fixed" maxMenuHeight={280}
      styles={{ menuPortal: (base) => ({ ...base, zIndex: 1000 }) }} components={{ DropdownIndicator: SearchableIndicator, IndicatorSeparator: null }}
      formatOptionLabel={(option) => <span className="country-option">{option.kind === 'country' ? <CountryFlag code={option.code} /> : option.kind === 'other' ? <MapPin size={15} className="country-pin" aria-hidden="true" /> : null}<span>{option.label}</span></span>} />
  </div>;
}
