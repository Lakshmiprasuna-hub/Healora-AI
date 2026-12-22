import { STATE_NAMES, UT_NAMES, getDistrictsForRegion } from '../data/indianLocations';

interface LocationSelectProps {
  state: string;
  district: string;
  onStateChange: (nextState: string) => void;
  onDistrictChange: (nextDistrict: string) => void;
  required?: boolean;
  stateLabel?: string;
  districtLabel?: string;
}

export function LocationSelect({
  state,
  district,
  onStateChange,
  onDistrictChange,
  required = false,
  stateLabel = 'State / Union Territory',
  districtLabel = 'District',
}: LocationSelectProps) {
  const districts = getDistrictsForRegion(state);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
          {stateLabel} {required && <span className="text-rose-600">*</span>}
        </label>
        <select
          value={state}
          required={required}
          onChange={(e) => {
            onStateChange(e.target.value);
            onDistrictChange('');
          }}
          className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
        >
          <option value="">Select state or union territory</option>
          <optgroup label="Indian States (28)">
            {STATE_NAMES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </optgroup>
          <optgroup label="Union Territories (8)">
            {UT_NAMES.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
          {districtLabel} {required && <span className="text-rose-600">*</span>}
        </label>
        <select
          value={district}
          required={required}
          disabled={!state}
          onChange={(e) => onDistrictChange(e.target.value)}
          className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
        >
          <option value="">{state ? 'Select district' : 'Select a state first'}</option>
          {districts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
