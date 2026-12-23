import Link from "next/link";

export function ListPagination({ page, hasMore, href }: {
  page: number; hasMore: boolean; href: (page: number) => string;
}) {
  if (page === 1 && !hasMore) return null;
  return <nav aria-label="Pagination" className="mt-5 flex items-center justify-between gap-3 text-sm">
    {page > 1 ? <Link href={href(page - 1)} className="rounded-lg border bg-white px-3 py-2">Previous</Link> : <span />}
    <span className="text-slate-600">Page {page}</span>
    {hasMore ? <Link href={href(page + 1)} className="rounded-lg border bg-white px-3 py-2">Next</Link> : <span />}
  </nav>;
}
