import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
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
  idPrefix = 'disk',
): { instrument: InstrumentConfig; summary: RealMarketSeriesResult } {
  const { points, meta } = parsePriceCsv(csvText);
  const fallbackName = filename
    .replace(/\.csv$/i, '')
    .replace(/^\d{4}-\d{2}-\d{2}_\d{6}_/, '')
    .replace(/[_-]+/g, ' ');
  const instrument: InstrumentConfig = {
    id: `${idPrefix}-${filename}`,
    name: meta?.name || fallbackName || 'Imported CSV',
    identifier: meta?.identifier || meta?.symbol || undefined,
    currency: meta?.currency || 'USD',
    source: meta?.source || `Local CSV (${filename})`,
    isSynthetic: false,
    points,
  };
  const summary = evaluateRealMarketSeries(instrument);
  return { instrument, summary };
}

export function RealMarketMenu({ instruments, onChangeInstruments }: RealMarketMenuProps) {
  const [diskFiles, setDiskFiles] = useState<DiskCsvEntry[]>([]);
  const [diskLoading, setDiskLoading] = useState(false);
  const [diskError, setDiskError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Track whether we already ran initial auto-selection from data/markets/
  const didAutoSelectRef = useRef(false);
  const initialInstrumentCountRef = useRef(instruments.length);

  // Generate new CSV via Python script (ISIN / WKN)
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

  // Optional generic synthetic generator
  const [showSyntheticForm, setShowSyntheticForm] = useState(false);
  const [synthRegime, setSynthRegime] = useState<SyntheticRegime>('rising');
  const [synthName, setSynthName] = useState('');
  const [synthDays, setSynthDays] = useState(90);

  const loadDiskFiles = useCallback(async (): Promise<DiskCsvEntry[]> => {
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
          // Ignore unparseable CSVs without breaking the UI
        }
      }
      setDiskFiles(parsed);
      return parsed;
    } catch {
      setDiskError(
        'Could not scan data/markets/ automatically. You can still upload CSV files below.',
      );
      return [];
    } finally {
      setDiskLoading(false);
    }
  }, []);

  // On mount: scan data/markets/ and auto-select up to 3 local CSVs if none are selected yet
  useEffect(() => {
    void (async () => {
      const files = await loadDiskFiles();
      if (
        !didAutoSelectRef.current &&
        initialInstrumentCountRef.current === 0 &&
        files.length > 0
      ) {
        didAutoSelectRef.current = true;
        onChangeInstruments(files.slice(0, 3).map((f) => f.instrument));
      } else {
        didAutoSelectRef.current = true;
      }
    })();
  }, [loadDiskFiles, onChangeInstruments]);

  const addInstrument = (inst: InstrumentConfig) => {
    if (instruments.some((x) => x.id === inst.id)) return;
    if (instruments.length < 3) {
      onChangeInstruments([...instruments, inst]);
    } else {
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
    setUploadStatus(null);
    const next = [...instruments];
    let savedToDiskCount = 0;

    try {
      for (const file of Array.from(files)) {
        const text = await file.text();
        // Validate CSV before saving to disk
        let finalFilename = file.name;
        let idPrefix = `upload-${Date.now()}`;

        // Try saving into data/markets/ on disk via local Vite middleware
        try {
          const saveResp = await fetch('/api/local-markets/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: file.name, csvText: text }),
          });
          if (saveResp.ok) {
            const saved = (await saveResp.json()) as { filename?: string };
            if (saved.filename) {
              finalFilename = saved.filename;
              idPrefix = 'disk';
              savedToDiskCount += 1;
            }
          }
        } catch {
          // Fall back gracefully to in-memory only when not running Vite middleware
        }

        const { instrument } = buildInstrumentFromCsv(text, finalFilename, idPrefix);
        if (!next.some((x) => x.id === instrument.id)) {
          if (next.length < 3) {
            next.push(instrument);
          } else {
            next[2] = instrument;
          }
        }
      }
      onChangeInstruments(next.slice(0, 3));
      if (savedToDiskCount > 0) {
        setUploadStatus(
          `Saved ${savedToDiskCount} CSV file${savedToDiskCount > 1 ? 's' : ''} into data/markets/.`,
        );
        await loadDiskFiles();
      }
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
      setFetchError(err instanceof Error ? err.message : 'Could not generate CSV.');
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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-[#E6EDF3]">
            Real Market Datasets ({instruments.length} / 3 selected)
          </h2>
          <p className="text-xs text-[#9DA7B3]">
            Load CSVs from <code className="font-mono text-[#E6EDF3]">data/markets/</code>, put a
            CSV into the folder, or generate a new CSV by ISIN/WKN via Python.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeInstruments(createSyntheticInstruments())}
            data-testid="load-generic-synthetic-button"
            className="rounded-md border border-[#30363D] bg-[#0D1117] px-3 py-1.5 text-xs text-[#9DA7B3] hover:text-[#E6EDF3]"
          >
            Generate Generic Synthetic Samples
          </button>
          <button
            type="button"
            onClick={() => setShowSyntheticForm((v) => !v)}
            className="rounded-md border border-[#30363D] bg-[#0D1117] px-3 py-1.5 text-xs text-[#9DA7B3] hover:text-[#E6EDF3]"
          >
            {showSyntheticForm ? 'Hide Custom Synthetic' : 'Custom Synthetic...'}
          </button>
          {instruments.length > 0 && (
            <button
              type="button"
              onClick={() => onChangeInstruments([])}
              className="rounded-md border border-[#30363D] bg-[#0D1117] px-3 py-1.5 text-xs text-[#9DA7B3] hover:text-[#F85149]"
            >
              Clear Selected
            </button>
          )}
        </div>
      </div>

      {/* Selected for Session (0..3) */}
      {instruments.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#30363D] bg-[#0D1117]/60 p-4 text-center text-sm text-[#9DA7B3]">
          No market datasets selected yet. Pick a CSV from{' '}
          <code className="font-mono text-[#E6EDF3]">data/markets/</code>, upload one into the
          folder, generate a new CSV by ISIN/WKN below, or click{' '}
          <strong className="text-[#E6EDF3]">Generate Generic Synthetic Samples</strong>.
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
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs text-[#9DA7B3]">#{idx + 1}</span>
                      {inst.identifier && (
                        <span className="rounded bg-[#161B22] px-1.5 py-0.5 font-mono text-[10px] text-[#9DA7B3]">
                          {inst.identifier}
                        </span>
                      )}
                    </div>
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
                    className="w-full rounded border border-[#30363D] bg-[#161B22] px-2.5 py-1 text-sm font-bold text-[#E6EDF3]"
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

      {/* Optional Custom Synthetic Form */}
      {showSyntheticForm && (
        <form
          onSubmit={handleGenerateSynthetic}
          className="grid grid-cols-1 gap-3 rounded-xl border border-[#30363D] bg-[#0D1117] p-4 md:grid-cols-12"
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
            Label (optional)
            <input
              type="text"
              value={synthName}
              onChange={(e) => setSynthName(e.target.value)}
              placeholder="e.g. Sample Series (Synthetic)"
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
              + Generate Synthetic
            </button>
          </div>
        </form>
      )}

      {/* Two main side-by-side panels: Local Folder (data/markets/) + Generate New CSV (ISIN/WKN) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Panel 1: Local Disk Folder (data/markets/) */}
        <div className="space-y-3 rounded-xl border border-[#30363D] bg-[#0D1117] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#30363D] pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-[#E6EDF3]">
                Local CSV Folder{' '}
                <code className="font-mono text-xs text-[#00C46A]">data/markets/</code> (
                {diskFiles.length})
              </h3>
              <p className="text-[11px] text-[#9DA7B3]">
                CSVs found on disk in the project folder — or put a CSV directly into it.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer rounded-md border border-[#00C46A]/60 bg-[#0E3B2B] px-3 py-1.5 text-xs font-semibold text-[#00C46A] hover:brightness-125">
                Put CSV in Folder...
                <input
                  type="file"
                  accept=".csv,text/csv"
                  multiple
                  onChange={handleUploadFiles}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => void loadDiskFiles()}
                disabled={diskLoading}
                className="rounded border border-[#30363D] bg-[#161B22] px-2.5 py-1.5 text-xs text-[#E6EDF3] hover:border-[#9DA7B3]"
              >
                {diskLoading ? 'Scanning...' : 'Refresh'}
              </button>
            </div>
          </div>

          {uploadStatus && (
            <div className="rounded border border-[#00C46A]/50 bg-[#0E3B2B]/50 px-3 py-2 text-xs text-[#00C46A]">
              {uploadStatus}
            </div>
          )}

          {uploadError && (
            <div className="rounded border border-[#F85149]/50 bg-[#4A1A1E] px-3 py-2 text-xs text-[#F85149]">
              {uploadError}
            </div>
          )}

          {diskError && (
            <div className="rounded border border-[#D29922]/40 bg-[#47380B]/40 px-3 py-2 text-xs text-[#D29922]">
              {diskError}
            </div>
          )}

          {diskFiles.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#30363D] bg-[#161B22]/50 p-5 text-center text-xs text-[#9DA7B3]">
              No CSV files found in <code className="font-mono text-[#E6EDF3]">data/markets/</code>{' '}
              yet. Drop CSV files there, click{' '}
              <strong className="text-[#E6EDF3]">Put CSV in Folder...</strong>, or generate a new
              one on the right.
            </div>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {diskFiles.map((entry) => {
                const isActive = instruments.some((x) => x.id === entry.instrument.id);
                return (
                  <div
                    key={entry.filename}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#30363D] bg-[#161B22] p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-[#E6EDF3]">
                          {entry.instrument.name}
                        </span>
                        {entry.instrument.identifier && (
                          <span className="shrink-0 rounded bg-[#0D1117] px-1.5 py-0.5 font-mono text-[10px] text-[#9DA7B3]">
                            {entry.instrument.identifier}
                          </span>
                        )}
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
                          : '+ Select'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Panel 2: Generate New CSV via Python Script (ISIN / WKN + Start/End Date) */}
        <form
          onSubmit={handleFetchRealData}
          className="space-y-3 rounded-xl border border-[#30363D] bg-[#0D1117] p-4 lg:col-span-5"
        >
          <div className="border-b border-[#30363D] pb-2.5">
            <h3 className="text-sm font-bold text-[#E6EDF3]">Generate New CSV (ISIN / WKN)</h3>
            <p className="text-[11px] text-[#9DA7B3]">
              Runs <code className="font-mono text-[#E6EDF3]">scripts/fetch_market_csv.py</code> and
              saves into <code className="font-mono text-[#E6EDF3]">data/markets/</code>.
            </p>
          </div>

          <label className="flex flex-col gap-1 text-xs text-[#9DA7B3]">
            ISIN or WKN
            <input
              type="text"
              value={fetchId}
              onChange={(e) => setFetchId(e.target.value)}
              placeholder="e.g. LU1781541179, A0RPWH, 870747"
              data-testid="fetch-isin-input"
              className="rounded-md border border-[#30363D] bg-[#161B22] px-3 py-2 font-mono text-sm uppercase text-[#E6EDF3] focus:border-[#00C46A] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1 text-xs text-[#9DA7B3]">
              Start Date
              <input
                type="date"
                value={fetchStart}
                onChange={(e) => setFetchStart(e.target.value)}
                className="rounded-md border border-[#30363D] bg-[#161B22] px-2.5 py-2 font-mono text-xs text-[#E6EDF3]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#9DA7B3]">
              End Date (default: today)
              <input
                type="date"
                value={fetchEnd}
                onChange={(e) => setFetchEnd(e.target.value)}
                className="rounded-md border border-[#30363D] bg-[#161B22] px-2.5 py-2 font-mono text-xs text-[#E6EDF3]"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={fetching}
            data-testid="fetch-submit-button"
            className="w-full rounded-md bg-[#00C46A] px-4 py-2 text-sm font-bold text-[#0D1117] hover:brightness-110 disabled:opacity-50"
          >
            {fetching ? 'Generating CSV via Python...' : 'Generate & Save CSV'}
          </button>

          {fetchError && (
            <div className="rounded border border-[#F85149]/50 bg-[#4A1A1E] px-3 py-2 text-xs text-[#F85149]">
              {fetchError}
            </div>
          )}

          {fetchSuccess && (
            <div className="rounded border border-[#00C46A]/50 bg-[#0E3B2B]/50 px-3 py-2 text-xs text-[#E6EDF3]">
              <div className="font-bold text-[#00C46A]">
                ✓ Saved: {fetchSuccess.name} ({fetchSuccess.currency})
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#9DA7B3]">
                {fetchSuccess.filename} · T = {fetchSuccess.totalDays} (▲ {fetchSuccess.upDays} / ▼{' '}
                {fetchSuccess.downDays})
              </div>
            </div>
          )}

          <div className="rounded bg-[#161B22] px-2.5 py-1.5 font-mono text-[10px] text-[#9DA7B3]">
            CLI:{' '}
            <span className="text-[#E6EDF3]">
              python3 scripts/fetch_market_csv.py --id{' '}
              {fetchId.trim().toUpperCase() || '<ISIN/WKN>'} --start {fetchStart} --end {fetchEnd}
            </span>
          </div>
        </form>
      </div>
    </section>
  );
}
