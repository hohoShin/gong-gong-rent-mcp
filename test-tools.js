#!/usr/bin/env node

/**
 * MCP Tool 파라미터 테스트 스크립트
 *
 * 사용법:
 *   node test-tools.js
 *
 * 전제조건:
 *   - MCP 서버가 http://localhost:3002 에서 실행 중이어야 합니다
 *   - pnpm --filter @hohoshin/gong-gong-rent-mcp dev 로 서버를 먼저 시작하세요
 */

const BASE_URL = 'http://localhost:3004';

/**
 * JSON-RPC 2.0 요청을 보냅니다
 */
async function mcpRequest(method, params = {}) {
  const response = await fetch(`${BASE_URL}/api/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method,
      params,
    }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }

  return response.json();
}

/**
 * Tool을 호출합니다
 */
async function callTool(name, args) {
  return mcpRequest('tools/call', { name, arguments: args });
}

/**
 * 테스트 케이스를 실행합니다
 */
async function runTest(testName, testFn) {
  console.log(`\n📋 테스트: ${testName}`);
  console.log('─'.repeat(80));

  try {
    const startTime = Date.now();
    const result = await testFn();
    const duration = Date.now() - startTime;

    console.log('✅ 성공');
    console.log(`⏱️  소요 시간: ${duration}ms`);
    console.log('\n응답:');
    console.log(JSON.stringify(result, null, 2));

    return { success: true, testName, duration };
  } catch (error) {
    console.log('❌ 실패');
    console.error('오류:', error.message);
    if (error.cause) {
      console.error('원인:', error.cause);
    }

    return { success: false, testName, error: error.message };
  }
}

/**
 * 메인 테스트 실행
 */
async function main() {
  console.log('🧪 MCP Tool 파라미터 테스트 시작');
  console.log('═'.repeat(80));

  const results = [];

  // ========================================
  // 1. resolve_region 테스트
  // ========================================

  results.push(await runTest(
    'resolve_region - 서울 (완전 일치)',
    () => callTool('resolve_region', { brtc: '서울' })
  ));

  results.push(await runTest(
    'resolve_region - 서울특별시 (전체 이름)',
    () => callTool('resolve_region', { brtc: '서울특별시' })
  ));

  results.push(await runTest(
    'resolve_region - 11 (코드)',
    () => callTool('resolve_region', { brtc: '11' })
  ));

  results.push(await runTest(
    'resolve_region - 서울 + 강남구',
    () => callTool('resolve_region', { brtc: '서울', signgu: '강남구' })
  ));

  results.push(await runTest(
    'resolve_region - 부산 + 해운대',
    () => callTool('resolve_region', { brtc: '부산', signgu: '해운대' })
  ));

  results.push(await runTest(
    'resolve_region - 존재하지 않는 지역',
    () => callTool('resolve_region', { brtc: '존재하지않는도시' })
  ));

  results.push(await runTest(
    'resolve_region - brtc 누락 (에러 예상)',
    () => callTool('resolve_region', {})
  ));

  // ========================================
  // 2. list_codes 테스트
  // ========================================

  results.push(await runTest(
    'list_codes - 전체 (all)',
    () => callTool('list_codes', { codeType: 'all' })
  ));

  results.push(await runTest(
    'list_codes - 광역시도 (brtc)',
    () => callTool('list_codes', { codeType: 'brtc' })
  ));

  results.push(await runTest(
    'list_codes - 지역 (regions)',
    () => callTool('list_codes', { codeType: 'regions' })
  ));

  results.push(await runTest(
    'list_codes - 주택유형 (houseTy)',
    () => callTool('list_codes', { codeType: 'houseTy' })
  ));

  results.push(await runTest(
    'list_codes - 공급유형 (suplyTy)',
    () => callTool('list_codes', { codeType: 'suplyTy' })
  ));

  results.push(await runTest(
    'list_codes - 전세형 모집 여부 (lfstsTyAt)',
    () => callTool('list_codes', { codeType: 'lfstsTyAt' })
  ));

  results.push(await runTest(
    'list_codes - 월임대료 (bassMtRntchrgSe)',
    () => callTool('list_codes', { codeType: 'bassMtRntchrgSe' })
  ));

  results.push(await runTest(
    'list_codes - 검색 (서울)',
    () => callTool('list_codes', { codeType: 'regions', search: '서울' })
  ));

  results.push(await runTest(
    'list_codes - 검색 (강남)',
    () => callTool('list_codes', { codeType: 'regions', search: '강남' })
  ));

  results.push(await runTest(
    'list_codes - 잘못된 codeType (에러 예상)',
    () => callTool('list_codes', { codeType: 'invalid_type' })
  ));

  results.push(await runTest(
    'list_codes - 파라미터 없음 (기본값 all)',
    () => callTool('list_codes', {})
  ));

  // ========================================
  // 3. list_public_housing_notices 테스트
  // ========================================

  results.push(await runTest(
    'list_public_housing_notices - 임대 (기본)',
    () => callTool('list_public_housing_notices', {
      kind: 'rent',
      pageNo: 1,
      numOfRows: 3
    })
  ));

  results.push(await runTest(
    'list_public_housing_notices - 분양 (기본)',
    () => callTool('list_public_housing_notices', {
      kind: 'sale',
      pageNo: 1,
      numOfRows: 3
    })
  ));

  results.push(await runTest(
    'list_public_housing_notices - 서울 임대',
    () => callTool('list_public_housing_notices', {
      kind: 'rent',
      brtc: '서울',
      pageNo: 1,
      numOfRows: 3
    })
  ));

  results.push(await runTest(
    'list_public_housing_notices - 서울 강남구 임대',
    () => callTool('list_public_housing_notices', {
      kind: 'rent',
      brtc: '서울',
      signgu: '강남구',
      pageNo: 1,
      numOfRows: 3
    })
  ));

  results.push(await runTest(
    'list_public_housing_notices - 주택유형 필터 (아파트)',
    () => callTool('list_public_housing_notices', {
      kind: 'rent',
      houseTy: '01',
      pageNo: 1,
      numOfRows: 3
    })
  ));

  results.push(await runTest(
    'list_public_housing_notices - 전세형 모집 (Y)',
    () => callTool('list_public_housing_notices', {
      kind: 'rent',
      lfstsTyAt: 'Y',
      pageNo: 1,
      numOfRows: 3
    })
  ));

  results.push(await runTest(
    'list_public_housing_notices - 필드 설명 포함',
    () => callTool('list_public_housing_notices', {
      kind: 'rent',
      pageNo: 1,
      numOfRows: 3,
      include_field_descriptions: true
    })
  ));

  results.push(await runTest(
    'list_public_housing_notices - 분양에 임대 전용 필드 (경고 예상)',
    () => callTool('list_public_housing_notices', {
      kind: 'sale',
      lfstsTyAt: 'Y',
      bassMtRntchrgSe: '01',
      pageNo: 1,
      numOfRows: 3
    })
  ));

  results.push(await runTest(
    'list_public_housing_notices - kind 누락 (에러 예상)',
    () => callTool('list_public_housing_notices', {
      pageNo: 1,
      numOfRows: 3
    })
  ));

  results.push(await runTest(
    'list_public_housing_notices - 잘못된 kind (에러 예상)',
    () => callTool('list_public_housing_notices', {
      kind: 'invalid',
      pageNo: 1,
      numOfRows: 3
    })
  ));

  // ========================================
  // 테스트 결과 요약
  // ========================================

  console.log('\n\n');
  console.log('═'.repeat(80));
  console.log('📊 테스트 결과 요약');
  console.log('═'.repeat(80));

  const successCount = results.filter(r => r.success).length;
  const failCount = results.filter(r => !r.success).length;
  const totalCount = results.length;

  console.log(`\n총 테스트: ${totalCount}개`);
  console.log(`✅ 성공: ${successCount}개`);
  console.log(`❌ 실패: ${failCount}개`);
  console.log(`📈 성공률: ${((successCount / totalCount) * 100).toFixed(1)}%`);

  if (failCount > 0) {
    console.log('\n실패한 테스트:');
    results
      .filter(r => !r.success)
      .forEach(r => {
        console.log(`  ❌ ${r.testName}`);
        console.log(`     ${r.error}`);
      });
  }

  console.log('\n');

  // 에러가 있으면 종료 코드 1 반환
  process.exit(failCount > 0 ? 1 : 0);
}

// 실행
main().catch(error => {
  console.error('치명적 오류:', error);
  process.exit(1);
});
