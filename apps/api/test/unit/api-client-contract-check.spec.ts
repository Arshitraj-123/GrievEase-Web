import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

interface ApiRoute {
  method: string;
  path: string;
  pattern: RegExp;
  file: string;
}

interface ClientCall {
  method: string;
  rawPath: string;
  normalizedPath: string;
  line: number;
}

describe('Frontend API Client vs Backend Controller Contract Check (Catch Route Mismatches)', () => {
  const rootDir = path.resolve(__dirname, '../../../../');
  const apiClientPath = path.resolve(rootDir, 'apps/web/src/lib/api-client.ts');
  const modulesDir = path.resolve(rootDir, 'apps/api/src/modules');

  // 1. Scan and parse all routes exposed by NestJS controllers
  function scanControllerRoutes(dir: string): ApiRoute[] {
    const routes: ApiRoute[] = [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        routes.push(...scanControllerRoutes(fullPath));
      } else if (entry.name.endsWith('.controller.ts')) {
        const content = fs.readFileSync(fullPath, 'utf-8');

        // A single file may contain multiple controllers (e.g. ResidentController and AdminController)
        const controllerBlocks = content.split(/(?=@Controller\()/g);

        for (const block of controllerBlocks) {
          const controllerMatch = block.match(/@Controller\(([^)]*)\)/);
          if (!controllerMatch) continue;

          let basePaths: string[] = [''];
          const rawArg = controllerMatch[1].trim();
          if (rawArg.startsWith('[') && rawArg.endsWith(']')) {
            const items = rawArg
              .slice(1, -1)
              .split(',')
              .map((s) => s.trim().replace(/['"]/g, ''))
              .filter(Boolean);
            basePaths = items.length > 0 ? items : [''];
          } else if (rawArg) {
            basePaths = [rawArg.replace(/['"]/g, '').trim()];
          }

          const methodRegex = /@(Get|Post|Put|Delete|Patch)\(([^)]*)\)/g;
          let m: RegExpExecArray | null;

          while ((m = methodRegex.exec(block)) !== null) {
            const httpMethod = m[1].toUpperCase();
            const rawSub = (m[2] || '').trim();

            let subPaths: string[] = [''];
            if (rawSub.startsWith('[') && rawSub.endsWith(']')) {
              const items = rawSub
                .slice(1, -1)
                .split(',')
                .map((s) => s.trim().replace(/['"]/g, ''))
                .filter(Boolean);
              subPaths = items.length > 0 ? items : [''];
            } else if (rawSub) {
              subPaths = [rawSub.replace(/['"]/g, '').trim()];
            }

            for (const bp of basePaths) {
              for (const sp of subPaths) {
                let fullRoute = '/' + [bp, sp].filter(Boolean).join('/').replace(/\/+/g, '/');
                if (fullRoute.endsWith('/') && fullRoute.length > 1) {
                  fullRoute = fullRoute.slice(0, -1);
                }

                // Normalize route pattern
                const regexStr = '^' + fullRoute.replace(/:[a-zA-Z0-9_]+/g, '[^/]+') + '$';
                routes.push({
                  method: httpMethod,
                  path: fullRoute,
                  pattern: new RegExp(regexStr),
                  file: path.relative(rootDir, fullPath),
                });
              }
            }
          }
        }
      }
    }

    return routes;
  }

  // 2. Scan and parse all request(...) calls in api-client.ts
  function scanClientCalls(filePath: string): ClientCall[] {
    const content = fs.readFileSync(filePath, 'utf-8');
    const calls: ClientCall[] = [];

    // Match each request(...) call across potentially multiple lines
    const regex = /request(?:<[^>]+>)?\(\s*([`'"])([\s\S]*?)\1([\s\S]*?)\)/g;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(content)) !== null) {
      const quoteChar = match[1];
      const rawArg = match[2];
      const optionsArg = match[3] || '';

      // Find line number
      const line = content.slice(0, match.index).split('\n').length;

      // Detect HTTP method from optionsArg
      let method = 'GET';
      if (/method:\s*['"]POST['"]/.test(optionsArg)) {
        method = 'POST';
      } else if (/method:\s*['"]PUT['"]/.test(optionsArg)) {
        method = 'PUT';
      } else if (/method:\s*['"]DELETE['"]/.test(optionsArg)) {
        method = 'DELETE';
      } else if (/method:\s*['"]PATCH['"]/.test(optionsArg)) {
        method = 'PATCH';
      }

      // Extract and normalize the path
      let cleanPath = rawArg;
      // 1. Cut off literal query params
      cleanPath = cleanPath.split('?')[0];

      // 2. Strip any query variable interpolation not preceded by / (e.g. /passes${q})
      cleanPath = cleanPath.replace(/(?<!\/)\$\{[^}]*[\s\S]*$/, '');

      // 3. Replace path parameters (preceded by /) with /SAMPLE_ID
      cleanPath = cleanPath.replace(/\/\$\{[^}]+\}/g, '/SAMPLE_ID');
      cleanPath = cleanPath.replace(/\/+/g, '/');

      const normalized = cleanPath.endsWith('/') && cleanPath.length > 1 ? cleanPath.slice(0, -1) : cleanPath;

      if (normalized.startsWith('/')) {
        calls.push({
          method,
          rawPath: rawArg,
          normalizedPath: normalized,
          line,
        });
      }
    }

    return calls;
  }

  it('every client API request in api-client.ts must match an existing route in NestJS controllers', () => {
    const apiRoutes = scanControllerRoutes(modulesDir);
    const clientCalls = scanClientCalls(apiClientPath);

    expect(apiRoutes.length).toBeGreaterThan(50);
    expect(clientCalls.length).toBeGreaterThan(40);

    const missingRoutes: { method: string; path: string; line: number }[] = [];

    for (const call of clientCalls) {
      // Check if any API route matches this client call's method and normalized path
      const matched = apiRoutes.some(
        (r) => r.method === call.method && r.pattern.test(call.normalizedPath)
      );

      if (!matched) {
        missingRoutes.push({
          method: call.method,
          path: call.normalizedPath,
          line: call.line,
        });
      }
    }

    if (missingRoutes.length > 0) {
      console.error('❌ Found API calls in web client with NO matching backend route:');
      console.table(missingRoutes);
    }

    expect(missingRoutes).toEqual([]);
  });
});
