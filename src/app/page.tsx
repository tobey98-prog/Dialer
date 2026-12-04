export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-widest text-neutral-500">404AI</p>
      <h1 className="text-4xl font-semibold tracking-tight">Dialer</h1>
      <p className="text-lg text-neutral-600 dark:text-neutral-400">
        Grunnprosjektet er oppe. Neste steg er database, innlogging og kobling mot telefoni.
      </p>
      <ul className="space-y-2 text-sm text-neutral-600 dark:text-neutral-400">
        <li>Status: under bygging, fase 1</li>
        <li>
          API-sjekk: <a className="underline" href="/api/health">/api/health</a>
        </li>
      </ul>
    </main>
  );
}
