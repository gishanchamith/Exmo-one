import Link from "next/link";
import type { ReactNode } from "react";

const links = [["/exhibitions", "Exhibitions"], ["/programme", "Programme"], ["/spaces", "Venues & zones"], ["/resources", "Resources"], ["/volunteers", "Volunteers"], ["/sponsors", "Sponsors"]] as const;

export function PrepHeader({ title, description }: { title: string; description: string }) {
  return <><Link href="/" className="text-sm text-teal-800">← Dashboard</Link><div className="mt-4"><p className="text-sm text-slate-500">Event preparation / Operations plan</p><h1 className="mt-1 text-2xl font-semibold">{title}</h1><p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">{description}</p></div><nav aria-label="Event preparation" className="mt-5 flex flex-wrap gap-2">{links.map(([href, label]) => <Link key={href} href={href} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:border-teal-300 hover:text-teal-900">{label}</Link>)}</nav></>;
}

export function PrepPage({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl"><PrepHeader title={title} description={description}/>{children}</div></main>;
}

export function UnitOptions({ units, unitIds }: { units: { id: string; name: string; unit_type: string }[]; unitIds: string[] }) {
  const options = units.filter((unit) => unitIds.includes(unit.id));
  return <>{options.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {unit.unit_type.replaceAll("_", " ")}</option>)}</>;
}
