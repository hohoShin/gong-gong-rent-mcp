/**
 * Maps API response fields to more readable and intuitive names
 */

export interface PublicHousingNoticeItem {
  // Basic Information
  noticeId: string;                    // 공고ID (pblancId)
  noticeName: string;                  // 공고명 (pblancNm)
  previousNoticeId?: string;           // 이전공고ID (beforePblancId)
  statusName: string;                  // 상태명 (sttusNm)

  // Supply Information
  supplyInstitutionName: string;       // 공급기관명 (suplyInsttNm)
  housingTypeName: string;             // 주택유형명 (houseTyNm)
  supplyTypeName: string;              // 공급유형명 (suplyTyNm)
  housingSupplyCount?: string;         // 공급호수 - 전세임대용 (suplyHoCo)

  // Dates
  recruitmentNoticeDate: string;       // 모집공고일자 (rcritPblancDe)
  winnerAnnouncementDate: string;      // 당첨자발표일자 (przwnerPresnatnDe)
  recruitmentStartDate: string;        // 모집 시작 일자 (beginDe)
  recruitmentEndDate: string;          // 모집 종료 일자 (endDe)

  // Contact & URLs
  inquiryContact: string;              // 문의처 (refrnc)
  noticeUrl: string;                   // 모집공고 URL (url)
  myHomePortalPcUrl: string;           // 마이홈포털 PC URL (pcUrl)
  myHomePortalMobileUrl: string;       // 마이홈포털 Mobile URL (mobileUrl)

  // Location Information
  complexName: string;                 // 단지명 (hsmpNm)
  metropolitanCityName: string;        // 광역시도명 (brtcNm)
  districtName: string;                // 시군구명 (signguNm)
  fullAddress: string;                 // 전체주소 (fullAdres)
  roadNameAddress?: string;            // 도로명 (rnCodeNm)
  legalDongName?: string;              // 참조 법정동명 (refrnLegaldongNm)
  pnu: string;                         // PNU

  // Housing Details
  houseSerialNumber: number;           // 주택 일련번호 (houseSn)
  heatingMethodName: string;           // 난방방식명 (heatMthdNm)
  totalHouseholdCount: string;         // 총세대수 (totHshldCo)
  totalSupplyCount: number;            // 공급호수 (sumSuplyCo)

  // Financial Information (for rent)
  minimumRentalDeposit?: number;       // 최소임대보증금 (rentGtn)
  minimumDownPayment?: number;         // 최소계약금 (enty)
  minimumIntermediatePayment?: number; // 최소중도금 (prtpay)
  minimumRemainingPayment?: number;    // 최소잔금 (surlus)
  minimumMonthlyRent?: number;         // 최소월임대료 (mtRntchrg)
}

/**
 * Field mapping configuration from API response to readable names
 */
const FIELD_MAPPING: Record<string, keyof PublicHousingNoticeItem> = {
  pblancId: 'noticeId',
  pblancNm: 'noticeName',
  beforePblancId: 'previousNoticeId',
  sttusNm: 'statusName',
  suplyInsttNm: 'supplyInstitutionName',
  houseTyNm: 'housingTypeName',
  suplyTyNm: 'supplyTypeName',
  suplyHoCo: 'housingSupplyCount',
  rcritPblancDe: 'recruitmentNoticeDate',
  przwnerPresnatnDe: 'winnerAnnouncementDate',
  beginDe: 'recruitmentStartDate',
  endDe: 'recruitmentEndDate',
  refrnc: 'inquiryContact',
  url: 'noticeUrl',
  pcUrl: 'myHomePortalPcUrl',
  mobileUrl: 'myHomePortalMobileUrl',
  hsmpNm: 'complexName',
  brtcNm: 'metropolitanCityName',
  signguNm: 'districtName',
  fullAdres: 'fullAddress',
  rnCodeNm: 'roadNameAddress',
  refrnLegaldongNm: 'legalDongName',
  pnu: 'pnu',
  houseSn: 'houseSerialNumber',
  heatMthdNm: 'heatingMethodName',
  totHshldCo: 'totalHouseholdCount',
  sumSuplyCo: 'totalSupplyCount',
  rentGtn: 'minimumRentalDeposit',
  enty: 'minimumDownPayment',
  prtpay: 'minimumIntermediatePayment',
  surlus: 'minimumRemainingPayment',
  mtRntchrg: 'minimumMonthlyRent',
};

/**
 * Maps a single API response item to a readable format
 */
export function mapNoticeFields(apiItem: Record<string, unknown>): Partial<PublicHousingNoticeItem> & Record<string, unknown> {
  const mapped: Record<string, unknown> = {};

  for (const [apiKey, value] of Object.entries(apiItem)) {
    const mappedKey = FIELD_MAPPING[apiKey];
    if (mappedKey) {
      mapped[mappedKey] = value;
    } else {
      // Keep unmapped fields as-is for debugging
      mapped[apiKey] = value;
    }
  }

  return mapped;
}

/**
 * Maps an array of API response items to readable format
 */
export function mapNoticeItems(apiItems: Record<string, unknown>[]): Array<Partial<PublicHousingNoticeItem> & Record<string, unknown>> {
  return apiItems.map(mapNoticeFields);
}
