import { mapNoticeItems } from './field-mapper';

/**
 * 공공주택 공고 목록을 AI가 이해하기 쉬운 구조화된 형태로 변환
 */
export function formatPublicHousingNoticesForAI(
  response: {
    items: Record<string, unknown>[];
    meta: {
      fetchedAt: string;
      resultCode: string;
      resultMsg: string;
      totalCount: number;
    };
  },
  requestMeta: {
    kind: 'rent' | 'sale';
    endpoint: string;
    pageNo: number;
    numOfRows: number;
    normalizedInputs: Record<string, unknown>;
    warnings?: string[];
    includeFieldDescriptions?: boolean;
  }
) {
  const mappedItems = mapNoticeItems(response.items);
  const totalItems = mappedItems.length;
  const totalCount = response.meta.totalCount;

  // 요약 생성
  let summary = '';
  if (totalCount === 0) {
    summary = '검색 조건에 맞는 공고가 없습니다.';
  } else {
    const kindText = requestMeta.kind === 'rent' ? '임대' : '분양';
    const parts: string[] = [];
    parts.push(`${kindText} 공고`);
    parts.push(`총 ${totalCount}건`);

    if (requestMeta.pageNo > 1 || totalItems < totalCount) {
      parts.push(`(페이지 ${requestMeta.pageNo}, ${totalItems}건 조회됨)`);
    }

    summary = parts.join(' ');
  }

  // 상태 분석 (상태명 기준)
  const statusCounts: Record<string, number> = {};
  mappedItems.forEach((item) => {
    const status = String(item.statusName || '알수없음');
    statusCounts[status] = (statusCounts[status] || 0) + 1;
  });

  // Build hints object conditionally
  const hints: Record<string, unknown> = {
    statusBreakdown: statusCounts,
  };

  // Only include fieldDescriptions if explicitly requested
  if (requestMeta.includeFieldDescriptions === true) {
    hints.fieldDescriptions = {
      noticeId: '공고 고유 ID',
      noticeName: '공고 제목',
      statusName: '공고 상태 (예: 일반공고, 정정공고)',
      supplyInstitutionName: '공급하는 기관명',
      housingTypeName: '주택 유형 (예: 국민임대, 행복주택)',
      supplyTypeName: '공급 유형',
      housingSupplyCount: '공급 호수 (전세임대용)',
      recruitmentNoticeDate: '모집 공고일 (YYYYMMDD)',
      winnerAnnouncementDate: '당첨자 발표일 (YYYYMMDD)',
      recruitmentStartDate: '모집 시작일 (YYYYMMDD)',
      recruitmentEndDate: '모집 종료일 (YYYYMMDD)',
      inquiryContact: '문의 전화번호',
      noticeUrl: '공고 상세 페이지 URL',
      myHomePortalPcUrl: '마이홈포털 PC URL',
      myHomePortalMobileUrl: '마이홈포털 모바일 URL',
      complexName: '단지명/건물명',
      metropolitanCityName: '광역시도명',
      districtName: '시군구명',
      fullAddress: '전체 주소',
      roadNameAddress: '도로명 주소',
      legalDongName: '법정동명',
      pnu: '토지 고유번호 (PNU)',
      houseSerialNumber: '주택 일련번호',
      heatingMethodName: '난방 방식',
      totalHouseholdCount: '총 세대수',
      totalSupplyCount: '공급 호수',
      minimumRentalDeposit: '최소 임대보증금 (원, 임대만 해당)',
      minimumDownPayment: '최소 계약금 (원)',
      minimumIntermediatePayment: '최소 중도금 (원)',
      minimumRemainingPayment: '최소 잔금 (원)',
      minimumMonthlyRent: '최소 월임대료 (원, 임대만 해당)',
    };
  }

  return {
    summary,
    status: response.meta.resultCode === '00' ? 'success' : 'partial',
    meta: {
      fetchedAt: response.meta.fetchedAt,
      kind: requestMeta.kind,
      endpoint: requestMeta.endpoint,
      resultCode: response.meta.resultCode,
      resultMsg: response.meta.resultMsg,
      pagination: {
        currentPage: requestMeta.pageNo,
        itemsPerPage: requestMeta.numOfRows,
        currentPageItems: totalItems,
        totalItems: totalCount,
        hasMorePages: requestMeta.pageNo * requestMeta.numOfRows < totalCount,
      },
      filters: requestMeta.normalizedInputs,
      warnings: requestMeta.warnings || [],
    },
    data: {
      notices: mappedItems,
    },
    hints,
  };
}
