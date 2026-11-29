import Link from "@/components/ui/link";

/** What a missing record or unknown address shows, inside the app. */
export function NotFound() {
  return (
    <section>
      <header className="page-header">
        <h1 className="page-title">Not found</h1>
      </header>
      <div className="max-w-prose">
        <p className="mt-2 text-muted">
          That page or record doesn&apos;t exist, or you can&apos;t see it.
        </p>
        <Link href="/app" className="mt-6 btn-dark w-full sm:w-auto">
          Go to Home
        </Link>
      </div>
    </section>
  );
}
