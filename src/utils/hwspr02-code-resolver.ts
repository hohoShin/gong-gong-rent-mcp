import { HWSPR02_CODES } from './hwspr02-parameter-codes';

type CodeEntry = {
  code: string;
  name: string;
};

type BrtcResolution = {
  code: string;
  name: string;
};

type RegionResolution = {
  brtcCode: string;
  brtcName: string;
  signguCode: string;
  signguName: string;
};

export type RegionCandidate = RegionResolution & {
  matchType: 'exact' | 'partial';
};

export type Hwspr02ResolveInput = {
  brtc?: string;
  signgu?: string;
  houseTy?: string;
  suplyTy?: string;
  lfstsTyAt?: string;
  bassMtRntchrgSe?: string;
};

export type Hwspr02ResolveResult = {
  resolved: {
    brtc?: BrtcResolution;
    region?: RegionResolution;
    houseTy?: CodeEntry;
    suplyTy?: CodeEntry;
    lfstsTyAt?: CodeEntry;
    bassMtRntchrgSe?: CodeEntry;
  };
  meta: {
    originalSuplyTy?: string;
    normalizedSuplyTy?: string;
  };
};

const normalizeInput = (value: string): string => value.trim();

const normalizeForSearch = (value: string): string => value.trim().toLowerCase();

const includesNormalized = (source: string, target: string): boolean => {
  return normalizeForSearch(source).includes(normalizeForSearch(target));
};

export const findRegionMatches = (brtcValue: string, signguValue?: string): RegionCandidate[] => {
  const normalizedBrtc = normalizeInput(brtcValue);
  const normalizedSigngu = signguValue ? normalizeInput(signguValue) : undefined;

  // Find matching brtc (metropolitan city/province)
  const brtcMatches = HWSPR02_CODES.brtc.filter((brtc) => {
    const exactMatch = brtc['광역시도코드'] === normalizedBrtc || brtc['광역시도'] === normalizedBrtc;
    const partialMatch =
      !exactMatch &&
      (brtc['광역시도코드'].includes(normalizedBrtc) || includesNormalized(brtc['광역시도'], normalizedBrtc));
    return exactMatch || partialMatch;
  });

  if (brtcMatches.length === 0) {
    return [];
  }

  // Get all regions from matching brtc
  const results: RegionCandidate[] = [];
  for (const brtcMatch of brtcMatches) {
    const regions = HWSPR02_CODES.regions.filter((entry) => {
      // Must match the brtc
      const brtcMatchesRegion =
        entry.brtcCode === brtcMatch['광역시도코드'] || entry.brtcName === brtcMatch['광역시도'];

      if (!brtcMatchesRegion) {
        return false;
      }

      // If signgu filter is provided, apply it
      if (normalizedSigngu) {
        const signguExact = entry.signguCode === normalizedSigngu || entry.signguName === normalizedSigngu;
        const signguPartial =
          !signguExact &&
          (entry.signguCode.includes(normalizedSigngu) || includesNormalized(entry.signguName, normalizedSigngu));
        return signguExact || signguPartial;
      }

      return true;
    });

    results.push(
      ...regions.map((entry) => {
        // Determine match type based on signgu if provided, otherwise 'partial'
        const matchType: RegionCandidate['matchType'] = normalizedSigngu
          ? entry.signguCode === normalizedSigngu || entry.signguName === normalizedSigngu
            ? 'exact'
            : 'partial'
          : 'partial';

        return {
          brtcCode: entry.brtcCode,
          brtcName: entry.brtcName,
          signguCode: entry.signguCode,
          signguName: entry.signguName,
          matchType,
        };
      })
    );
  }

  // Sort: exact matches first
  return results.sort((a, b) => (a.matchType === b.matchType ? 0 : a.matchType === 'exact' ? -1 : 1));
};

const resolveCodeEntry = (
  entries: readonly CodeEntry[],
  value: string,
  label: string,
  preferCode?: string,
): CodeEntry => {
  const normalizedValue = normalizeInput(value);

  // Try exact match by code
  const byCode = entries.find((entry) => entry.code === normalizedValue);
  if (byCode) {
    return byCode;
  }

  // Try exact match by name
  const byNameExact = entries.filter((entry) => entry.name === normalizedValue);
  if (byNameExact.length === 1) {
    return byNameExact[0];
  }

  if (byNameExact.length > 1) {
    if (preferCode) {
      const preferred = byNameExact.find((entry) => entry.code === preferCode);
      if (preferred) {
        return preferred;
      }
    }
    throw new Error(`Ambiguous ${label} name: ${value}`);
  }

  // Try partial match by name
  const byNamePartial = entries.filter((entry) => includesNormalized(entry.name, normalizedValue));
  if (byNamePartial.length === 1) {
    return byNamePartial[0];
  }

  if (byNamePartial.length > 1) {
    if (preferCode) {
      const preferred = byNamePartial.find((entry) => entry.code === preferCode);
      if (preferred) {
        return preferred;
      }
    }
    throw new Error(`Ambiguous ${label} name (partial match): ${value}`);
  }

  // Provide helpful suggestions based on the parameter type
  const suggestions: Record<string, string> = {
    suplyTy: `Invalid ${label}: ${value}. 유효값 예: '행복주택', '국민임대', '영구임대', '장기전세'. list_codes(codeType='suplyTy')로 전체 확인.`,
    houseTy: `Invalid ${label}: ${value}. 유효값 예: '아파트', '연립', '다세대', '오피스텔'. list_codes(codeType='houseTy')로 전체 확인.`,
    lfstsTyAt: `Invalid ${label}: ${value}. 유효값: 'Y' 또는 'N'만 가능.`,
    bassMtRntchrgSe: `Invalid ${label}: ${value}. 유효값 예: '01', '02', '03', '04', '05'. list_codes(codeType='bassMtRntchrgSe')로 전체 확인.`,
  };

  throw new Error(suggestions[label] || `Invalid ${label}: ${value}. list_codes(codeType='${label}')로 유효한 값 확인.`);
};

