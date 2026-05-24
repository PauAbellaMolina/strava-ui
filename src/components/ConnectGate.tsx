export default function ConnectGate() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24">
      <div className="max-w-md text-center space-y-6">
        <h1 className="text-3xl font-semibold tracking-tight">Strava UI</h1>
        <p className="text-neutral-600 dark:text-neutral-400">
          Connect your Strava account to see your activities here.
        </p>
        <a
          href="/api/auth/strava"
          className="inline-flex items-center gap-2 rounded-md bg-orange-600 px-5 py-3 font-medium text-white shadow-sm transition-colors hover:bg-orange-700"
        >
          Connect Strava
        </a>
      </div>
    </main>
  );
}
