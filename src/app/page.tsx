import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-widest text-neutral-500">404AI</p>
      <h1 className="text-4xl font-semibold tracking-tight">Dialer</h1>
      <p className="text-lg text-neutral-600 dark:text-neutral-400">Power dialer for selgere. Ring fra nettleseren med headset.</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/logg-inn" className="rounded-lg bg-neutral-900 px-5 py-3 font-medium text-white dark:bg-white dark:text-neutral-900">
          Logg inn
        </Link>
        <Link href="/demo" className="rounded-lg border border-neutral-300 px-5 py-3 font-medium dark:border-neutral-700">
          Se demo
        </Link>
      </div>
    </main>
  );
}
