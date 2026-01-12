import { Router, Request, Response } from 'express';
import { HWSPR02_CODES } from '../utils/hwspr02-parameter-codes';
import { hwspr02Service } from '../services/hwspr02.service';
import { findRegionMatches, resolveHwspr02Codes } from '../utils/hwspr02-code-resolver';
import { hybridCache } from '../utils/cache';
import { serverConfig } from '../config';
import { formatPublicHousingNoticesForAI } from '../utils/format';

const router: Router = Router();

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

const filterBySearch = <T extends Record<string, string>>(entries: readonly T[], search?: string): T[] => {
  if (!search) {
    return [...entries];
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
      houseTy: filterBySearch(HWSPR02_CODES.codes.houseTy, search),
      suplyTy: filterBySearch(HWSPR02_CODES.codes.suplyTy, search),
      lfstsTyAt: filterBySearch(HWSPR02_CODES.codes.lfstsTyAt, search),
      bassMtRntchrgSe: filterBySearch(HWSPR02_CODES.codes.bassMtRntchrgSe, search),
    };
    const total = Object.values(grouped).reduce((sum, entries) => sum + entries.length, 0);
    return { codeType, total, grouped };
  }

  const codeGroup = HWSPR02_CODES.codes as Record<string, readonly CodeListEntry[]>;
  const entries = codeGroup[codeType];
  if (entries) {
    const filtered = filterBySearch(entries, search);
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
            name: 'resolve_region',
            description: '광역시도(예: 서울, 경기도)의 시군구를 조회합니다. 시군구 필터를 지정하지 않으면 해당 광역시도의 모든 시군구를 반환합니다. 부분 일치를 지원하며 애매한 경우 여러 후보를 반환합니다.',
            inputSchema: {
              type: 'object',
              properties: {
                brtc: {
                  type: 'string',
                  description: '필수: 광역시도 이름 또는 코드 (예: "서울", "서울특별시", "11"). 부분 일치 허용.',
                },
                signgu: {
                  type: 'string',
                  description: '선택사항: 시군구 필터 (예: "강남구", "강남"). 지정하면 해당 시군구만 반환합니다.',
                },
              },
              required: ['brtc'],
            },
          },
          {
            name: 'list_codes',
            description: 'codeType별 파라미터 코드를 목록으로 조회하거나 검색합니다 (광역시도, 지역, HWSPR02 코드 포함).',
            inputSchema: {
              type: 'object',
              properties: {
                codeType: {
                  type: 'string',
                  description: '조회할 코드 타입: brtc(광역시도), regions(지역), houseTy(주택유형), suplyTy(공급유형), lfstsTyAt(생애주기), bassMtRntchrgSe(월임대료), 또는 all(전체).',
                },
                search: {
                  type: 'string',
                  description: '선택사항: 이름 또는 코드로 필터링할 검색어 (부분 일치).',
                },
              },
              required: [],
            },
          },
          {
            name: 'list_public_housing_notices',
            description: '공공주택 임대 또는 분양 공고를 조회합니다. 요약/메타/공고목록/힌트를 반환하며, 공고는 직관적인 영문 필드명(noticeId, noticeName, supplyInstitutionName, complexName, metropolitanCityName, districtName, recruitmentStartDate, minimumRentalDeposit 등)으로 제공됩니다. hints.fieldDescriptions에서 각 필드의 한글 설명을 확인할 수 있습니다.',
            inputSchema: {
              type: 'object',
              properties: {
                kind: {
                  type: 'string',
                  enum: ['rent', 'sale'],
                  description: '공고 종류. 임대 공고는 rent, 분양 공고는 sale 사용.',
                },
                pageNo: {
                  type: 'number',
                  description: '페이지 번호 (1부터 시작). 기본값: 1.',
                },
                numOfRows: {
                  type: 'number',
                  description: '페이지당 행 수. 기본값: 10.',
                },
                brtc: {
                  type: 'string',
                  description: '광역시도 코드 또는 이름.',
                },
                signgu: {
                  type: 'string',
                  description: '시군구 코드 또는 이름.',
                },
                houseTy: {
                  type: 'string',
                  description: '주택 유형 코드 또는 이름.',
                },
                suplyTy: {
                  type: 'string',
                  description: '공급 유형 코드 또는 이름.',
                },
                lfstsTyAt: {
                  type: 'string',
                  description: '생애주기 유형 코드 또는 이름 (임대 전용).',
                },
                bassMtRntchrgSe: {
                  type: 'string',
                  description: '기본 월임대료 구분 코드 또는 이름 (임대 전용).',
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
          case 'resolve_region': {
            const brtc = isNonEmptyString(toolArgs.brtc) ? toolArgs.brtc.trim() : '';
            if (!brtc) {
              return res.status(400).json({
                jsonrpc: '2.0',
                id,
                error: {
                  code: -32602,
                  message: 'Invalid params: brtc is required',
                },
              });
            }

            const signgu = isNonEmptyString(toolArgs.signgu) ? toolArgs.signgu.trim() : undefined;
            const cacheKey = createCacheKey(toolName, { brtc, signgu });
            const cached = await hybridCache.get<unknown>(cacheKey);

            const response =
              cached ??
              (() => {
                const matches = findRegionMatches(brtc, signgu);
                const status = matches.length === 0 ? 'not_found' : matches.length === 1 ? 'resolved' : 'ambiguous';
                return {
                  status,
                  query: { brtc, signgu },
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

            // Use dataGoApiKey from environment variables
            if (serverConfig.dataGoApiKey) {
              paramsToSend.serviceKey = serverConfig.dataGoApiKey;
            }

            const endpoint = kind === 'rent' ? '/rsdtRcritNtcList' : '/ltRsdtRcritNtcList';
            const response =
              kind === 'rent'
                ? await hwspr02Service.getRentNotices<Record<string, unknown>>(paramsToSend)
                : await hwspr02Service.getSaleNotices<Record<string, unknown>>(paramsToSend);

            const resultPayload = formatPublicHousingNoticesForAI(response, {
              kind,
              endpoint,
              pageNo,
              numOfRows,
              normalizedInputs,
              warnings: warnings.length > 0 ? warnings : undefined,
            });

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
