import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const execFileAsync = promisify(execFile);

const SAFE_ID_RE = /^[A-Za-z0-9]{6,12}$/;
const SAFE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf-8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function attachLocalMarketsMiddleware(
  middlewares: {
    use: (
      handler: (
        req: IncomingMessage,
        res: ServerResponse,
        next: (err?: unknown) => void,
      ) => void | Promise<void>,
    ) => void;
  },
  rootDir: string,
): void {
  const marketsDir = path.join(rootDir, 'data', 'markets');
  const scriptPath = path.join(rootDir, 'scripts', 'fetch_market_csv.py');

  middlewares.use(async (req, res, next) => {
    const urlPath = (req.url ?? '').split('?')[0] ?? '';

    if (urlPath === '/api/local-markets' && req.method === 'GET') {
      try {
        await fs.mkdir(marketsDir, { recursive: true });
        const entries = await fs.readdir(marketsDir);
        const csvNames = entries.filter((name) => name.toLowerCase().endsWith('.csv'));

        const files = await Promise.all(
          csvNames.map(async (filename) => {
            const fullPath = path.join(marketsDir, filename);
            const [stat, csvText] = await Promise.all([
              fs.stat(fullPath),
              fs.readFile(fullPath, 'utf-8'),
            ]);
            return {
              filename,
              modifiedAt: stat.mtime.toISOString(),
              csvText,
            };
          }),
        );

        files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
        sendJson(res, 200, { directory: 'data/markets', files });
      } catch (err) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Failed to list local CSVs.',
        });
      }
      return;
    }

    if (urlPath === '/api/local-markets/fetch' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const id = String(body.id ?? '')
          .trim()
          .toUpperCase();
        const start = String(body.start ?? '').trim();
        const end = String(body.end ?? '').trim();

        if (!SAFE_ID_RE.test(id)) {
          sendJson(res, 400, {
            error: 'Enter a valid ISIN (12 chars) or WKN (6 alphanumeric chars).',
          });
          return;
        }
        if (start && !SAFE_DATE_RE.test(start)) {
          sendJson(res, 400, { error: 'Start date must be YYYY-MM-DD.' });
          return;
        }
        if (end && !SAFE_DATE_RE.test(end)) {
          sendJson(res, 400, { error: 'End date must be YYYY-MM-DD.' });
          return;
        }

        const cliArgs = [scriptPath, '--id', id, '--out-dir', marketsDir, '--json'];
        if (start) cliArgs.push('--start', start);
        if (end) cliArgs.push('--end', end);

        const { stdout } = await execFileAsync('python3', cliArgs, {
          cwd: rootDir,
          timeout: 30_000,
        });
        const meta = JSON.parse(stdout.trim()) as { filename: string };
        const csvText = await fs.readFile(path.join(marketsDir, meta.filename), 'utf-8');
        sendJson(res, 200, { meta, filename: meta.filename, csvText });
      } catch (err: unknown) {
        const execErr = err as { stderr?: string; message?: string };
        let message = execErr.message ?? 'Failed to fetch market data.';
        if (execErr.stderr) {
          try {
            const parsed = JSON.parse(execErr.stderr.trim()) as { error?: string };
            if (parsed.error) message = parsed.error;
          } catch {
            message = execErr.stderr.trim();
          }
        }
        sendJson(res, 400, { error: message });
      }
      return;
    }

    if (urlPath === '/api/local-markets/upload' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const rawName = String(body.filename ?? '').trim();
        const csvText = String(body.csvText ?? '');
        if (!rawName || !csvText.trim()) {
          sendJson(res, 400, { error: 'Filename and CSV content are required.' });
          return;
        }
        const base = path
          .basename(rawName)
          .replace(/[^A-Za-z0-9._-]/g, '_')
          .replace(/^\.+/, '');
        const safeName = base.toLowerCase().endsWith('.csv') ? base : `${base}.csv`;
        await fs.mkdir(marketsDir, { recursive: true });
        await fs.writeFile(path.join(marketsDir, safeName), csvText, 'utf-8');
        sendJson(res, 200, { filename: safeName, csvText });
      } catch (err) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Failed to save CSV into data/markets/.',
        });
      }
      return;
    }

    next();
  });
}

function localMarketsPlugin(): Plugin {
  let rootDir = process.cwd();
  return {
    name: 'local-markets-plugin',
    configResolved(config) {
      rootDir = config.root;
    },
    configureServer(server) {
      attachLocalMarketsMiddleware(server.middlewares, rootDir);
    },
    configurePreviewServer(server) {
      attachLocalMarketsMiddleware(server.middlewares, rootDir);
    },
  };
}

export default defineConfig({
  plugins: [react(), localMarketsPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
