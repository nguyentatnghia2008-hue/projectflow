import { isFirebaseConfigured, useEmulators } from '../data/firebase';
import { SCHEMA_VERSION } from '../domain/constants';

export default function App() {
  const environmentLabel = useEmulators ? 'Emulator Mode' : 'Cloud Mode';
  const firebaseStatusLabel = isFirebaseConfigured
    ? 'Configured'
    : 'Missing .env.local';

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900 flex items-center justify-center">
      <section
        aria-labelledby="app-status-heading"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"
      >
        <header className="border-b border-slate-100 pb-5">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            Architecture Scaffold
          </p>
          <h1
            id="app-status-heading"
            className="mt-1.5 text-xl font-semibold tracking-tight text-slate-900"
          >
            ProjectFlow V1.0 — Milestone 0A
          </h1>
        </header>

        <dl className="mt-5 divide-y divide-slate-100 text-sm">
          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="font-medium text-slate-500">Environment</dt>
            <dd>
              <span
                className={
                  useEmulators
                    ? 'inline-flex items-center gap-1.5 rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-600/20'
                    : 'inline-flex items-center gap-1.5 rounded-md bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-600/20'
                }
              >
                <span
                  aria-hidden="true"
                  className={
                    useEmulators
                      ? 'h-1.5 w-1.5 rounded-full bg-indigo-500'
                      : 'h-1.5 w-1.5 rounded-full bg-sky-500'
                  }
                />
                {environmentLabel}
              </span>
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="font-medium text-slate-500">Firebase Config</dt>
            <dd>
              <span
                className={
                  isFirebaseConfigured
                    ? 'inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                    : 'inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20'
                }
              >
                <span
                  aria-hidden="true"
                  className={
                    isFirebaseConfigured
                      ? 'h-1.5 w-1.5 rounded-full bg-emerald-500'
                      : 'h-1.5 w-1.5 rounded-full bg-amber-500'
                  }
                />
                {firebaseStatusLabel}
              </span>
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 py-3">
            <dt className="font-medium text-slate-500">Schema Version</dt>
            <dd className="font-mono text-xs font-semibold text-slate-700">
              v{SCHEMA_VERSION}
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
