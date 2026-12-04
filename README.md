# 업체 품목 마진율 계산기

공급사별 입고단가와 마진율, 출고단가 및 부가세를 계산하는 업무용 가격표

## 사용

배포된 앱은 계정에 변경 사항을 자동 저장합니다. 라이트·블랙 테마, CSV 저장, 인쇄·PDF, JSON 백업을 지원합니다.

소스만 내려받아 실행하려면 Python에서 `python -m http.server 8000 --directory dist`를 실행합니다. 이 방식에서는 창에서 입력한 장부를 그 브라우저에 저장합니다.

## 엑셀에서 가져오기

Python에 `openpyxl`을 설치한 뒤 `python scripts/import.py margin 원본.xlsx 장부.local.json`을 실행합니다. 세금계산서 엑셀의 기준월은 `--period YYYY-MM`으로 바꿀 수 있습니다. 앱에서 **불러오기**를 눌러 생성한 JSON을 선택합니다.

통합 문서나 실제 거래처 데이터 없이 앱 소스만 제공합니다. 실제로 사용하는 장부는 로그인한 배포 사이트에서 열 수 있습니다.

## 배포

Cloudflare Worker와 D1 `DB` 바인딩을 사용합니다. Sites의 비공개 액세스로 운영하며, 외부에 배포하기 전 장부를 보호하는 액세스 정책을 설정해야 합니다.

Sites 프로젝트 ID와 D1 바인딩을 `.openai/hosting.json`에 설정하고 `node worker/build.mjs .build`로 빌드합니다. `drizzle/0000_workspace.sql`은 새 D1 데이터베이스에 장부 저장소를 만듭니다.
