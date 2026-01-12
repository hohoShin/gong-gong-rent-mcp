import { Router, Request, Response } from 'express';
import { HWSPR02_CODES } from '../utils/hwspr02-parameter-codes';
import { ParameterCodesResponse } from '../types';
import { hwspr02Service } from '../services/hwspr02.service';
import { findRegionMatches, resolveHwspr02Codes } from '../utils/hwspr02-code-resolver';
import { hybridCache } from '../utils/cache';

const router: Router = Router();

const getSectionData = (section: string): ParameterCodesResponse => {
  switch (section) {
    case 'brtc':
      return { section, data: HWSPR02_CODES.brtc };
    case 'regions':
      return { section, data: HWSPR02_CODES.regions };
    case 'codes':
      return { section, data: HWSPR02_CODES.codes };
    case 'all':
    default:
      return { section: 'all', data: HWSPR02_CODES };
  }
};

const parsePositiveInt = (value: unknown, fallback: number): number => {
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.floor(parsed);
  }
  return fallback;
};

const RENTAL_ONLY_FIELDS = ['lfstsTyAt', 'bassMtRntchrgSe'] as const;

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

const CACHE_TTL_MS = 60_000;

const stableStringify = (value: unknown): string => {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const entries = keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
  return `{${entries.join(',')}}`;
};

const createCacheKey = (toolName: string, args: Record<string, unknown>): string =>
  `mcp:${toolName}:${stableStringify(args)}`;

type CodeListEntry = {
  code: string;
  name: string;
};

type RegionListEntry = {
  brtcCode: string;
  brtcName: string;
  signguCode: string;
  signguName: string;
};

const filterBySearch = <T extends Record<string, string>>(entries: T[], search?: string): T[] => {
  if (!search) {
    return entries;
  }
  const normalized = search.trim().toLowerCase();
  return entries.filter((entry) =>
    Object.values(entry).some((value) => value.toLowerCase().includes(normalized)),
  );
};

const listCodeEntries = (
  codeType: string,
  search?: string,
): {
  codeType: string;
  total: number;
  entries?: CodeListEntry[];
  regions?: RegionListEntry[];
  grouped?: Record<string, CodeListEntry[]>;
} => {
  if (codeType === 'brtc') {
    const entries = filterBySearch(
      HWSPR02_CODES.brtc.map((entry) => ({
        code: entry['광역시도코드'],
        name: entry['광역시도'],
      })),
      search,
    );
    return { codeType, total: entries.length, entries };
  }

  if (codeType === 'regions') {
    const regions = filterBySearch(
      HWSPR02_CODES.regions.map((entry) => ({
        brtcCode: entry.brtcCode,
        brtcName: entry.brtcName,
        signguCode: entry.signguCode,
        signguName: entry.signguName,
      })),
      search,
    );
    return { codeType, total: regions.length, regions };
  }

  if (codeType === 'all') {
    const grouped = {
      houseTy: filterBySearch([...HWSPR02_CODES.codes.houseTy], search),
      suplyTy: filterBySearch([...HWSPR02_CODES.codes.suplyTy], search),
      lfstsTyAt: filterBySearch([...HWSPR02_CODES.codes.lfstsTyAt], search),
      bassMtRntchrgSe: filterBySearch([...HWSPR02_CODES.codes.bassMtRntchrgSe], search),
    };
    const total = Object.values(grouped).reduce((sum, entries) => sum + entries.length, 0);
    return { codeType, total, grouped };
  }

  const codeGroup = HWSPR02_CODES.codes as Record<string, CodeListEntry[]>;
  const entries = codeGroup[codeType];
  if (entries) {
    const filtered = filterBySearch([...entries], search);
    return { codeType, total: filtered.length, entries: filtered };
  }

  throw new Error(`Invalid codeType: ${codeType}`);
};

