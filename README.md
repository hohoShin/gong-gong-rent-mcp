# Gong Gong Rent MCP 서버

공공임대 주택 관련 데이터에 접근하기 위한 MCP 서버입니다.

## 🚀 주요 기능

- **MCP 프로토콜**: JSON-RPC 2.0 기반 MCP 프로토콜 지원
- **공공주택 모집공고 조회**: 임대/분양 공고 조회 및 필터 지원
- **코드/지역 조회**: 코드 테이블 및 지역 매핑 조회 지원
- **헬스체크**: 서버 상태 모니터링

## 📦 설치

```bash
# 의존성 설치 (모노레포 루트에서)
pnpm install

# 또는 이 앱만 설치
pnpm --filter @hohoshin/gong-gong-rent-mcp install
```

## 🏃 서버 실행

### 개발 모드

```bash
# 모노레포 루트에서
pnpm --filter @hohoshin/gong-gong-rent-mcp dev

# 또는 이 디렉토리에서
pnpm dev
```

### 프로덕션 모드

```bash
# 빌드
pnpm build

# 실행
pnpm start
```

### Docker

```bash
# 이미지 빌드
docker build -t gong-gong-rent-mcp .

# 컨테이너 실행
docker run -p 3004:3004 --env-file .env gong-gong-rent-mcp
```

## 🌐 API 엔드포인트

### Base URL
- 개발: `http://localhost:3004`

### 엔드포인트

#### 루트
- `GET /` - 서버 정보

#### 헬스체크
- `GET /health` - 헬스체크 엔드포인트

#### MCP 프로토콜 (JSON-RPC 2.0)
- `POST /api/mcp` - MCP 프로토콜 엔드포인트
  - 메서드:
    - `initialize` - MCP 세션 초기화
    - `tools/list` - 사용 가능한 도구 목록 조회
    - `tools/call` - 도구 실행
  - 사용 가능한 도구:
    - `list_public_housing_notices` - 공공주택 모집공고 조회 (임대/분양)
    - `resolve_region` - 지역명/코드 매핑 조회
    - `list_codes` - 파라미터 코드 테이블 조회/검색

## 📊 사용 예제

### MCP 도구 목록 조회

```bash
curl -X POST http://localhost:3004/api/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/list"
  }'
```

### MCP 도구 호출 (공공주택 모집공고 조회)

```bash
curl -X POST http://localhost:3004/api/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
      "name": "list_public_housing_notices",
      "arguments": {
        "kind": "rent",
        "pageNo": 1,
        "numOfRows": 10
      }
    }
  }'
```

## 🔧 환경 설정

`.env.example` 파일을 복사하여 `.env` 파일을 생성하고 필요한 값을 설정합니다.

```bash
cp .env.example .env
```

```env
# 서버 설정
NODE_ENV=development
PORT=3004

# CORS 설정
CORS_ORIGIN=http://localhost:3000,https://blog.hohoshin.dev,https://hohoshin.dev

# HWSPR02 API 설정
# 서비스 키는 https://www.data.go.kr/ 에서 발급받을 수 있습니다
DATA_GO_API_KEY=your-service-key-here
```

**중요**: `DATA_GO_API_KEY`는 환경 변수로 관리되며, MCP tool의 파라미터로 노출되지 않습니다.

## 🧪 테스트

```bash
# 린터 실행
pnpm lint

# 헬스체크 테스트
curl http://localhost:3004/health

# MCP 프로토콜 테스트
curl -X POST http://localhost:3004/api/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## 📄 라이선스

Private
