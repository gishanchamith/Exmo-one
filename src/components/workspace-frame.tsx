"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleHelp, LogOut } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { mobileLinks, navigationGroups, navigationRoutes } from "./workspace-navigation-data";

export function WorkspaceFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/" || pathname === "/login" || pathname.startsWith("/login/")) return children;

  return <div className="min-h-screen lg:flex">
    <aside className="hidden h-screen w-[250px] shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white px-4 py-5 lg:sticky lg:top-0 lg:flex">
      <Link href="/" className="mb-8 flex shrink-0 items-center gap-3 px-2"><span className="grid size-10 place-items-center rounded-xl bg-[#0c3544] text-xs font-bold text-white">EX</span><span><b className="block text-sm">EXMO One</b><small className="text-[10px] text-slate-500">PEOPLE &amp; COMMITTEES</small></span></Link>
      {navigationGroups.map((group) => <div className="mb-5" key={group.label}><p className="mb-2 px-3 text-[10px] font-semibold tracking-[.16em] text-slate-400">{group.label}</p>{group.items.map(([Icon, label]) => {
        const target = navigationRoutes[label];
        const active = target && (pathname === target || (target !== "/" && pathname.startsWith(`${target}/`)));
        const className = `mb-1 flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] ${active ? "bg-teal-50 font-semibold text-teal-900" : target ? "text-slate-600 hover:bg-slate-50" : "text-slate-400"}`;
        return target ? <Link key={label} href={target} aria-current={active ? "page" : undefined} className={className}><Icon size={16}/>{label}</Link> : <span key={label} aria-disabled="true" title="This module is planned but not available yet" className={className}><Icon size={16}/>{label}</span>;
      })}</div>)}
      <div className="mt-auto rounded-xl bg-[#f2f7f8] p-4"><p className="text-xs font-semibold">Need a hand?</p><p className="mt-1 text-xs leading-5 text-slate-500">Ask your EXMO administrator about access and workspace setup.</p><div className="mt-3 flex items-center gap-2 text-xs font-medium text-teal-800"><CircleHelp size={14}/> Help centre</div></div>
      <form action={signOut} className="mt-3"><button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-50"><LogOut size={15}/> Sign out</button></form>
    </aside>
    <div className="min-w-0 flex-1">
      <nav aria-label="Main navigation" className="sticky top-0 z-30 flex gap-2 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 lg:hidden">{mobileLinks.map(([label, href]) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className={`shrink-0 rounded-full px-3 py-2 text-xs font-medium ${pathname === href ? "bg-teal-50 text-teal-900" : "text-slate-600 hover:bg-slate-50"}`}>{label}</Link>)}</nav>
      {children}
    </div>
  </div>;
}
