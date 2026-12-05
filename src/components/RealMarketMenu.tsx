import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  createSyntheticInstrument,
  createSyntheticInstruments,
  evaluateRealMarketSeries,
  parsePriceCsv,
  type InstrumentConfig,
  type RealMarketSeriesResult,
  type SyntheticRegime,
} from '../engine';
import { MathFormula } from './MathFormula';

interface DiskCsvEntry {
  filename: string;
  modifiedAt: string;
  instrument: InstrumentConfig;
  summary: RealMarketSeriesResult;
}

interface RealMarketMenuProps {
  instruments: InstrumentConfig[];
  onChangeInstruments: (next: InstrumentConfig[]) => void;
}

type MenuTab = 'disk' | 'fetch' | 'synthetic';

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function defaultStartIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear() - 1}-12-31`;
}

function buildInstrumentFromCsv(
  csvText: string,
  filename: string,
  idPrefix = 'csv',
): { instrument: InstrumentConfig; summary: RealMarketSeriesResult } {
  const { points, meta } = parsePriceCsv(csvText);
  const fallbackName = filename.replace(/\.csv$/i, '').replace(/[_-]+/g, ' ');
  const instrument: InstrumentConfig = {
    id: `${idPrefix}-${filename}`,
    name: meta?.name || fallbackName || 'Imported CSV',
    currency: meta?.currency || 'USD',
    source: meta?.source || `Local CSV (${filename})`,
    isSynthetic: false,
    points,
  };
  const summary = evaluateRealMarketSeries(instrument);
  return { instrument, summary };
}

export function RealMarketMenu({ instruments, onChangeInstruments }: RealMarketMenuProps) {
  const [activeTab, setActiveTab] = useState<MenuTab>('disk');
  const [diskFiles, setDiskFiles] = useState<DiskCsvEntry[]>([]);
  const [diskLoading, setDiskLoading] = useState(false);
  const [diskError, setDiskError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Fetch Real Data (ISIN / WKN) state
  const [fetchId, setFetchId] = useState('');
  const [fetchStart, setFetchStart] = useState(defaultStartIsoDate);
  const [fetchEnd, setFetchEnd] = useState(todayIsoDate);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchSuccess, setFetchSuccess] = useState<{
    name: string;
    symbol: string;
    currency: string;
    filename: string;
    upDays: number;
    downDays: number;
    totalDays: number;
  } | null>(null);

  // Generate Synthetic Data state
  const [synthRegime, setSynthRegime] = useState<SyntheticRegime>('rising');
  const [synthName, setSynthName] = useState('');
  const [synthDays, setSynthDays] = useState(90);

  const loadDiskFiles = useCallback(async () => {
    setDiskLoading(true);
    setDiskError(null);
    try {
      const resp = await fetch('/api/local-markets');
      if (!resp.ok) {
        throw new Error('Local markets endpoint unavailable.');
      }
      const data = (await resp.json()) as {
        files?: { filename: string; modifiedAt: string; csvText: string }[];
      };
      const parsed: DiskCsvEntry[] = [];
      for (const f of data.files ?? []) {
        try {
          const { instrument, summary } = buildInstrumentFromCsv(f.csvText, f.filename, 'disk');
          parsed.push({
            filename: f.filename,
            modifiedAt: f.modifiedAt,
            instrument,
            summary,
          });
        } catch {
          // Skip unparseable files in folder without crashing
        }
      }
      setDiskFiles(parsed);
    } catch {
      setDiskError(
        'Could not scan data/markets/ automatically. You can still upload CSVs directly below.',
      );
    } finally {
      setDiskLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiskFiles();
  }, [loadDiskFiles]);

  const addInstrument = (inst: InstrumentConfig) => {
    if (instruments.some((x) => x.id === inst.id)) return;
    if (instruments.length < 3) {
      onChangeInstruments([...instruments, inst]);
    } else {
      // Replace the last synthetic instrument if any, otherwise replace slot #3
      const synthIdx = [...instruments].reverse().findIndex((x) => x.isSynthetic);
      const replaceIdx = synthIdx !== -1 ? instruments.length - 1 - synthIdx : 2;
      const next = [...instruments];
      next[replaceIdx] = inst;
      onChangeInstruments(next);
    }
  };

  const removeInstrument = (id: string) => {
    onChangeInstruments(instruments.filter((x) => x.id !== id));
  };

  const updateInstrumentMeta = (
    idx: number,
    patch: Partial<Pick<InstrumentConfig, 'name' | 'currency' | 'source'>>,
  ) => {
    const next = instruments.map((inst, i) => (i === idx ? { ...inst, ...patch } : inst));
    onChangeInstruments(next);
  };

  const handleUploadFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadError(null);
    const next = [...instruments];
    try {
      for (const file of Array.from(files)) {
        const text = await file.text();
        const { instrument } = buildInstrumentFromCsv(text, file.name, `upload-${Date.now()}`);
        if (next.length < 3) {
          next.push(instrument);
        } else {
          next[2] = instrument;
        }
      }
      onChangeInstruments(next.slice(0, 3));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to parse CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleFetchRealData = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = fetchId.trim().toUpperCase();
    if (!cleaned) {
      setFetchError('Please enter an ISIN or WKN.');
      return;
    }

    setFetching(true);
    setFetchError(null);
    setFetchSuccess(null);

    try {
      const resp = await fetch('/api/local-markets/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: cleaned,
          start: fetchStart,
          end: fetchEnd || todayIsoDate(),
        }),
      });
      const data = (await resp.json()) as {
        error?: string;
        filename?: string;
        csvText?: string;
        meta?: {
          name: string;
          symbol: string;
          currency: string;
          upDays: number;
          downDays: number;
          evaluatedDays: number;
        };
      };
      if (!resp.ok || !data.csvText || !data.filename) {
        throw new Error(data.error ?? 'Failed to fetch market data.');
      }

      const { instrument, summary } = buildInstrumentFromCsv(data.csvText, data.filename, 'disk');
      addInstrument(instrument);
      setFetchSuccess({
        name: instrument.name,
        symbol: data.meta?.symbol ?? cleaned,
        currency: instrument.currency,
        filename: data.filename,
        upDays: summary.upDays,
        downDays: summary.downDays,
        totalDays: summary.totalDays,
      });
      setFetchId('');
      await loadDiskFiles();
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Could not fetch CSV.');
    } finally {
      setFetching(false);
    }
  };

  const handleGenerateSynthetic = (e: FormEvent) => {
    e.preventDefault();
    const generated = createSyntheticInstrument({
      regime: synthRegime,
      name: synthName.trim() || undefined,
      days: synthDays,
    });
    addInstrument(generated);
    setSynthName('');
  };

  return (
    <section
      className="space-y-4 rounded-xl border border-[#30363D] bg-[#161B22] p-5"
      data-testid="real-market-menu"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[#E6EDF3]">
            Real Market Datasets ({instruments.length} / 3 active)
          </h2>
          <p className="text-xs text-[#9DA7B3]">
            Select CSVs from <code className="font-mono">data/markets/</code>, fetch new data by
            ISIN or WKN, or generate synthetic series.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeInstruments(createSyntheticInstruments())}
            className="rounded-md border border-[#30363D] bg-[#0D1117] px-3 py-1.5 text-xs text-[#9DA7B3] hover:text-[#E6EDF3]"
          >
            Load 3 Synthetic Presets
          </button>
          {instruments.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeInstruments([])}
              className="rounded-md border border-[#30363D] bg-[#0D1117] px-3 py-1.5 text-xs text-[#9DA7B3] hover:text-[#F85149]"
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* Active selected instruments (0..3) */}
      {instruments.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#30363D] bg-[#0D1117]/60 p-4 text-center text-sm text-[#9DA7B3]">
          No datasets selected yet. Pick a CSV from disk, fetch by ISIN/WKN, or generate synthetic
          data below.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {instruments.map((inst, idx) => {
            const summary = evaluateRealMarketSeries(inst);
            return (
              <div
                key={inst.id}
                className="flex flex-col justify-between rounded-lg border border-[#30363D] bg-[#0D1117] p-3.5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[#9DA7B3]">Slot #{idx + 1}</span>
                    <div className="flex items-center gap-1.5">
                      {inst.isSynthetic ? (
                        <span className="rounded bg-[#47380B] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#D29922]">
                          synthetic data
                        </span>
                      ) : (
                        <span className="rounded bg-[#0E3B2B] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#00C46A]">
                          CSV
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeInstrument(inst.id)}
                        className="rounded px-1.5 py-0.5 text-xs text-[#9DA7B3] hover:bg-[#4A1A1E] hover:text-[#F85149]"
                        title="Remove from session"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={inst.name}
                    onChange={(e) => updateInstrumentMeta(idx, { name: e.target.value })}
                    aria-label={`Instrument ${idx + 1} name`}
                    className="w-full rounded border border-[#30363D] bg-[#161B22] px-2.5 py-1 text-sm font-semibold text-[#E6EDF3]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={inst.currency}
                      onChange={(e) => updateInstrumentMeta(idx, { currency: e.target.value })}
                      aria-label={`Instrument ${idx + 1} currency`}
                      placeholder="Currency"
                      className="rounded border border-[#30363D] bg-[#161B22] px-2 py-1 font-mono text-xs text-[#E6EDF3]"
                    />
                    <input
                      type="text"
                      value={inst.source}
                      onChange={(e) => updateInstrumentMeta(idx, { source: e.target.value })}
                      aria-label={`Instrument ${idx + 1} source`}
                      placeholder="Source"
                      className="rounded border border-[#30363D] bg-[#161B22] px-2 py-1 text-xs text-[#E6EDF3]"
                    />
                  </div>

                  <div className="rounded bg-[#161B22] px-2.5 py-1.5 font-mono text-xs text-[#9DA7B3]">
                    <div>
                      {summary.startDate} → {summary.endDate}
                    </div>
                    <div className="mt-0.5 flex gap-3">
                      <span>
                        <MathFormula latex={`T = ${summary.totalDays}`} />
                      </span>
                      <span className="text-[#00C46A]">▲ {summary.upDays}</span>
                      <span className="text-[#F85149]">▼ {summary.downDays}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Source Menu Tabs */}
      <div className="rounded-xl border border-[#30363D] bg-[#0D1117] p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#30363D] pb-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'disk', label: `Disk Folder (${diskFiles.length})` },
                { id: 'fetch', label: 'Fetch by ISIN / WKN' },
                { id: 'synthetic', label: 'Generate Synthetic' },
              ] as { id: MenuTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                data-testid={`market-menu-tab-${tab.id}`}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeTab === tab.id
                    ? 'bg-[#00C46A] text-[#0D1117]'
                    : 'border border-[#30363D] bg-[#161B22] text-[#9DA7B3] hover:text-[#E6EDF3]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <label className="cursor-pointer rounded-md border border-[#30363D] bg-[#161B22] px-3 py-1.5 text-xs font-semibold text-[#E6EDF3] hover:border-[#00C46A] hover:text-[#00C46A]">
            Upload CSV from Disk...
            <input
              type="file"
              accept=".csv,text/csv"
              multiple
              onChange={handleUploadFiles}
              className="hidden"
            />
          </label>
        </div>

        {uploadError && (
          <div className="mb-3 rounded border border-[#F85149]/50 bg-[#4A1A1E] px-3 py-2 text-xs text-[#F85149]">
            {uploadError}
          </div>
        )}

        {/* Tab 1: Local Disk Folder (data/markets/) */}
        {activeTab === 'disk' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-[#9DA7B3]">
              <span>
                Folder: <code className="font-mono text-[#E6EDF3]">data/markets/</code> (gitignored
                for local CSVs)
              </span>
              <button
                type="button"
                onClick={() => void loadDiskFiles()}
                disabled={diskLoading}
                className="rounded border border-[#30363D] bg-[#161B22] px-2.5 py-1 text-xs text-[#E6EDF3] hover:border-[#9DA7B3]"
              >
                {diskLoading ? 'Scanning...' : 'Refresh'}
              </button>
            </div>

            {diskError && (
              <div className="rounded border border-[#D29922]/40 bg-[#47380B]/40 px-3 py-2 text-xs text-[#D29922]">
                {diskError}
              </div>
            )}

            {diskFiles.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#30363D] bg-[#161B22]/50 p-5 text-center text-xs text-[#9DA7B3]">
                No CSV files in <code className="font-mono text-[#E6EDF3]">data/markets/</code> yet.
                Use the <strong className="text-[#E6EDF3]">Fetch by ISIN / WKN</strong> tab or run{' '}
                <code className="font-mono text-[#00C46A]">
                  python3 scripts/fetch_market_csv.py
                </code>
                .
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {diskFiles.map((entry) => {
                  const isActive = instruments.some((x) => x.id === entry.instrument.id);
                  return (
                    <div
                      key={entry.filename}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#30363D] bg-[#161B22] p-3"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[#E6EDF3]">
                          {entry.instrument.name}
                        </div>
                        <div className="truncate font-mono text-[11px] text-[#9DA7B3]">
                          {entry.filename}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-3 font-mono text-xs text-[#9DA7B3]">
                          <span>
                            {entry.summary.startDate} → {entry.summary.endDate}
                          </span>
                          <span>T = {entry.summary.totalDays}</span>
                          <span className="text-[#00C46A]">▲ {entry.summary.upDays}</span>
                          <span className="text-[#F85149]">▼ {entry.summary.downDays}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          isActive
                            ? removeInstrument(entry.instrument.id)
                            : addInstrument(entry.instrument)
                        }
                        className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold ${
                          isActive
                            ? 'border border-[#00C46A]/50 bg-[#0E3B2B] text-[#00C46A]'
                            : 'bg-[#00C46A] text-[#0D1117] hover:brightness-110'
                        }`}
                      >
                        {isActive
                          ? 'Selected ✓'
                          : instruments.length >= 3
                            ? 'Use (Replace)'
                            : '+ Add'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Fetch Real Data via Python script (ISIN / WKN) */}
        {activeTab === 'fetch' && (
          <form onSubmit={handleFetchRealData} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <label className="flex flex-col gap-1 text-xs text-[#9DA7B3] md:col-span-5">
                ISIN or WKN
                <input
                  type="text"
                  value={fetchId}
                  onChange={(e) => setFetchId(e.target.value)}
                  placeholder="e.g. IE00B4L5Y983, A0RPWH, 870747"
                  data-testid="fetch-isin-input"
                  className="rounded-md border border-[#30363D] bg-[#161B22] px-3 py-2 font-mono text-sm uppercase text-[#E6EDF3] focus:border-[#00C46A] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-[#9DA7B3] md:col-span-3">
                Start Date
                <input
                  type="date"
                  value={fetchStart}
                  onChange={(e) => setFetchStart(e.target.value)}
                  className="rounded-md border border-[#30363D] bg-[#161B22] px-3 py-2 font-mono text-sm text-[#E6EDF3]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-[#9DA7B3] md:col-span-3">
                End Date (default: today)
                <input
                  type="date"
                  value={fetchEnd}
                  onChange={(e) => setFetchEnd(e.target.value)}
                  className="rounded-md border border-[#30363D] bg-[#161B22] px-3 py-2 font-mono text-sm text-[#E6EDF3]"
                />
              </label>

              <div className="flex items-end md:col-span-1">
                <button
                  type="submit"
                  disabled={fetching}
                  data-testid="fetch-submit-button"
                  className="w-full rounded-md bg-[#00C46A] px-3 py-2 text-sm font-bold text-[#0D1117] hover:brightness-110 disabled:opacity-50"
                >
                  {fetching ? '...' : 'Fetch'}
                </button>
              </div>
            </div>

            {fetchError && (
              <div className="rounded border border-[#F85149]/50 bg-[#4A1A1E] px-3 py-2 text-xs text-[#F85149]">
                {fetchError}
              </div>
            )}

            {fetchSuccess && (
              <div className="rounded border border-[#00C46A]/50 bg-[#0E3B2B]/50 px-3.5 py-2.5 text-xs text-[#E6EDF3]">
                <div className="font-bold text-[#00C46A]">
                  ✓ Resolved &amp; saved: {fetchSuccess.name} ({fetchSuccess.symbol},{' '}
                  {fetchSuccess.currency})
                </div>
                <div className="mt-0.5 font-mono text-[#9DA7B3]">
                  data/markets/{fetchSuccess.filename} · T = {fetchSuccess.totalDays} (▲{' '}
                  {fetchSuccess.upDays} / ▼ {fetchSuccess.downDays})
                </div>
              </div>
            )}

            <div className="rounded bg-[#161B22] px-3 py-2 font-mono text-[11px] text-[#9DA7B3]">
              CLI equivalent:{' '}
              <span className="text-[#E6EDF3]">
                python3 scripts/fetch_market_csv.py --id {fetchId.trim().toUpperCase() || '870747'}{' '}
                --start {fetchStart} --end {fetchEnd}
              </span>
            </div>
          </form>
        )}

        {/* Tab 3: Generate Synthetic Series */}
        {activeTab === 'synthetic' && (
          <form
            onSubmit={handleGenerateSynthetic}
            className="grid grid-cols-1 gap-3 md:grid-cols-12"
          >
            <label className="flex flex-col gap-1 text-xs text-[#9DA7B3] md:col-span-3">
              Market Regime
              <select
                value={synthRegime}
                onChange={(e) => setSynthRegime(e.target.value as SyntheticRegime)}
                className="rounded-md border border-[#30363D] bg-[#161B22] px-3 py-2 text-sm text-[#E6EDF3]"
              >
                <option value="rising">Rising (more UP days)</option>
                <option value="falling">Falling (more DOWN days)</option>
                <option value="sideways">Sideways (large swings)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#9DA7B3] md:col-span-4">
              Custom Label (optional)
              <input
                type="text"
                value={synthName}
                onChange={(e) => setSynthName(e.target.value)}
                placeholder="e.g. Bullish Index (Synthetic)"
                className="rounded-md border border-[#30363D] bg-[#161B22] px-3 py-2 text-sm text-[#E6EDF3]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#9DA7B3] md:col-span-2">
              Trading Days
              <input
                type="number"
                min={10}
                max={260}
                value={synthDays}
                onChange={(e) => setSynthDays(Number(e.target.value))}
                className="rounded-md border border-[#30363D] bg-[#161B22] px-3 py-2 font-mono text-sm text-[#E6EDF3]"
              />
            </label>

            <div className="flex items-end md:col-span-3">
              <button
                type="submit"
                data-testid="generate-synthetic-button"
                className="w-full rounded-md bg-[#00C46A] px-4 py-2 text-sm font-bold text-[#0D1117] hover:brightness-110"
              >
                + Generate &amp; Add
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
