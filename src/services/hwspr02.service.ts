type Hwspr02ApiHeader = {
  resultCode?: string;
  resultMsg?: string;
};

type Hwspr02ApiBody<T> = {
  items?: {
    item?: T | T[] | null;
  } | null;
  item?: T | T[] | null;
  totalCount?: number | string;
};

type Hwspr02ApiEnvelope<T> = {
  header?: Hwspr02ApiHeader;
  body?: Hwspr02ApiBody<T>;
  response?: {
    header?: Hwspr02ApiHeader;
    body?: Hwspr02ApiBody<T>;
  };
};

export type Hwspr02Meta = {
  fetchedAt: string;
  resultCode: string;
  resultMsg: string;
  totalCount: number;
};

export type Hwspr02Result<T> = {
  items: T[];
  meta: Hwspr02Meta;
};

export class Hwspr02Service {
  private readonly baseUrl = 'https://apis.data.go.kr/1613000/HWSPR02';

  async getRentNotices<T>(params: Record<string, string | number | boolean | undefined>): Promise<Hwspr02Result<T>> {
    return this.request<T>('/rsdtRcritNtcList', params);
  }

  async getSaleNotices<T>(params: Record<string, string | number | boolean | undefined>): Promise<Hwspr02Result<T>> {
    return this.request<T>('/ltRsdtRcritNtcList', params);
  }

  private async request<T>(path: string, params: Record<string, string | number | boolean | undefined>): Promise<Hwspr02Result<T>> {
    const url = new URL(`${this.baseUrl}${path}`);
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    });

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`HWSPR02 API request failed: ${response.status} ${response.statusText}`);
    }

    const envelope = (await response.json()) as Hwspr02ApiEnvelope<T>;
    const header = envelope.response?.header ?? envelope.header ?? {};
    const body = envelope.response?.body ?? envelope.body ?? {};

    const resultCode = header.resultCode ?? '';
    const resultMsg = header.resultMsg ?? '';
    const totalCount = Number(body.totalCount ?? 0);

    let items: T[] = [];

    if (resultCode === '00') {
      const rawItems = body.item ?? body.items?.item ?? [];
      items = this.normalizeItems(rawItems);
    } else if (resultCode === '03') {
      items = [];
    } else {
      throw new Error(`HWSPR02 API error: ${resultCode} ${resultMsg}`);
    }

    return {
      items,
      meta: {
        fetchedAt: new Date().toISOString(),
        resultCode,
        resultMsg,
        totalCount,
      },
    };
  }

  private normalizeItems<T>(items: T | T[] | null | undefined): T[] {
    if (!items) {
      return [];
    }

    return Array.isArray(items) ? items : [items];
  }
}

export const hwspr02Service = new Hwspr02Service();