// JSON-RPC 2.0 MCP Protocol 엔드포인트 (MCP Inspector용)
router.post('/', async (req: Request, res: Response) => {
  const { jsonrpc, id, method, params } = req.body;

  console.log('MCP Request:', req.body);

  // JSON-RPC 2.0 validation
  if (jsonrpc !== '2.0') {
    return res.status(400).json({
      jsonrpc: '2.0',
      id: id || null,
      error: {
        code: -32600,
        message: 'Invalid Request: jsonrpc must be "2.0"',
      },
    });
  }

  switch (method) {
    case 'initialize':
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion,
          capabilities: {
            tools: {
              listChanged: true,
            },
            resources: {},
            prompts: {},
          },
          serverInfo: {
            name: 'Gong Gong Rent MCP Server',
            version: '1.0.0',
          },
        },
      });

    case 'notifications/initialized':
      return res.status(202).send('Accepted');

    case 'tools/list':
      try {
        const tools = [
          {
            name: 'get-parameter-codes',
            description: 'Get public rental housing parameter codes for HWSPR02 (sections: brtc, regions, codes, all).',
            inputSchema: {
              type: 'object',
              properties: {
                section: {
                  type: 'string',
                  description: 'Optional section to fetch (brtc, regions, codes, all). Default: all.',
                },
              },
              required: [],
            },
          },
          {
            name: 'resolve_region',
            description: 'Resolve region (signgu) with optional brtc filter. Supports partial matches and returns multiple candidates when ambiguous.',
            inputSchema: {
              type: 'object',
              properties: {
                signgu: {
                  type: 'string',
                  description: 'Required signgu (district) name or code. Partial matches are allowed.',
                },
                brtc: {
                  type: 'string',
                  description: 'Optional brtc (broad region) name or code for filtering.',
                },
              },
              required: ['signgu'],
            },
          },
          {
            name: 'list_codes',
            description: 'List or search parameter codes by codeType (including brtc, regions, or HWSPR02 codes).',
            inputSchema: {
              type: 'object',
              properties: {
                codeType: {
                  type: 'string',
                  description: 'Code type to list: brtc, regions, houseTy, suplyTy, lfstsTyAt, bassMtRntchrgSe, or all.',
                },
                search: {
                  type: 'string',
                  description: 'Optional search term to filter codes by name or code (partial match).',
                },
              },
              required: [],
            },
          },
          {
            name: 'list_public_housing_notices',
            description: 'List public housing notices for rental or sale based on HWSPR02 endpoints.',
            inputSchema: {
              type: 'object',
              properties: {
                kind: {
                  type: 'string',
                  enum: ['rent', 'sale'],
                  description: 'Notice kind. Use rent for rental notices, sale for public sale notices.',
                },
                pageNo: {
                  type: 'number',
                  description: 'Page number (1-based). Default: 1.',
                },
                numOfRows: {
                  type: 'number',
                  description: 'Number of rows per page. Default: 10.',
                },
                brtc: {
                  type: 'string',
                  description: 'Broad region code or name.',
                },
                signgu: {
                  type: 'string',
                  description: 'District code or name.',
                },
                houseTy: {
                  type: 'string',
                  description: 'Housing type code or name.',
                },
                suplyTy: {
                  type: 'string',
                  description: 'Supply type code or name.',
                },
                lfstsTyAt: {
                  type: 'string',
                  description: 'Lifecycle type code or name (rental-only).',
                },
                bassMtRntchrgSe: {
                  type: 'string',
                  description: 'Base monthly rent category code or name (rental-only).',
                },
                serviceKey: {
                  type: 'string',
                  description: 'Optional service key for the HWSPR02 API.',
                },
              },
              required: ['kind'],
            },
          },
        ];

        return res.json({
          jsonrpc: '2.0',
          id,
          result: { tools },
        });
      } catch (error) {
        console.error('Failed to get tool list:', error);
        return res.status(500).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32603,
            message: `Failed to list tools: ${error instanceof Error ? error.message : 'Unknown error'}`,
          },
        });
      }

    case 'tools/call': {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};

      if (!toolName) {
        return res.status(400).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32602,
            message: 'Invalid params: tool name is required',
          },
        });
      }

      try {
        let mcpContent: Array<{ type: string; text: string }>;

        switch (toolName) {
          case 'get-parameter-codes': {
            const section = typeof toolArgs.section === 'string' ? toolArgs.section : 'all';
            const response = getSectionData(section);

            mcpContent = [
              {
                type: 'text',
                text: JSON.stringify(response, null, 2),
              },
            ];
            break;
          }
          case 'resolve_region': {
            const signgu = isNonEmptyString(toolArgs.signgu) ? toolArgs.signgu.trim() : '';
            if (!signgu) {
              return res.status(400).json({
                jsonrpc: '2.0',
                id,
                error: {
                  code: -32602,
                  message: 'Invalid params: signgu is required',
                },
              });
            }

            const brtc = isNonEmptyString(toolArgs.brtc) ? toolArgs.brtc.trim() : undefined;
            const cacheKey = createCacheKey(toolName, { signgu, brtc });
            const cached = await hybridCache.get<unknown>(cacheKey);

            const response =
              cached ??
              (() => {
                const matches = findRegionMatches(signgu, brtc);
                const status = matches.length === 0 ? 'not_found' : matches.length === 1 ? 'resolved' : 'ambiguous';
                return {
                  status,
                  query: { signgu, brtc },
                  total: matches.length,
                  matches,
                  resolved: matches.length === 1 ? matches[0] : undefined,
                };
              })();

            if (!cached) {
              await hybridCache.set(cacheKey, response, CACHE_TTL_MS);
            }

            mcpContent = [
              {
                type: 'text',
                text: JSON.stringify(response, null, 2),
              },
            ];
            break;
          }
          case 'list_codes': {
            const codeType = isNonEmptyString(toolArgs.codeType) ? toolArgs.codeType.trim() : 'all';
            const search = isNonEmptyString(toolArgs.search) ? toolArgs.search.trim() : undefined;
            const cacheKey = createCacheKey(toolName, { codeType, search });
            const cached = await hybridCache.get<unknown>(cacheKey);

            let response: ReturnType<typeof listCodeEntries> & { search?: string };
            if (cached) {
              response = cached as typeof response;
            } else {
              try {
                response = { ...listCodeEntries(codeType, search), search };
              } catch (error) {
                return res.status(400).json({
                  jsonrpc: '2.0',
                  id,
                  error: {
                    code: -32602,
                    message: error instanceof Error ? error.message : 'Invalid codeType',
                  },
                });
              }
              await hybridCache.set(cacheKey, response, CACHE_TTL_MS);
            }

            mcpContent = [
              {
                type: 'text',
                text: JSON.stringify(response, null, 2),
              },
            ];
            break;
          }
          case 'list_public_housing_notices': {
            const kind = typeof toolArgs.kind === 'string' ? toolArgs.kind : '';
            if (kind !== 'rent' && kind !== 'sale') {
              return res.status(400).json({
                jsonrpc: '2.0',
                id,
                error: {
                  code: -32602,
                  message: 'Invalid params: kind must be "rent" or "sale"',
                },
              });
            }

            const warnings: string[] = [];
            const rentalOnlyInputs: Record<string, string> = {};
            RENTAL_ONLY_FIELDS.forEach((field) => {
              if (isNonEmptyString(toolArgs[field])) {
                rentalOnlyInputs[field] = toolArgs[field];
              }
            });

            if (kind === 'sale' && Object.keys(rentalOnlyInputs).length > 0) {
              Object.entries(rentalOnlyInputs).forEach(([field, value]) => {
                warnings.push(`Ignored rental-only field "${field}" for sale kind (value: "${value}").`);
              });
            }

            const pageNo = parsePositiveInt(toolArgs.pageNo, 1);
            const numOfRows = parsePositiveInt(toolArgs.numOfRows, 10);

            const resolutionInput = {
              brtc: isNonEmptyString(toolArgs.brtc) ? toolArgs.brtc : undefined,
              signgu: isNonEmptyString(toolArgs.signgu) ? toolArgs.signgu : undefined,
              houseTy: isNonEmptyString(toolArgs.houseTy) ? toolArgs.houseTy : undefined,
              suplyTy: isNonEmptyString(toolArgs.suplyTy) ? toolArgs.suplyTy : undefined,
              lfstsTyAt: kind === 'rent' && isNonEmptyString(toolArgs.lfstsTyAt) ? toolArgs.lfstsTyAt : undefined,
              bassMtRntchrgSe:
                kind === 'rent' && isNonEmptyString(toolArgs.bassMtRntchrgSe) ? toolArgs.bassMtRntchrgSe : undefined,
            };

            const { resolved, meta: resolveMeta } = resolveHwspr02Codes(resolutionInput);

            const normalizedInputs = {
              kind,
              pageNo,
              numOfRows,
              brtc: resolved.brtc,
              region: resolved.region,
              houseTy: resolved.houseTy,
              suplyTy: resolved.suplyTy,
              lfstsTyAt: resolved.lfstsTyAt,
              bassMtRntchrgSe: resolved.bassMtRntchrgSe,
              suplyTyNormalization:
                resolveMeta.originalSuplyTy && resolveMeta.normalizedSuplyTy
                  ? {
                      original: resolveMeta.originalSuplyTy,
                      normalized: resolveMeta.normalizedSuplyTy,
                    }
                  : undefined,
            };

            const paramsToSend: Record<string, string | number> = {
              pageNo,
              numOfRows,
            };

            if (resolved.brtc) {
              paramsToSend.brtcCode = resolved.brtc.code;
            }

            if (resolved.region) {
              paramsToSend.signguCode = resolved.region.signguCode;
            }

            if (resolved.houseTy) {
              paramsToSend.houseTy = resolved.houseTy.code;
            }

            if (resolved.suplyTy) {
              paramsToSend.suplyTy = resolved.suplyTy.code;
            }

            if (kind === 'rent' && resolved.lfstsTyAt) {
              paramsToSend.lfstsTyAt = resolved.lfstsTyAt.code;
            }

            if (kind === 'rent' && resolved.bassMtRntchrgSe) {
              paramsToSend.bassMtRntchrgSe = resolved.bassMtRntchrgSe.code;
            }

            if (isNonEmptyString(toolArgs.serviceKey)) {
              paramsToSend.serviceKey = toolArgs.serviceKey.trim();
            }

            const endpoint = kind === 'rent' ? '/rsdtRcritNtcList' : '/ltRsdtRcritNtcList';
            const response =
              kind === 'rent'
                ? await hwspr02Service.getRentNotices<Record<string, unknown>>(paramsToSend)
                : await hwspr02Service.getSaleNotices<Record<string, unknown>>(paramsToSend);

            const meta = {
              fetchedAt: response.meta.fetchedAt,
              kind,
              endpoint,
              pageNo,
              numOfRows,
              totalCount: response.meta.totalCount,
              resultCode: response.meta.resultCode,
              resultMsg: response.meta.resultMsg,
              normalizedInputs,
              warnings: warnings.length > 0 ? warnings : undefined,
            };

            const resultPayload = {
              meta,
              items: response.items,
            };

            mcpContent = [
              {
                type: 'text',
                text: JSON.stringify(resultPayload, null, 2),
              },
            ];
            break;
          }

          default:
            return res.status(400).json({
              jsonrpc: '2.0',
              id,
              error: {
                code: -32601,
                message: `Unknown tool: ${toolName}`,
              },
            });
        }

        return res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: mcpContent,
          },
        });
      } catch (error) {
        console.error('Gong Gong Rent tool execution error:', error);
        return res.status(500).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32603,
            message: `Failed to execute tool: ${error instanceof Error ? error.message : 'Unknown error'}`,
          },
        });
      }
    }

    case 'resources/list':
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [],
        },
      });

    case 'prompts/list':
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          prompts: [],
        },
      });

    default:
      return res.status(400).json({
        jsonrpc: '2.0',
        id,
        error: {
          code: -32601,
          message: `Method not found: ${method}`,
        },
      });
  }
});

export default router;