const resolveBrtc = (value: string): BrtcResolution => {
  const normalizedValue = normalizeInput(value);

  // Try exact match first (code or name)
  let match =
    HWSPR02_CODES.brtc.find((entry) => entry['광역시도코드'] === normalizedValue) ??
    HWSPR02_CODES.brtc.find((entry) => entry['광역시도'] === normalizedValue);

  // If no exact match, try partial match
  if (!match) {
    match = HWSPR02_CODES.brtc.find((entry) => includesNormalized(entry['광역시도'], normalizedValue));
  }

  if (!match) {
    throw new Error(`Invalid brtc: ${value}`);
  }

  return {
    code: match['광역시도코드'],
    name: match['광역시도'],
  };
};

const resolveRegion = (signguValue: string, brtcValue?: string): RegionResolution => {
  const normalizedSigngu = normalizeInput(signguValue);
  const resolvedBrtc = brtcValue ? resolveBrtc(brtcValue) : undefined;

  const matches = HWSPR02_CODES.regions.filter((entry) => {
    const signguMatch = entry.signguCode === normalizedSigngu || entry.signguName === normalizedSigngu;
    const brtcMatch = resolvedBrtc
      ? entry.brtcCode === resolvedBrtc.code || entry.brtcName === resolvedBrtc.name
      : true;
    return signguMatch && brtcMatch;
  });

  if (matches.length === 1) {
    const entry = matches[0];
    return {
      brtcCode: entry.brtcCode,
      brtcName: entry.brtcName,
      signguCode: entry.signguCode,
      signguName: entry.signguName,
    };
  }

  if (matches.length === 0) {
    throw new Error(`Invalid region: ${signguValue}`);
  }

  throw new Error(`Ambiguous region: ${signguValue}`);
};

const resolveSuplyTy = (value: string): { entry: CodeEntry; meta: { originalSuplyTy?: string; normalizedSuplyTy?: string } } => {
  const normalizedValue = normalizeInput(value);
  const meta: { originalSuplyTy?: string; normalizedSuplyTy?: string } = {};

  let resolvedValue = normalizedValue;
  if (normalizedValue === '09') {
    resolvedValue = '04';
    meta.originalSuplyTy = normalizedValue;
    meta.normalizedSuplyTy = resolvedValue;
  }

  const entry = resolveCodeEntry(HWSPR02_CODES.codes.suplyTy, resolvedValue, 'suplyTy', '04');
  return { entry, meta };
};

export const resolveHwspr02Codes = (input: Hwspr02ResolveInput): Hwspr02ResolveResult => {
  const resolved: Hwspr02ResolveResult['resolved'] = {};
  const meta: Hwspr02ResolveResult['meta'] = {};

  if (input.brtc) {
    resolved.brtc = resolveBrtc(input.brtc);
  }

  if (input.signgu) {
    resolved.region = resolveRegion(input.signgu, input.brtc);
  }

  if (input.houseTy) {
    resolved.houseTy = resolveCodeEntry(HWSPR02_CODES.codes.houseTy, input.houseTy, 'houseTy');
  }

  if (input.suplyTy) {
    const suplyTyResolution = resolveSuplyTy(input.suplyTy);
    resolved.suplyTy = suplyTyResolution.entry;
    if (suplyTyResolution.meta.originalSuplyTy) {
      meta.originalSuplyTy = suplyTyResolution.meta.originalSuplyTy;
      meta.normalizedSuplyTy = suplyTyResolution.meta.normalizedSuplyTy;
    }
  }

  if (input.lfstsTyAt) {
    resolved.lfstsTyAt = resolveCodeEntry(HWSPR02_CODES.codes.lfstsTyAt, input.lfstsTyAt, 'lfstsTyAt');
  }

  if (input.bassMtRntchrgSe) {
    resolved.bassMtRntchrgSe = resolveCodeEntry(
      HWSPR02_CODES.codes.bassMtRntchrgSe,
      input.bassMtRntchrgSe,
      'bassMtRntchrgSe',
    );
  }

  return { resolved, meta };
};
