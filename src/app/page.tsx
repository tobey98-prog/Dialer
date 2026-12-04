import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-widest text-neutral-500">404AI</p>
      <h1 className="text-4xl font-semibold tracking-tight">Dialer</h1>
      <p className="text-lg text-neutral-600 dark:text-neutral-400">Power dialer for selgere. Ring fra nettleseren med headset.</p>
      <Link
        href="/logg-inn"
        className="self-start rounded-lg bg-neutral-900 px-5 py-3 font-medium text-white dark:bg-white dark:text-neutral-900"
      >
        Logg inn
      </Link>
    </main>
  );
}
