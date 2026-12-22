export const fieldClass = "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal";
export const labelClass = "block text-sm font-medium text-slate-700";

export function UnitField({ units, name = "unitId", label = "Responsible committee" }: {
  units: { id: string; name: string }[]; name?: string; label?: string;
}) {
  return <label className={labelClass}>{label}<select name={name} required className={fieldClass}>
    {units.map(unit => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
  </select></label>;
}
