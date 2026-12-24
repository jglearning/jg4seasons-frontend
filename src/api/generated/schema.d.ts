// 생성 파일 — 직접 고치지 않는다. npm run api:sync

export interface paths {
    "/api/v1/admin/classes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 반 목록
         * @description 관리자가 정한 순서(순서 변경으로 저장한 순서, 새 반은 맨 뒤), 가입 코드 포함. status를 빼면 전부. 교사는 담당 반만(반 상태 무관)
         */
        get: operations["listClasses"];
        put?: never;
        /**
         * 반 생성
         * @description 진도표(시작 회차부터 권의 끝 회차까지 — 시작 회차 1이면 블랙 28, 그 밖 24회. 개강일 포함, 수업 요일마다, 공휴일 미반영)와 가입 코드를 함께 만든다. 없는 권·잘못된 요일·이름·시작 회차는 400(errors[].field), 다른 학원·비활성 교사는 404. 교사가 만들면 담당 교사에 자기가 들어간다(teacherIds에 없어도). X-CSRF 필요
         */
        post: operations["createClass"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/classes/options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 반 고르기
         * @description 학원의 진행 중 반 전부(관리자가 정한 순서). 교사에게도 담당과 무관하게 학원 전체 — 학생 이동 대상 고르기용. 학생·가입 코드 칸 없음
         */
        get: operations["classOptions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/classes/order": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * 반 순서 변경
         * @description 학원 반 목록의 순서를 저장한다. classIds 순서대로 1번부터 매기고, classIds에 없는 반(끝난 반·보관 반 포함)은 그 뒤에 지금 순서대로 이어진다. 관리자 반 목록·반 고르기·교사 반 목록·교사 계정의 classIds·현황이 이 순서로 나온다. 새로 만든 반은 맨 뒤. 204, 본문 없음. 400 VALIDATION(classIds가 없거나 비었거나 1000개 초과, 같은 id 두 번, 항목이 null이거나 숫자가 아님), 그 학원 반이 아닌 id가 하나라도 있으면 404 — 모두 아무것도 바꾸지 않음. 관리자만(교사 403). X-CSRF 필요
         */
        put: operations["reorderClasses"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/classes/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 반 상세
         * @description 다른 학원 반은 404. 교사는 담당 아닌 반도 404
         */
        get: operations["find"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * 반 변경
         * @description 빠진 칸은 그대로. 권·개강일·시작 회차는 바꿀 수 없음(새 반으로), 요일은 수업 요일 변경으로. active가 아니면 그 반 가입 코드로 입장할 수 없음. teacherIds는 전체 교체. 다른 학원 반·교사는 404, 교사는 담당 아닌 반도 404. 교사가 자기를 빼면 그 뒤 그 반은 404. X-CSRF 필요
         */
        patch: operations["updateClass"];
        trace?: never;
    };
    "/api/v1/admin/classes/{id}/access-code/regenerate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 가입 코드 재발급
         * @description 옛 코드로는 새로 입장할 수 없고, 이미 로그인한 학생은 그대로. 감사 로그에 남는다. 다른 학원 반은 404, 교사는 담당 아닌 반도 404. X-CSRF 필요
         */
        post: operations["regenerateAccessCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/classes/{id}/students": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 반 학생 목록
         * @description 현재 소속 학생(이름 순, 같으면 id 순). 개인 코드 평문 없음. 다른 학원 반은 404, 교사는 담당 아닌 반도 404(끝난 담당 반은 200)
         */
        get: operations["listClassStudents"];
        put?: never;
        /**
         * 학생 등록
         * @description 1~50명, 응답은 요청 순서. 학생마다 개인 코드(숫자 4자리, 학원 안 고유)를 발급해 평문을 준다(카드 인쇄용, 다시 보기는 카드 보기). 이름·학교·학년은 앞뒤 공백을 지운다(학교·학년이 비면 null), 같은 이름 허용. 다른 학원 반은 404, 진행 중(active)이 아닌 반은 409 CLASS_NOT_ACTIVE — 둘 다 아무도 만들지 않는다. 학생마다 personalCode를 지정할 수 있다(숫자 4자리, 없거나 빈 문자열이면 무작위): 같은 요청 안 중복은 400(errors[].field = students[i].personalCode), 학원에서 이미 쓰는 번호(퇴원생 포함)는 409 PERSONAL_CODE_TAKEN + 확장 필드 indexes(겹친 학생 항목 번호, 0부터) — 아무도 만들지 않는다. 오류 순서: 404 → 400 중복 → 409 PERSONAL_CODE_TAKEN → 반 상태·사용권 오류(번호를 고쳐 다시 보내면 반 상태 오류가 날 수 있음). 교사는 진행 중 담당 반이 아니면 404(404가 먼저라 담당 아닌 반에서는 번호가 쓰이는지 알 수 없음). X-CSRF 필요
         */
        post: operations["createClassStudents"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/classes/{id}/students/personal-codes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 반 개인 코드 카드 보기
         * @description 카드 다시 인쇄용. 그 반 지금 소속 학생(퇴원·이동한 학생 빠짐), 이름 순(같으면 id 순). 지금 개인 코드 평문을 다시 보여 준다 — 재발급하지 않으므로 로그인은 그대로. personalCode가 null이면 그 학생은 다시 볼 수 없다(카드에서 빼고 한 명 재발급). 다른 학원 반 404, 반 상태 무관(교사는 진행 중 담당 반만, 그 밖 404 — 교사 카드 경로와 같음). 조회마다 감사 로그(번호 없음). 응답은 캐시하지 않는다(Cache-Control no-store)
         */
        get: operations["listClassPersonalCodes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/classes/{id}/students/personal-codes/regenerate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 개인 코드 여러 명 재발급
         * @description 명단·카드가 새어 나갔을 때 반 단위로 옛 코드를 무효로 하는 용도(두고 온 카드 다시 인쇄는 카드 보기). 그 반 현재 소속 학생만 — 하나라도 아니면 404이고 아무도 바꾸지 않는다. 같은 id는 한 번(첫 순서), 응답은 요청 순서. 옛 코드는 바로 못 쓰고 그 학생들의 로그인 유지(refresh)가 모두 끊긴다. 학생마다 감사 로그. 교사는 진행 중 담당 반만(그 밖 404). X-CSRF 필요
         */
        post: operations["regeneratePersonalCodes"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/classes/{id}/weekdays": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * 수업 요일 변경
         * @description 요일을 바꾸고, 수업일이 fromDate 이후(그날 포함)인 수업 행을 진도표 순서대로 새 요일에 다시 놓는다(첫 행 = fromDate부터 가장 이른 새 요일). fromDate 전 행과 휴강 행은 그대로이고 휴강 날짜는 건너뜀, seq는 날짜 순으로 다시 매김. 같은 요일을 보내도 같은 규칙으로 다시 놓는다(행마다 옮긴 날짜는 요일대로 돌아감). 응답은 반 변경과 같은 모양. 400 VALIDATION(요일이 비었거나 1~7 밖·겹침, fromDate 없음·반 시작일 전), 403 LICENSE_INACTIVE(그 권 사용 기간 밖), 다른 학원 반은 404, 교사는 담당 아닌 반도 404 — 모두 아무것도 바꾸지 않음. 감사 로그에 남는다(바뀐 것이 없으면 남지 않음). X-CSRF 필요
         */
        put: operations["changeWeekdays"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/dashboard": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 학원 현황
         * @description 진행 중(active) 반 전부(관리자가 정한 순서)의 오늘 회차와 그 회차를 완료한 학생 비율(현재 소속 학생 중, 반올림 없음), 오늘 한 번이라도 들은 학생 수. 오늘 = 학원 타임존 날짜(자정 기준), 오늘 들은 학생은 반 소속과 무관하게 그 학원 학생 전부(퇴원 포함)에서 센다
         */
        get: operations["dashboard"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/licenses": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 교재 사용권 보기
         * @description 자기 학원의 권별 사용 기간·상태·남은 일수·학생 수(사용/한도). 사용권 줄이 있는 권만, 레벨·권 순. today·daysLeft는 학원 타임존 날짜 기준
         */
        get: operations["licenses"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/roster-imports": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 명단 가져오기
         * @description 반 항목 순서대로 새 반(진도표·가입 코드·담당 교사)을 만들거나 기존 반을 쓰고, 학생을 새로 만들어(이미 있는 학생을 찾아 옮기지 않음) 넣는다. 한 트랜잭션 — 검사 오류가 하나라도 있으면 첫 오류로 4xx(400 VALIDATION·404·409 CLASS_NOT_ACTIVE·403 LICENSE_INACTIVE·409 LICENSE_SEATS_FULL)이고 아무것도 만들지 않는다. 경고는 막지 않는다. 개인 코드 평문은 카드 인쇄용(다시 보기는 반 카드 보기). 감사 로그 한 줄. X-CSRF 필요
         */
        post: operations["createRosterImport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/roster-imports/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 명단 가져오기 검사
         * @description 아무것도 만들지 않는다. 형식(타입·길이·개수: 반 1~30, 반마다 학생 1~50)이 틀리면 400 VALIDATION, 형식이 맞으면 200과 데이터 문제 목록. errors가 비어야 만들기가 성공한다(그 사이 다른 관리자가 바꾸지 않았다면). warnings는 만들기를 막지 않는다. X-CSRF 필요
         */
        post: operations["checkRosterImport"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/students/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 학생 이름으로 찾기
         * @description 학원 전체(퇴원 포함), 이름 부분 일치(앞뒤 공백 무시, %·_는 글자 그대로), 이름 순, 최대 50명. class는 지금 반(여럿이면 id가 가장 작은 반), 없으면 null. 교사는 담당 반에 지금 소속된 학생만(퇴원생 없음, 담당 반이 없으면 빈 목록). 이름은 본문으로만. X-CSRF 필요
         */
        post: operations["search"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/students/withdrawn": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 퇴원생 목록
         * @description 그 학원 퇴원 학생(ADR 0057). 퇴원 최근 순, 같은 시각은 id 역순, 퇴원 시각을 모르는 학생(감사 기록 없던 옛 퇴원생)은 맨 뒤. withdrawnBy는 퇴원시킨 사람의 지금 이름, 모르면 null. 되살린 학생은 빠진다. 관리자만(교사 403). page 0~100000, size 1~100(기본 50), 밖이면 400 VALIDATION
         */
        get: operations["listWithdrawn"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/students/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * 학생 변경
         * @description 빠진 칸은 그대로, 이름은 앞뒤 공백을 지움, 학교·학년은 빈 문자열이면 지움. 바꿀 값이 없으면 400. status inactive = 퇴원: 로그인 불가·로그인 유지(refresh) 끊김·반 소속 모두 끝남(기록 보존, 코드는 그대로), 퇴원 시각(초 단위)과 퇴원시킨 사람 저장(퇴원생 목록에 표시), 감사 로그. 이미 퇴원이면 아무것도 바뀌거나 늘지 않음(처음 퇴원 시각·사람 유지). active = 되살리기: 상태와 퇴원 시각·퇴원시킨 사람 비움, 감사 로그(반은 이동으로). 이미 활성이면 아무것도 늘지 않음. 다른 학원 학생은 404. 교사는 지금 소속 반 중 담당 반이 있는 학생만(그 밖 404) — 퇴원생은 소속이 없어 교사가 되살릴 수 없다(관리자만). X-CSRF 필요
         */
        patch: operations["updateStudent"];
        trace?: never;
    };
    "/api/v1/admin/students/{id}/move": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 학생 반 이동
         * @description 지금 반(여럿이면 모두)에서 나가고 새 반 하나에 들어간다. 기록은 남는다. 감사 로그. 다른 학원 학생·반은 404. 퇴원생 409 STUDENT_INACTIVE, 진행 중이 아닌 반 409 CLASS_NOT_ACTIVE, 이미 그 반에만 있으면 409 ALREADY_IN_CLASS. 교사는 담당 반 학생만(그 밖 404, 409보다 먼저), 받는 반은 학원 안 아무 반(반 고르기 목록). X-CSRF 필요
         */
        post: operations["move"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/teachers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 교사·관리자 목록
         * @description id 순
         */
        get: operations["listTeachers"];
        put?: never;
        /**
         * 교사 생성
         * @description 아이디가 이미 있으면(전체 학원, 대소문자 무관) 409 LOGIN_ID_TAKEN, 다른 학원 반이 있으면 404. X-CSRF 필요
         */
        post: operations["createTeacher"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/teachers/options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 교사 고르기
         * @description 학원의 활성 교사·관리자(id 순) — 담당 교사 고르기용. 교사도 본다. 아이디·역할 칸 없음
         */
        get: operations["teacherOptions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/teachers/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * 교사 변경
         * @description 빠진 칸은 그대로. 자기 비활성화는 409 SELF_CHANGE_NOT_ALLOWED, 다른 학원 교사·반은 404. 비활성화·비밀번호 재설정이면 그 교사의 refresh를 모두 끊음. X-CSRF 필요
         */
        patch: operations["updateTeacher"];
        trace?: never;
    };
    "/api/v1/auth/code/verify": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 가입 코드로 반 확인(S-01 입력 중 표시용)
         * @description 반이 없거나 비활성이거나 학원이 정지면 404 INVALID_CODE. 없는 가입 코드는 IP당 1분에 10회까지(학생 로그인의 없는 가입 코드와 함께 셈)이고, 10회가 차면 그 IP는 창이 끝날 때까지 맞는 코드도 429 RATE_LIMITED(확장 필드 until = 풀리는 시각). 맞는 코드는 세지 않음. CSRF 검사 없음
         */
        post: operations["verify"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 로그아웃
         * @description refresh를 폐기하고 쿠키 3개(운영은 음원 쿠키 3개도)를 만료시킨다. 헤더 X-CSRF 필요
         */
        post: operations["logout"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 세션 갱신
         * @description 요청 바디 없음. refresh 쿠키로 새 access·refresh·csrf(운영은 음원용 CloudFront-* 3개도, 기한 2시간 새로 — 범위는 로그인과 같은 규칙으로 다시 정함)를 발급한다(refresh 회전). 쿠키가 없거나 무효면 401. CSRF 검사 없음. 회전된 지 10초 안의 옛 refresh는 200(쿠키 그대로 — 다른 탭이 받은 쿠키를 같이 씀), 그 뒤에 오면 그 사용자 refresh를 모두 끊고 401
         */
        post: operations["refresh"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/staff/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 교사·관리자 로그인
         * @description 성공하면 Set-Cookie access·refresh(14일)·csrf(운영은 음원용 CloudFront-* 3개도 — 운영자는 받지 않고 만료). 틀리면 401 INVALID_CREDENTIALS(없는 아이디와 틀린 비밀번호를 구분하지 않음), 같은 계정 5회 실패면 10분 동안 423 LOCKED(확장 필드 until). 시도는 IP당 1분 10회(429, 성공·실패 모두). 아이디는 대소문자 구분 없음. CSRF 검사 없음
         */
        post: operations["staffLogin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/student/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 가입 코드 + 개인 코드로 학생 입장
         * @description 성공하면 Set-Cookie access·refresh·csrf(운영은 음원용 CloudFront-Policy·Signature·Key-Pair-Id도 — Path=/audio/, 2시간. 사용권을 적용하는 학원은 쓸 수 있는 권의 음원만 열고, 그런 권이 없으면 음원 쿠키를 만료). 틀리면 401 INVALID_CREDENTIALS(어느 쪽이 틀렸는지 구분하지 않음), (반, IP) 5회 실패면 10분 동안 423 LOCKED(확장 필드 until). 없는 가입 코드가 IP당 1분에 10회 차면(가입 코드 확인과 함께 셈) 그 IP는 창이 끝날 때까지 맞는 코드도 429 RATE_LIMITED(확장 필드 until = 풀리는 시각). CSRF 검사 없음
         */
        post: operations["studentLogin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/content/books/{bookCode}/lessons": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 권의 회차 목록
         * @description 권의 회차 전부, 번호 순(블랙 28, 그 밖 24). number는 권 안 진도표 순서(보충 회차 포함)로 반 생성의 startLessonNumber에 그대로 보내는 값 — 보충 회차가 있는 권은 교재의 회차 번호와 다르다. 사용권과 무관하게 준다(새 반 만들기는 반 생성이 403으로 막음). 권 코드는 대소문자를 구분하지 않는다. 없는 권은 404 NOT_FOUND. 교사·관리자만(학생·운영자 403)
         */
        get: operations["bookLessons"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/listening/flush": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 청취 구간 전송
         * @description 같은 세션의 같은 구간은 다시 세지 않는다(멱등). 잘못된 세그먼트는 버리고 dropped로 알린다(200). 어느 소속 반 진도표에도 없는 회차 트랙 404, 수업일 전 423 LESSON_LOCKED(소속 반이 둘이면 어느 반에서든 열렸으면 받는다), 다른 학생·트랙의 세션 id 400. CSRF는 헤더 X-CSRF 또는 바디 csrf(sendBeacon)
         */
        post: operations["flush"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 내 정보
         * @description access 쿠키가 없거나 만료면 401 UNAUTHORIZED. 운영자는 academy null
         */
        get: operations["me"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/me/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 내 설정
         * @description 저장한 적이 없으면 모든 값이 null. 기본값은 화면이 정한다
         */
        get: operations["getMySettings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * 내 설정 부분 수정
         * @description 보낸 칸만 바꾼다. 보내지 않은 칸은 그대로, null은 그 칸만 비운다. 응답은 설정 전체. 네 목소리 밖의 값은 400 VALIDATION(errors[].field = voice)
         */
        patch: operations["patchMySettings"];
        trace?: never;
    };
    "/api/v1/student/classes/{classId}/lessons": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 회차 목록
         * @description 묶음(8회차씩)별 회차와 상태(completed·today·overdue·open·locked). 내가 지금 소속된 active 반만, 다른 학원·남의 반·퇴원한 반은 404
         */
        get: operations["lessons"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/student/home": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 학생 홈
         * @description 오늘 수업(수업일이 지난 회차 중 가장 늦은 것)·밀린 수업(ADR-24)·오늘 단어·다음 수업·통계. 오늘 = 학원 타임존 날짜. 현재 소속 반이 없으면 404
         */
        get: operations["home"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/student/lessons/{lessonCode}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 회차 상세
         * @description 지문·문장·목소리별 음원·문장 시각·들은 구간·완료 상태. 소속 반이 둘이면 어느 반에서든 열렸으면 연다. 어느 소속 반 진도표에도 없는 회차(다른 권 포함)는 404, 수업일 전(학원 타임존)·휴강만 있는 회차는 423 LESSON_LOCKED
         */
        get: operations["detail"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/student/lessons/{lessonCode}/word-study": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * 카드·학습 결과 저장
         * @description 보낼 칸만, 하나도 없으면 400. 저장된 값보다 작은 값은 무시(단조 증가). 값 범위 0 ~ 회차 단어 수(넘으면 400 VALIDATION, errors[].field = 칸 이름). allViewed는 서버 판정: cardsViewed가 회차 단어 수에 처음 닿은 저장부터 true. 화면을 떠날 때·모드 한 바퀴 끝에 1회. 열림 규칙은 2.4와 같다(404·423). X-CSRF 필요
         */
        put: operations["saveStudy"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/student/lessons/{lessonCode}/words": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 회차 단어
         * @description 교재 순서: 어휘책 그 강의 단어 → 숙어 → 어휘책에 없는 회차 어휘. source로 출처(book·extra)를 구분한다. 예문 해석·음원이 없는 단어가 있다(null). 단어가 없으면 빈 목록. 열림 규칙은 2.3과 같다: 어느 소속 반 진도표에도 없는 회차 404, 수업일 전·휴강만 있는 회차 423 LESSON_LOCKED
         */
        get: operations["words"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/system/academies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 학원 목록
         * @description id 순
         */
        get: operations["listAcademies"];
        put?: never;
        /**
         * 학원 + 첫 관리자 만들기
         * @description 학원 주소(slug)가 있으면 409 ACADEMY_SLUG_TAKEN, 관리자 아이디가 있으면 409 LOGIN_ID_TAKEN — 둘 다 아무것도 남지 않는다. licenseEnforced 필수, timezone은 IANA 이름(없으면 Asia/Seoul). X-CSRF 필요
         */
        post: operations["createAcademy"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/system/academies/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 학원 상세·사용권 현황
         * @description 사용권 줄이 있는 권만, 레벨·권 순. today·daysLeft는 그 학원 타임존 날짜 기준. 없는 학원 404
         */
        get: operations["getAcademy"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/system/academies/{id}/licenses/{bookCode}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * 교재 사용권 지정·변경
         * @description 학원·권마다 한 줄 — 없으면 만들고 있으면 고친다(줄이기 허용, 한도를 낮춰도 기존 학생은 그대로). 삭제는 없다(종료일을 앞당긴다). 종료일 < 시작일 400(endDate), 학원·권 없음 404. 감사 기록 LICENSE_SET. X-CSRF 필요
         */
        put: operations["setLicense"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/system/academies/{id}/talk/students": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 학생별 프리토킹 허용 목록
         * @description 재원생만, 반 이름 → 이름 순, 반 없는 학생(class null)은 맨 뒤. 페이지 없음. 학생이 쓰려면 학원 스위치(features.talk)도 켜져 있어야 한다. 없는 학원 404
         */
        get: operations["listTalkStudents"];
        /**
         * 학생별 프리토킹 켜기·끄기
         * @description 한 명·여러 명 한 번에, 같은 값이면 그대로. 응답은 요청한 학생만(목록과 같은 순서·모양). 그 학원 재원생이 아닌 id가 하나라도 있으면 404이고 아무것도 바뀌지 않는다. 없는 학원 404. 꺼진 학생의 프리토킹 API는 404 FEATURE_DISABLED. 감사 기록 TALK_ACCESS_SET. X-CSRF 필요
         */
        put: operations["setTalkStudents"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/system/academies/{id}/word-test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 학원 단어시험 설정
         * @description 켜기(features.wordTest)·채점 방식(wordTest.grading, 없으면 self)·쓸 반(wordTest.classIds, null = 학원 전체)과 고를 수 있는 반 목록. 없는 학원 404
         */
        get: operations["getWordTestSettings"];
        /**
         * 학원 단어시험 설정 바꾸기
         * @description 세 칸 통째로. classIds null(학원 전체) 400, enabled true인데 빈 목록 400, 그 학원 반이 아닌 id 404, 지금 목록에 없던 반을 새로 넣을 때 진행 중이 아니면 400 — 모두 아무것도 바뀌지 않는다. 이미 목록에 있던 끝난 반은 그대로 둘 수 있다. 채점 방식을 바꾸면 새 제출부터 적용되고 이미 낸 제출은 그때 방식 그대로. 학생·교사 경로에는 다음 요청부터 반영. 응답은 GET과 같다. 감사 기록 WORD_TEST_SETTINGS_SET(전·후 값). 없는 학원 404. X-CSRF 필요
         */
        put: operations["setWordTestSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/talk/config": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 프리토킹 설정
         * @description 시작 화면 재료: 구독 여부, 레벨, 시간 제한, 오늘 남은 횟수, 주제 카드, 오늘 회차 단어. 구독이 없으면 200에 entitled false(lessonWords는 빈 배열). 학원 기능·학생 허용(ADR 0040) 꺼짐 404 FEATURE_DISABLED(진입 버튼을 숨길 신호), 반이 없으면 404 NOT_FOUND
         */
        get: operations["talkConfig"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/talk/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 프리토킹 세션 시작
         * @description 세션을 기록하고 서버가 조립한 지시문(레벨·오늘 회차 단어·주제·안전 규칙)과 목소리(반의 레벨 캐릭터 성별 — 학생이 고르지 않음)를 묶은 임시 키를 준다. 같은 clientSessionId를 다시 보내면 새로 만들지 않는다: 그 세션이 created이고 만든 지 60초(임시 키 수명) 안이면 임시 키만 새로 200, 그 밖(끝난 세션·60초 지남)은 200에 realtime null(새 clientSessionId로 다시 시작), 다른 학생이 쓴 값이면 400 VALIDATION. 학원 기능·학생 허용 꺼짐 404 FEATURE_DISABLED, 구독 없음 403 SUBSCRIPTION_REQUIRED, 반이 없으면 404 NOT_FOUND, 사용 기간 아님 403 LICENSE_INACTIVE, 하루(학원 날짜) 3회 넘으면 429 DAILY_LIMIT(발급에 실패한 세션·연결 전에 떠난 0초 세션은 세지 않음), 모델 서비스에서 임시 키를 받지 못하면 503 REALTIME_UNAVAILABLE
         */
        post: operations["createTalkSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/talk/sessions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 프리토킹 세션 조회
         * @description 종료 응답과 같은 모양. 종료 전이면 durationSec·studentTurnCount·summary null, 종료 직후 요약 중이면 summary null. 본인 세션만(남의 세션·없는 세션 404 NOT_FOUND), 학원 기능·학생 허용이 꺼져도 조회된다
         */
        get: operations["getTalkSession"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/talk/sessions/{id}/end": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 프리토킹 세션 종료
         * @description 글자 기록·대화 시간·종료 이유를 저장하고 요약(잘 쓴 표현·고쳐볼 문장)을 만들어 돌려준다(최대 20초). 저장은 공백 줄을 버리고 앞에서부터 200줄·한 줄 500자, durationSec는 maxSeconds까지 자른다. 요약을 만들지 못하면 summary null(세션은 ended). 종료할 수 있는 건 created뿐 — 이미 ended면 저장된 결과를 그대로 200(다시 저장·요약하지 않음), 발급에 실패한(failed)·정리된(expired) 세션도 저장하지 않고 그대로. 본인 세션만(남의 세션·없는 세션 404 NOT_FOUND), 대화 중에 학원 기능·학생 허용이 꺼져도 저장한다, 입력 형식 400 VALIDATION(usage는 JSON 객체 16KB까지)
         */
        post: operations["endTalkSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 담당 반 목록
         * @description 진행 중(active) 반, 관리자가 정한 순서 — 교사는 담당 반, 관리자는 학원 전체. 오늘 회차(학원 날짜, 학생 화면과 같은 규칙)와 그 회차의 완료·진행 중·시작 전 학생 수(현재 소속), 밀린 수업이 있는 학생 수, 다음 수업, 로그인 경고(최근 1시간 반 전체 개인 코드 실패 20회 이상 — since는 그중 가장 오래된 실패 시각)
         */
        get: operations["classes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/lessons/{lessonCode}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 회차 상세
         * @description 학생 × 지문 트랙 표(트랙은 지문 → 목소리 순, 학생은 그 반 현재 소속 이름 순 — 매트릭스와 같은 학생). byTrack은 들은 트랙만. 수업 전 회차도 조회된다. 그 반 권의 회차가 아니거나, 없거나, 그 반 진도표에 없으면(시작 회차 앞 회차) 404. 요청한 교사가 비활성화됐으면 401
         */
        get: operations["lesson"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/matrix": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 청취 현황 매트릭스
         * @description 학생(현재 소속, 이름 순) × 회차(seq 순). fromSeq·toSeq는 둘 다 보내거나 둘 다 뺀다(빼면 오늘 회차가 든 seq 8개 단위 1~8·9~16… — 교재 묶음과 무관, 개강 전이면 1~8). 휴강 행은 열로 오지 않는다. 칸은 열린 회차만 학생마다 항상(진도 없으면 not_started, requiredTotal = 지문 수). 교사는 담당 반, 관리자는 학원 반 전부(끝난 반 포함) — 그 밖은 404
         */
        get: operations["matrix"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 미리보기 학생으로 들어가기
         * @description 그 사람의 그 반 미리보기 학생(없으면 만듦, 회차 전부 열림, 집계에서 빠짐)으로 학생 화면에 들어간다. 교사는 진행 중 담당 반, 관리자는 학원 안 진행 중 반 — 그 밖(다른 학원·담당 아님·끝난 반)은 404이고 쿠키를 내지 않는다. 응답은 학생 로그인과 같은 모양이고 Set-Cookie로 학생 쿠키(access·refresh 2시간·csrf)를 내려 교사 쿠키를 바꿔 끼운다. 이 기기의 교사 세션(refresh)은 끊긴다(다른 기기는 그대로) — 교사 화면으로 돌아갈 때 교사 로그인 다시. 감사 로그. X-CSRF 필요
         */
        post: operations["enter"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/preview/reset": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 미리보기 학생 처음부터 다시
         * @description 새 미리보기 학생으로 바꾸고(옛 미리보기 학생은 비활성·로그아웃, 기록은 남음) 그 학생으로 들어간다. 교사는 진행 중 담당 반, 관리자는 학원 안 진행 중 반 — 그 밖(다른 학원·담당 아님·끝난 반)은 404이고 쿠키를 내지 않는다. 응답은 학생 로그인과 같은 모양이고 Set-Cookie로 학생 쿠키(access·refresh 2시간·csrf)를 내려 교사 쿠키를 바꿔 끼운다. 이 기기의 교사 세션(refresh)은 끊긴다(다른 기기는 그대로) — 교사 화면으로 돌아갈 때 교사 로그인 다시. 감사 로그. X-CSRF 필요
         */
        post: operations["reset"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 진도표
         * @description 휴강 행 포함, seq 순(= 날짜 순, 같은 날은 휴강 행 먼저). 휴강하면 행이 남고 같은 회차가 새 행으로 들어가 행 수가 회차 수보다 많을 수 있다. 요청한 교사가 비활성화됐으면 401, 담당 아닌 반은 404
         */
        get: operations["sessions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/sessions/{seq}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * 진도표 한 행 수정
         * @description 날짜·메모. 메모는 지난 수업·휴강 행도 언제든("" = 지움). 날짜가 지금과 같으면 날짜 변경이 아니다(메모만 반영, shiftFollowing 무시). 날짜는 반 시작일 이후, 앞 수업보다 뒤여야 하고, shiftFollowing이 아니면 뒤 수업보다 앞이어야 한다(아니면 400 scheduledDate). shiftFollowing이면 뒤 수업들을 새 날짜의 다음 수업일(수업 요일, 휴강 날짜 제외)부터 차례로 다시 놓는다. 지난 수업도 바꿀 수 있다(과거 날짜로도 — 밀면 뒤 수업도 과거 날짜를 받을 수 있다). 휴강 행의 날짜 변경은 400. 바꿀 값이 없으면 400. 회차 순서 바꾸기는 1차에 없다. 바뀐 뒤 진도표 전체(seq는 날짜 순으로 다시 매김 — 이 응답으로 다시 그린다). X-CSRF 필요
         */
        patch: operations["updateSession"];
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/sessions/{seq}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 휴강
         * @description 그 행은 날짜 그대로 cancelled로 남는다(메모 저장). shiftFollowing이면 같은 회차가 새 행으로 들어가고 뒤 수업들이 한 칸씩 다음 수업일로 밀린다(행 +1). false면 그 행만 휴강(그 회차는 건너뜀). note "" = 메모 없음. 이미 휴강한 행이면 아무것도 바꾸지 않고 200(메모도 — 메모는 4.6으로). 지난 수업도 휴강할 수 있다. 바뀐 뒤 진도표 전체(seq 다시 매김). X-CSRF 필요
         */
        post: operations["cancelSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/students/personal-codes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 반 개인 코드 카드 보기
         * @description 카드 다시 인쇄용. 교사는 진행 중 담당 반, 관리자는 학원 안 반(상태 무관) — 그 밖(다른 학원·담당 아님·끝난 반)은 404, 요청한 교사가 비활성화됐으면 401. 그 반 지금 소속 학생(퇴원·이동한 학생 빠짐), 이름 순(같으면 id 순). 지금 개인 코드 평문을 다시 보여 준다 — 재발급하지 않으므로 로그인은 그대로. personalCode가 null이면 그 학생은 다시 볼 수 없다(카드에서 빼고 한 명 재발급). 조회마다 감사 로그(번호 없음). 응답은 캐시하지 않는다(Cache-Control no-store)
         */
        get: operations["listTeacherClassPersonalCodes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/students/{studentId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 학생 상세
         * @description 그 반에서 열린 회차(seq 순)별 지문 트랙(지문 → 목소리 순, 안 들은 트랙 포함)·회차 진도·단어 학습. 회차 진도가 없으면 not_started·0/지문 수(매트릭스와 같음). 학생은 그 반 현재 소속만 — 그 밖(다른 반·퇴원·다른 학원)은 404. 요청한 교사가 비활성화됐으면 401
         */
        get: operations["student"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/word-tests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 반 학생별 단어시험 최근 제출
         * @description 그 반 현재 소속 학생(이름 순, 매트릭스와 같은 학생)마다 그 회차·영역의 마지막 시도. 낸 적이 없으면 submission null. 회차 열림·사용권은 보지 않는다. 기능이 꺼진 학원은 404 FEATURE_DISABLED, 범위 밖 반(교사는 진행 중 담당 반만)·그 반 진도표에 없는 회차·시험지 없는 영역은 404 NOT_FOUND. 요청한 교사가 비활성화됐으면 401
         */
        get: operations["listClassWordTests"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/classes/{classId}/word-tests/matrix": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 반 단어시험 매트릭스
         * @description 학생(현재 소속, 이름 순) × 회차(seq 순, 휴강 행 제외) — 학생·열·fromSeq·toSeq 규칙은 청취 매트릭스와 같다(빼면 오늘 회차가 든 seq 8개 단위). 칸은 그 학생·회차·영역의 마지막 시도, 제출이 없으면 회차 키가 없다. hasTest = 그 회차에 이 영역 문항이 있는가. summary = 오늘 회차의 이 영역 낸 학생 수·표시 대기 수(오늘 회차가 범위 밖·개강 전·시험 없음이면 null). 검사 순서: 범위(교사는 진행 중 담당 반, 관리자는 학원 반 전부 — 그 밖 404 NOT_FOUND) → 기능 꺼진 학원·허용 반 밖 반 404 FEATURE_DISABLED. 요청한 교사가 비활성화됐으면 401
         */
        get: operations["getClassWordTestMatrix"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/students/{studentId}/personal-code/regenerate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 개인 코드 재발급
         * @description 교사는 담당 반에 지금 소속인 학생만, 관리자는 학원 안 어느 반이든 지금 소속인 학생 — 그 밖(다른 학원·담당 아님·퇴원·반 없음)은 404. 새 코드(숫자 4자리, 0으로 시작 가능) 평문(다시 보기는 반 카드 보기). 옛 코드는 바로 무효, 그 학생의 refresh는 모두 끊긴다(남은 access는 최대 30분). 감사 로그. 요청한 교사가 비활성화됐으면 401. X-CSRF 필요. 본문(선택) personalCode로 새 번호를 정할 수 있다(숫자 4자리, 본문·칸이 없거나 빈 문자열이면 무작위): 학원에서 이미 쓰는 번호(그 학생의 지금 번호 포함)는 409 PERSONAL_CODE_TAKEN, 아무것도 바뀌지 않는다. 담당 범위 404가 409보다 먼저. 감사 detail에 chosen: true(번호 없음)
         */
        post: operations["regeneratePersonalCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/teacher/word-tests/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 단어시험 제출 상세
         * @description 답안지 사진 보기 서명 주소(5분)와 문항별 결과(graded일 때만, unclear에도 정답). 교사는 진행 중 담당 반에 지금 소속된 학생의 제출만, 관리자는 학원 학생 전체 — 그 밖·없는 제출은 404 NOT_FOUND. 기능이 꺼진 학원은 404 FEATURE_DISABLED. 요청한 교사가 비활성화됐으면 401
         */
        get: operations["getTeacherWordTestSubmission"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/word-tests/lessons": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 단어시험 회차 목록
         * @description 학생 반(허용 반 설정이 있으면 그 반만) 진도표에서 열린 회차 중 문항이 하나라도 있는 회차. 오늘은 학원 날짜. 사용 기간이 아닌 권의 반은 빠진다. 기능 꺼짐·허용 반 밖 404 FEATURE_DISABLED
         */
        get: operations["listWordTestLessons"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/word-tests/lessons/{lessonCode}/hub": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 회차의 단어시험 영역별 상태(허브)
         * @description 영역 A~D 고정 순서. 영역마다 그 학생의 가장 최근 제출 하나로 state를 정한다(채점 방식이 섞여도). score·total은 done일 때만(정답만 보기 submitted는 null). 문항이 없는 영역은 제출이 남아 있어도 unavailable이고 나머지 칸은 null. 회차 검사는 최근 제출 조회와 같음: 없는 회차·소속 반 진도표에 없음 404 NOT_FOUND, 사용 기간 아님 403 LICENSE_INACTIVE, 수업일 전 423 LESSON_LOCKED. 기능 꺼짐·허용 반 밖 404 FEATURE_DISABLED
         */
        get: operations["getWordTestHub"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/word-tests/lessons/{lessonCode}/latest": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 회차·영역의 내 최근 제출
         * @description 그 회차·영역의 마지막 시도. 없으면 204. 모양은 제출 조회와 같다. 그 회차·영역 시험지가 없으면 404 NOT_FOUND, 기능 꺼짐·허용 반 밖 404 FEATURE_DISABLED(진입 버튼을 숨길 신호), 회차 검사는 업로드 주소와 같다
         */
        get: operations["getLatestWordTest"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/word-tests/submissions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 단어시험 사진 제출
         * @description 업로드한 사진을 회차·영역의 답안지로 제출한다. 채점 방식은 학원 설정을 따라 제출에 고정된다. AI 채점(ai)은 채점 작업을 함께 만들고 바로 돌아간다(status pending, 결과는 제출 조회를 2초 간격으로). 스스로 채점(self, 기본)은 작업 없이 status confirming — 정답 조회(answer-key) 뒤 틀린 번호 저장(self-marks)으로 graded. 같은 clientSubmissionId를 다시 보내면 새로 만들지 않고 기존 제출을 200으로(다른 학생이 쓴 값이면 400 VALIDATION). 남의 imageKey·올라가지 않은 사진·5MB 초과·JPEG·PNG 아님 400 INVALID_IMAGE, 그 회차·영역 시험지가 없으면 404 NOT_FOUND, 학생·회차·영역별 하루(학원 날짜) 3회 넘으면 429 DAILY_LIMIT. 기능 꺼짐·허용 반 밖 404 FEATURE_DISABLED, 회차 검사는 업로드 주소와 같다
         */
        post: operations["submitWordTest"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/word-tests/submissions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 단어시험 제출 조회
         * @description 본인 제출만(다른 학생·다른 학원·없는 제출은 404 NOT_FOUND). graded가 아니면 score·gradedAt은 null이고 items 칸이 없다. items[].result의 unclear는 글자가 흐리거나 뜻 쓰기(A)에서 허용 답과 달라 판단 못 한 문항(score에 들어가지 않고 total에는 들어감). 기능 꺼짐·허용 반 밖 404 FEATURE_DISABLED
         */
        get: operations["getWordTestSubmission"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/word-tests/submissions/{id}/answer-key": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 스스로 채점·정답만 보기 제출의 정답
         * @description 사진을 제출한 뒤에만 그 영역 정답이 열린다. 번호 순. 스스로 채점(self)은 제출 때 있던 문항만(뒤에 추가된 문항은 없음), 정답만 보기(view)는 그 회차·영역의 지금 문항(제출 뒤 시험지가 바뀌면 개수가 total과 다를 수 있고, 문항이 모두 없어지면 빈 items). 본인 제출이 아니면 404 NOT_FOUND, AI 채점(ai) 제출이면 409 NOT_SELF_GRADING(학원 설정이 바뀌어도 제출 때 방식으로 판단), 기능 꺼짐·허용 반 밖 404 FEATURE_DISABLED. 정답을 본 기록은 남기지 않는다
         */
        get: operations["getWordTestAnswerKey"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/word-tests/submissions/{id}/self-marks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /**
         * 스스로 채점 틀린 번호 저장
         * @description 보낸 목록이 그 제출의 표시 전체(나머지는 맞음). 첫 저장은 빈 배열이어도 전부 맞음으로 저장하고 status graded. 같은 목록을 다시 보내면 바뀌는 것 없이 같은 응답, 다른 목록이면 표시와 점수를 고친다(고친 횟수는 교사 조회에). 고칠 기한은 아직 없다. 그 제출에 없는 번호·중복 400 VALIDATION(wrongNos), 본인 제출이 아니면 404 NOT_FOUND, 스스로 채점(self) 제출이 아니면 409 NOT_SELF_GRADING, 기능 꺼짐·허용 반 밖 404 FEATURE_DISABLED
         */
        put: operations["putWordTestSelfMarks"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/word-tests/uploads": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * 단어시험 사진 업로드 주소
         * @description S3에 바로 PUT할 서명 주소(5분)와 제출에 쓸 imageKey. PUT에는 headers를 그대로 넣고 쿠키는 보내지 않는다. JPEG·PNG만(그 밖 400 INVALID_IMAGE). size(바이트)는 필수(없으면 400 VALIDATION), 0 이하·5MB(5,242,880) 초과는 400 INVALID_IMAGE. 그 길이로 서명해 PUT 본문이 다른 크기면 저장소가 403(사진을 다시 줄였으면 주소도 새로). 제출 때도 5MB를 확인한다. 기능 꺼짐·허용 반 밖 404 FEATURE_DISABLED, 없는 회차·진도표에 없는 회차 404 NOT_FOUND, 사용 기간 아님 403 LICENSE_INACTIVE, 수업일 전 423 LESSON_LOCKED, 학생별 하루(학원 날짜) 50회 넘으면 429 DAILY_LIMIT(검사에 걸린 요청·발급 실패는 세지 않음)
         */
        post: operations["issueWordTestUpload"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        AcademyAdminRef: {
            /** Format: int64 */
            id: number;
            loginId: string;
            name: string;
        };
        AcademyAdminRequest: {
            /** @description 영문·숫자·.·_·- 3~30자. 소문자로 저장, 전체에서 고유 */
            loginId: string;
            /** @description 1~30자 */
            name: string;
            /** @description 8자 이상, 72바이트 이하 */
            password: string;
        };
        AcademyCreateRequest: {
            admin: components["schemas"]["AcademyAdminRequest"];
            /** @description 교재 사용권 적용 여부. 직영 false(모든 권 무제한), 연계 학원 true(사용권이 있는 권만) */
            licenseEnforced: boolean;
            /** @description 1~50자 */
            name: string;
            /** @description 학원 주소. 소문자·숫자·- 2~30자, 영숫자로 시작, 전체에서 고유. demo는 쓸 수 없다 */
            slug: string;
            /** @description IANA 타임존 이름(예: Asia/Seoul). 없으면 Asia/Seoul. 오프셋(+09:00)은 받지 않는다 */
            timezone?: string | null;
        };
        AcademyCreatedResponse: {
            admin: components["schemas"]["AcademyAdminRef"];
            /** Format: int64 */
            id: number;
            licenseEnforced: boolean;
            name: string;
            slug: string;
            /** @enum {string} */
            status: "active" | "suspended";
            timezone: string;
        };
        AcademyDetailResponse: {
            academy: components["schemas"]["AcademyResponse"];
            /** @description 사용권 줄이 있는 권만, 레벨·권 순 */
            licenses: components["schemas"]["LicenseItem"][];
            /**
             * Format: date
             * @description 그 학원 타임존의 오늘
             */
            today: string;
        };
        AcademyLicenseBookRef: {
            code: string;
            label: string;
            season: string;
        };
        AcademyLicenseItem: {
            book: components["schemas"]["AcademyLicenseBookRef"];
            /**
             * Format: int32
             * @description active일 때 종료일 − 오늘 + 1(마지막 날 1), 그 밖 null
             */
            daysLeft: number | null;
            /** Format: date */
            endDate: string;
            /**
             * Format: int32
             * @description 학생 수 한도
             */
            seats: number;
            /** Format: date */
            startDate: string;
            /** @enum {string} */
            status: "before_start" | "active" | "expired";
            /**
             * Format: int32
             * @description 그 권 진행 중 반에 지금 소속된 서로 다른 학생 수. 한도를 넘으면 그 권 반으로 새 등록·이동이 409
             */
            usedSeats: number;
        };
        AcademyListResponse: {
            items: components["schemas"]["AcademyResponse"][];
        };
        AcademyRef: {
            /** Format: int64 */
            id: number;
            name: string;
        };
        AcademyResponse: {
            /** Format: int64 */
            id: number;
            /** @description 교재 사용권 적용 여부. false = 직영(모든 권 무제한) */
            licenseEnforced: boolean;
            name: string;
            slug: string;
            /** @enum {string} */
            status: "active" | "suspended";
            /** @description IANA 타임존 — 진도표·회차 열림·사용권 기간의 "오늘" 기준 */
            timezone: string;
        };
        AccessCodeResponse: {
            /** @description 새 가입 코드 8자 */
            accessCode: string;
            /**
             * Format: date-time
             * @description 발급 시각(UTC, 초 단위)
             */
            codeIssuedAt: string;
        };
        AnswerKeyResponse: {
            /** @description 내 답안지 사진 보기 주소(5분). 제출 기록에 사진 키가 없거나 보기 주소를 주지 않는 저장소(로컬)면 null. 만료되면 이 조회를 다시 불러 새 주소. 보관 기간이 지나 저장소에서 지운 사진도 주소는 나오고 열면 실패한다(화면은 이미지 로드 실패로 처리) */
            imageUrl: string | null;
            items: components["schemas"]["Item"][];
            /** @enum {string} */
            section: "A" | "B" | "C" | "D";
            /**
             * Format: int64
             * @description 제출 id
             */
            submissionId: number;
        };
        BookInfo: {
            /** @example L2-B1 */
            code: string;
            /** @enum {string} */
            season: "겨울" | "봄" | "여름" | "가을" | "새봄";
        };
        BookLessonItem: {
            /**
             * @description 회차 코드. 화면의 회차 번호·보충 표시는 코드 끝(07, S1)
             * @example L2-B1-07
             */
            code: string;
            /**
             * Format: int32
             * @description 권 안 진도표 순서(1~권의 회차 수, 보충 회차 포함). 반 생성의 startLessonNumber에 그대로 보내는 값
             * @example 7
             */
            number: number;
            /** @example Reading Day 7 */
            title: string;
            /** @enum {string} */
            type: "regular" | "module_review" | "integrated" | "supplement";
        };
        BookLessonListResponse: {
            items: components["schemas"]["BookLessonItem"][];
            /**
             * Format: int32
             * @description 권의 회차 수(= items 길이)
             */
            total: number;
        };
        ClassCreateRequest: {
            /**
             * @description 권 코드(예: L2-B1). 없는 권이면 400 VALIDATION(bookCode)
             * @example L2-B1
             */
            bookCode: string;
            /** @description 앞뒤 공백을 뺀 1~50자. 같은 학원 안에서 겹쳐도 됨 */
            name: string;
            /**
             * Format: date
             * @description 개강일(학원 날짜). 지난 날짜도 됨. 이날이 수업 요일이면 1회차
             */
            startDate: string;
            /**
             * Format: int32
             * @description 시작 회차: 권 안 진도표 순서 번호(1~권의 회차 수, 보충 회차 포함). 진도표를 이 회차부터 만든다. 없거나 null이면 1. 범위 밖이면 400 VALIDATION(startLessonNumber, 명단 가져오기에서는 classes[i].newClass.startLessonNumber). 만든 뒤 바꿀 수 없음
             * @example 1
             */
            startLessonNumber?: number;
            /** @description 담당 교사 id. 그 학원의 활성 교사·관리자만(아니면 404). 빈 배열 허용 */
            teacherIds: number[];
            /**
             * @description 수업 요일 1(월)~7(일), 하나 이상, 겹침 없음. 아니면 400 VALIDATION(weekdays)
             * @example [
             *       1,
             *       3
             *     ]
             */
            weekdays: number[];
        };
        ClassInfo: {
            academyName: string;
            book: components["schemas"]["BookInfo"];
            /** Format: int64 */
            id: number;
            level: components["schemas"]["LevelInfo"];
            /** @example 겨울 그린 A반 */
            name: string;
        };
        ClassLessonsGroup: {
            /**
             * @description 시즌 이름 + 묶음 번호
             * @example 겨울 1
             */
            label: string;
            lessons: components["schemas"]["ClassLessonsLesson"][];
            /**
             * Format: int32
             * @description 묶음 번호 1~3
             */
            module: number;
            range: components["schemas"]["ClassLessonsRange"];
        };
        ClassLessonsLesson: {
            /** @example L2-B1-05 */
            code: string;
            /** Format: int32 */
            number: number;
            progress: components["schemas"]["LessonProgressView"];
            /**
             * Format: date
             * @description 진도표 수업일(휴강 뒤 옮겨졌으면 새 날짜)
             */
            scheduledDate: string;
            /**
             * @description open = 수업일 전이지만 열림(미래 회차 허용 반), locked = 수업일 전 또는 휴강만 있음
             * @enum {string}
             */
            state: "completed" | "today" | "overdue" | "open" | "locked";
            title: string;
            /** @enum {string} */
            type: "regular" | "module_review" | "integrated" | "supplement";
        };
        ClassLessonsRange: {
            /**
             * Format: date
             * @description 묶음 첫 수업일
             */
            from: string;
            /**
             * Format: date
             * @description 묶음 마지막 수업일
             */
            to: string;
        };
        ClassLessonsResponse: {
            class: components["schemas"]["StudentClassInfo"];
            groups: components["schemas"]["ClassLessonsGroup"][];
        };
        ClassLevel: {
            /** @example L2 */
            code: string;
            /** @example #1F7A4F */
            colorHex: string;
            /** @example 그린 */
            nameKo: string;
        };
        ClassListResponse: {
            items: components["schemas"]["ClassResponse"][];
            /** Format: int32 */
            total: number;
        };
        ClassOption: {
            /** Format: int64 */
            id: number;
            level: components["schemas"]["ClassLevel"];
            name: string;
            /** @enum {string} */
            season: "겨울" | "봄" | "여름" | "가을" | "새봄";
        };
        ClassOptionsResponse: {
            items: components["schemas"]["ClassOption"][];
        };
        ClassOrderRequest: {
            /**
             * @description 새 순서대로 나열한 반 id. 앞에서부터 1번. 여기 없는 그 학원 반(끝난 반·보관 반 포함)은 이 반들 뒤에 지금 순서대로 이어진다. 1~1000개, 같은 id를 두 번 넣으면 400
             * @example [
             *       12,
             *       7,
             *       9
             *     ]
             */
            classIds: number[];
        };
        ClassRef: {
            /** Format: int64 */
            id: number;
            name: string;
        };
        ClassResponse: {
            /** @description 가입 코드 8자 */
            accessCode: string;
            allowFutureLessons: boolean;
            /** @example L2-B1 */
            bookCode: string;
            /**
             * Format: date-time
             * @description 가입 코드 발급 시각(UTC, 초 단위)
             */
            codeIssuedAt: string;
            /** Format: int64 */
            id: number;
            /** @description 레벨 표시 정보(인쇄 카드 레벨 칩 등) */
            level: components["schemas"]["ClassLevel"];
            /**
             * @deprecated
             * @description level.code와 같다. 새 코드는 level.code를 쓴다(2차에 지움)
             * @example L2
             */
            levelCode: string;
            name: string;
            /** @enum {string} */
            season: "겨울" | "봄" | "여름" | "가을" | "새봄";
            /**
             * Format: date
             * @description 개강일(학원 날짜)
             */
            startDate: string;
            /**
             * Format: int32
             * @description 시작 회차: 권 안 진도표 순서 번호. 진도표 1행의 회차. 기존 반은 1
             * @example 1
             */
            startLessonNumber: number;
            /** @enum {string} */
            status: "active" | "finished" | "archived";
            /**
             * Format: int32
             * @description 현재 소속 학생 수
             */
            studentCount: number;
            /** @description 담당 교사(id 오름차순) */
            teachers: components["schemas"]["ClassTeacher"][];
            /** @description 수업 요일 1(월)~7(일), 오름차순 */
            weekdays: number[];
        };
        ClassTeacher: {
            /** Format: int64 */
            id: number;
            name: string;
        };
        ClassUpdateRequest: {
            /** @description 미래 회차 미리 듣기 허용 */
            allowFutureLessons?: boolean;
            /** @description 앞뒤 공백을 뺀 1~50자 */
            name?: string;
            /**
             * @description active가 아니면 그 반 가입 코드로 입장할 수 없음. 세 값 사이 자유롭게 바꿀 수 있음
             * @enum {string}
             */
            status?: "active" | "finished" | "archived";
            /** @description 담당 교사 id 전체(교체). 빈 배열이면 모두 해제. 새로 넣는 교사는 그 학원의 활성 교사·관리자만(아니면 404), 이미 이 반 담당인 교사는 비활성이어도 그대로 둘 수 있음 */
            teacherIds?: number[];
        };
        ClassWeekdaysRequest: {
            /**
             * Format: date
             * @description 기준 날짜(학원 달력). 수업일이 이 날짜 이후(그날 포함)인 수업 행을 진도표 순서대로 새 요일에 다시 놓는다 — 첫 행은 이 날짜부터 가장 이른 새 요일. 이 날짜 전 행은 그대로. 반 시작일보다 앞이면 400. 요일 값 자체는 이 날짜와 무관하게 바로 바뀐다 — 미래 날짜를 주면 그 전 수업의 뒤로 밀기도 새 요일로 계산된다
             * @example 2026-11-11
             */
            fromDate: string;
            /**
             * @description 새 수업 요일 전체. 1(월)~7(일), 1개 이상, 겹치면 400. 지금과 같은 요일을 보내도 된다
             * @example [
             *       3,
             *       5
             *     ]
             */
            weekdays: number[];
        };
        CodeVerifyRequest: {
            /**
             * @description 가입 코드(영숫자 8자). 소문자·앞뒤 공백은 서버가 정리한다
             * @example G7KM2XP4
             */
            code: string;
        };
        CodeVerifyResponse: {
            class: components["schemas"]["ClassInfo"];
        };
        DashboardClass: {
            /**
             * Format: double
             * @description 오늘 회차를 완료한 학생 비율 0~1. current가 null이거나 학생이 0명이면 0
             */
            completedRate: number;
            /** @description 오늘 회차. 개강 전이면 null */
            current: components["schemas"]["DashboardCurrent"] | null;
            /** Format: int64 */
            id: number;
            name: string;
        };
        DashboardCurrent: {
            lesson: components["schemas"]["DashboardLesson"];
            /** Format: date */
            scheduledDate: string;
            /** Format: int32 */
            seq: number;
        };
        DashboardLesson: {
            /** @example L2-B1-05 */
            code: string;
            /** @example Reading Day 5 */
            title: string;
        };
        DashboardResponse: {
            /**
             * Format: int32
             * @description 오늘(학원 날짜) 한 번이라도 들은 학생 수
             */
            activeStudentsToday: number;
            /** @description 진행 중(active) 반 */
            classes: components["schemas"]["DashboardClass"][];
        };
        FlushLesson: {
            /** @example L2-B1-05 */
            code: string;
            /**
             * Format: int32
             * @description 완료한 지문 수(목소리를 섞어 들어 완료한 지문 포함)
             */
            requiredDone: number;
            /**
             * Format: int32
             * @description 지문 수
             */
            requiredTotal: number;
            /** @enum {string} */
            status: "not_started" | "in_progress" | "completed";
        };
        FlushPassage: {
            /** @description 지문 완료. 목소리 하나를 기준 이상 들었거나 합친 청취율이 기준 이상(한 번 되면 유지) */
            completed: boolean;
            /** @description 지문 청취율 0~1. 여러 목소리로 들은 구간을 합친 값과 목소리 하나의 최댓값 중 큰 쪽 */
            coverage: number;
            /**
             * Format: int32
             * @description 지문 번호
             */
            no: number;
        };
        FlushRequest: {
            /**
             * @description 트랙 재생 시작 때 클라이언트가 만든 UUID. 재전송·멱등 키
             * @example 7c2e0000-0000-4000-8000-000000000001
             */
            clientSessionId: string;
            /** @description sendBeacon(text/plain)일 때만. fetch는 헤더 X-CSRF */
            csrf?: string;
            /** @description pause·ended·pagehide에서 true. 서버 동작은 같다 */
            final?: boolean;
            /** @description 빈 배열 허용. 앞 50개만 보고 나머지는 dropped */
            segments: components["schemas"]["FlushSegment"][];
            /**
             * Format: date-time
             * @description 세션 시작 시각(클라이언트, 첫 flush만 저장)
             */
            startedAt: string;
            /** Format: int64 */
            trackId: number;
            /** @description 첫 flush만 저장, 200자에서 자름 */
            userAgent?: string;
        };
        FlushResponse: {
            /**
             * Format: int32
             * @description 버린 세그먼트 수(범위·길이·빠진 칸·50개 초과). 재전송 중복은 세지 않음
             */
            dropped: number;
            lesson: components["schemas"]["FlushLesson"];
            passage: components["schemas"]["FlushPassage"];
            track: components["schemas"]["FlushTrack"];
        };
        FlushSegment: {
            /**
             * Format: int32
             * @description 트랙 안 끝(ms), 시작보다 큼
             */
            endMs: number;
            /**
             * Format: date-time
             * @description 기록 시각(클라이언트)
             */
            recordedAt: string;
            /**
             * Format: int32
             * @description 트랙 안 시작(ms)
             */
            startMs: number;
        };
        FlushTrack: {
            /** @description 이 목소리 트랙만으로 완료 기준 도달(한 번 되면 유지) */
            completed: boolean;
            /** @description 이 목소리 트랙만의 청취율 0~1 */
            coverage: number;
            /** Format: int64 */
            trackId: number;
        };
        Item: {
            /** @description 정답 대신 맞는 답(없으면 빈 배열). A 뜻은 참고용 */
            accepted: string[];
            /** @description 정답 */
            answer: string;
            /** @description 영역마다 뜻이 다르다: A 품사(명), B 인쇄된 첫 글자(g, a... o...), C 없음, D 첫 글자와 뜻·품사. 없으면 null */
            hint: string | null;
            /**
             * Format: int32
             * @description 문항 번호
             */
            no: number;
            /** @description 시험지의 문제(B는 우리말 뜻, A는 영어 단어, C는 보기 목록 — 화면은 C의 prompt를 보이지 않음) */
            prompt: string;
        };
        LessonDetailCompletion: {
            /** Format: int32 */
            passagesDone: number;
            /** Format: int32 */
            passagesTotal: number;
            /** @enum {string} */
            status: "not_started" | "in_progress" | "completed";
            /** @description 완료 기준 청취율(0~1). 목소리 트랙 하나에도, 지문 합산에도 같은 값 */
            threshold: number;
        };
        LessonDetailLesson: {
            /** @example L2-B1-05 */
            code: string;
            /** Format: int32 */
            number: number;
            /** @example Reading Day 5 */
            title: string;
            /** @enum {string} */
            type: "regular" | "module_review" | "integrated" | "supplement";
        };
        LessonDetailLevel: {
            /** @example L2 */
            code: string;
            /** @example #1F7A4F */
            colorHex: string;
            /** @example 그린 */
            nameKo: string;
        };
        LessonDetailPassage: {
            /** @description 지문 완료. 목소리 하나를 기준 이상 들었거나 합친 청취율이 기준 이상. 지문 탭의 완료 표시는 이 값으로 */
            completed: boolean;
            /** @description 지문 청취율 0~1. 여러 목소리로 들은 구간을 합친 값과 목소리 하나의 최댓값 중 큰 쪽(ADR 0034) */
            coverage: number;
            /** Format: int32 */
            no: number;
            sentences: components["schemas"]["LessonDetailSentence"][];
            title: string;
            /** @description 목소리별 지문 트랙(ADR-27). 학생이 골라 듣고, 듣다가 목소리를 바꿔도 같은 자리로 이어서 인정한다(ADR 0034). 재생 속도는 플레이어가 조절 */
            voices: components["schemas"]["LessonDetailVoice"][];
            /** Format: int32 */
            wordCount: number;
        };
        LessonDetailResponse: {
            completion: components["schemas"]["LessonDetailCompletion"];
            lesson: components["schemas"]["LessonDetailLesson"];
            level: components["schemas"]["LessonDetailLevel"];
            passages: components["schemas"]["LessonDetailPassage"][];
            words: components["schemas"]["LessonDetailWords"];
        };
        LessonDetailSentence: {
            /** Format: int32 */
            no: number;
            /** @description 대화문 화자. 대화문이 아니면 null */
            speaker: string | null;
            text: string;
        };
        LessonDetailVoice: {
            /** @description 같은 도메인 상대 경로 */
            audioUrl: string;
            /** @description 어느 목소리로든 들은 구간을 합쳐 이 목소리의 시간축으로 옮긴 것 [시작, 끝] ms(ADR 0034). 들은 구간 바는 이것으로 그린다. 이 목소리로 직접 들은 구간(heardRanges)을 늘 품고, 합친 집계를 쓸 수 없으면 heardRanges와 같다 */
            combinedRanges: number[][];
            completed: boolean;
            /** @description 이 목소리만의 청취율 0~1(병합된 구간 / 길이) */
            coverage: number;
            /**
             * Format: int32
             * @description 음원 길이(ms)
             */
            durationMs: number;
            /** @description 이 목소리로 직접 들은 구간(병합됨) [시작, 끝] ms. 들은 적 없으면 빈 배열 */
            heardRanges: number[][];
            /** @description 이 목소리로 들은 구간이 지문 완료에 들어가는가(완료 규칙 결과) */
            required: boolean;
            /** @description timings[i] = sentences[i]의 [시작, 끝] ms. 문장 시각이 아직 없으면 빈 배열 */
            timings: number[][];
            /** @description true면 근사 시각. 지금 콘텐츠는 목소리마다 정확한 시각이라 항상 false */
            timingsApproximate: boolean;
            /** Format: int64 */
            trackId: number;
            /**
             * @description 목소리: us_w 미국 여 · us_m 미국 남 · uk_w 영국 여 · uk_m 영국 남
             * @example us_w
             * @enum {string}
             */
            variant: "us_w" | "us_m" | "uk_w" | "uk_m";
        };
        LessonDetailWords: {
            /**
             * Format: int32
             * @description 암기 모드 '알아요' 최고 수
             */
            memKnown: number;
            /**
             * Format: int32
             * @description 회차 단어 수
             */
            total: number;
        };
        LessonProgressView: {
            /**
             * Format: int32
             * @description 완료한 지문 수
             */
            passagesDone: number;
            /**
             * Format: int32
             * @description 지문 수(콘텐츠가 아직 없으면 0)
             */
            passagesTotal: number;
            /** @enum {string} */
            status: "not_started" | "in_progress" | "completed";
        };
        LessonWordsResponse: {
            items: components["schemas"]["WordItem"][];
            /**
             * Format: int32
             * @description 회차 단어 수(실제 35~106, 없으면 0)
             */
            total: number;
        };
        LevelInfo: {
            /** @example L2 */
            code: string;
            /**
             * @description #RRGGBB
             * @example #1F7A4F
             */
            colorHex: string;
            /** @example 그린 */
            nameKo: string;
        };
        LicenseBookRef: {
            code: string;
            /** @description 예: Book 1 */
            label: string;
            /** @description 겨울·봄·여름·가을(블랙은 새봄) */
            season: string;
        };
        LicenseItem: {
            book: components["schemas"]["LicenseBookRef"];
            /**
             * Format: int32
             * @description active일 때 종료일 − 오늘 + 1(마지막 날 1). 그 밖·적용 안 하는 학원은 null
             */
            daysLeft: number | null;
            /** Format: date */
            endDate: string;
            /**
             * Format: int32
             * @description 학생 수 한도
             */
            seats: number;
            /** Format: date */
            startDate: string;
            /**
             * @description 학원 날짜 기준. licenseEnforced가 false인 학원은 늘 active
             * @enum {string}
             */
            status: "before_start" | "active" | "expired";
            /**
             * Format: int32
             * @description 그 권 진행 중 반에 지금 소속된 서로 다른 학생 수(등록·이동 409와 같은 숫자). 한도를 낮추면 seats보다 클 수 있다
             */
            usedSeats: number;
        };
        LicenseListResponse: {
            /** @description 사용권 줄이 있는 권만, 레벨·권 순 */
            items: components["schemas"]["AcademyLicenseItem"][];
            /** @description 교재 사용권 적용 여부. false = 직영(모든 권 무제한) */
            licenseEnforced: boolean;
            /**
             * Format: date
             * @description 학원 타임존의 오늘
             */
            today: string;
        };
        LicenseSetRequest: {
            /**
             * Format: date
             * @description 시작일과 같거나 뒤
             */
            endDate: string;
            /**
             * Format: int32
             * @description 학생 수 한도(산 교재 부수) 0~10000
             */
            seats: number;
            /** Format: date */
            startDate: string;
        };
        LoginAlert: {
            /**
             * Format: int32
             * @description 최근 1시간 실패 수
             */
            failures: number;
            /**
             * Format: date-time
             * @description 세기 시작한 시각(UTC)
             */
            since: string;
        };
        MatrixCell: {
            /**
             * Format: date-time
             * @description 완료 시각(UTC), 미완료면 null
             */
            completedAt: string | null;
            /** @description 밀린 수업인가(ADR-24, 빨간 테두리) */
            overdue: boolean;
            /**
             * Format: int32
             * @description 완료한 필수 트랙 수
             */
            requiredDone: number;
            /**
             * Format: int32
             * @description 필수 트랙 수
             */
            requiredTotal: number;
            /** @enum {string} */
            status: "not_started" | "in_progress" | "completed";
        };
        MatrixClass: {
            /** Format: int64 */
            id: number;
            level: components["schemas"]["TeacherClassLevel"];
            name: string;
        };
        MatrixLesson: {
            /** @example L2-B1-05 */
            code: string;
            /**
             * @description 교재 묶음 이름(시즌 이름 + 묶음 번호). 학생 회차 목록의 groups[].label·홈의 today.groupLabel과 같은 값
             * @example 겨울 1
             */
            groupLabel: string;
            /**
             * Format: int32
             * @description 교재 묶음 번호(8회차씩 1~3, 블랙 1~4). 회차에 붙은 값이라 seq·조회 범위와 무관 — 24회차 권에서 시작 회차 17인 반은 모든 열이 3. 학생 회차 목록의 groups[].module과 같은 값
             * @example 1
             */
            module: number;
            /**
             * Format: int32
             * @description 권 안 진도표 순서(블랙 1~28, 그 밖 1~24). 화면의 회차 번호는 code 끝
             */
            number: number;
            /** @example Reading Day 5 */
            title: string;
        };
        MatrixResponse: {
            /** @description 학생 id(문자열) → 회차 코드 → 칸. 열린 회차(opened)는 현재 학생마다 칸이 항상 있다(안 들었어도 not_started 칸 — 밀림 표시 overdue를 싣는다). 열리지 않은 회차는 칸이 없다(수업 전) */
            cells: {
                [key: string]: {
                    [key: string]: components["schemas"]["MatrixCell"];
                };
            };
            class: components["schemas"]["MatrixClass"];
            /** @description 요청 범위의 실제 수업(휴강 제외), seq 순 */
            sessions: components["schemas"]["MatrixSession"][];
            /** @description 현재 소속 학생(이름 순) */
            students: components["schemas"]["MatrixStudent"][];
        };
        MatrixSession: {
            /** @description 오늘 회차인가 */
            isCurrent: boolean;
            /** @description 열 머리글은 code 끝(07 → 7회, S1 → 보충 1). number는 정렬용 */
            lesson: components["schemas"]["MatrixLesson"];
            /** @description 회차가 열렸는가(학원 날짜·allowFutureLessons 포함 — 학생 화면과 같은 규칙). false면 '수업 전' */
            opened: boolean;
            /** Format: date */
            scheduledDate: string;
            /**
             * Format: int32
             * @description 진도표 행 번호(휴강 행도 번호를 차지한다)
             */
            seq: number;
            /**
             * @description done = 이 회차 수업 날짜가 오늘(학원 날짜) 이전(응답 때 계산, 진도표 4.5와 같은 기준). 휴강 행만 남은 회차는 열이 없다
             * @enum {string}
             */
            status: "scheduled" | "done";
        };
        MatrixStudent: {
            grade: string | null;
            /** Format: int64 */
            id: number;
            name: string;
            school: string | null;
        };
        MeResponse: {
            /** @description 운영자(superadmin)는 null — 학원에 속하지 않는다 */
            academy: components["schemas"]["AcademyRef"] | null;
            /** Format: int64 */
            id: number;
            name: string;
            /** @description 미리보기 학생(교사가 반 화면에서 학생 화면으로 들어온 세션)이면 true. role은 student 그대로. refresh가 실패하면 개인 코드 입력이 아니라 교사 로그인으로 보낸다 */
            preview: boolean;
            /** @enum {string} */
            role: "student" | "teacher" | "admin" | "superadmin";
        };
        PersonalCodeCardItem: {
            /** Format: int64 */
            id: number;
            name: string;
            /**
             * @description 숫자 4자리(0으로 시작 가능). null = 다시 볼 수 없음(이 기능 전에 발급된 뒤 아직 옮기지 않았거나 저장값이 맞지 않음) — 카드에서 빼고 그 학생만 한 명 재발급
             * @example 0482
             */
            personalCode: string | null;
        };
        PersonalCodeCardsResponse: {
            items: components["schemas"]["PersonalCodeCardItem"][];
        };
        PersonalCodeItem: {
            /** Format: int64 */
            id: number;
            name: string;
            /**
             * @description 숫자 4자리(0으로 시작 가능)
             * @example 0482
             */
            personalCode: string;
        };
        PersonalCodeRegenerateRequest: {
            /**
             * @description 지정할 새 개인 코드: 숫자 4자리 문자열, 0으로 시작 가능. 없거나 빈 문자열이면 서버가 무작위로 발급. 학원에서 이미 쓰는 번호(그 학생의 지금 번호 포함)는 409 PERSONAL_CODE_TAKEN
             * @example 0423
             */
            personalCode?: string;
        };
        PersonalCodeResponse: {
            name: string;
            /**
             * @description 숫자 4자리(0으로 시작 가능)
             * @example 0482
             */
            personalCode: string;
            /** Format: int64 */
            studentId: number;
        };
        PersonalCodesRegenerateRequest: {
            /** @description 그 반의 학생 id 1~50개 */
            studentIds: number[];
        };
        PersonalCodesResponse: {
            items: components["schemas"]["PersonalCodeItem"][];
        };
        PreviewEnterClass: {
            /** Format: int64 */
            id: number;
            name: string;
        };
        PreviewEnterResponse: {
            class: components["schemas"]["PreviewEnterClass"];
            user: components["schemas"]["PreviewEnterUser"];
        };
        PreviewEnterUser: {
            /**
             * Format: int64
             * @description 미리보기 학생 id
             */
            id: number;
            name: string;
            /** @enum {string} */
            role: "student";
        };
        /** @description RFC 9457 Problem Details + 확장 code·requestId */
        Problem: {
            /** @description 분기용 오류 code(예: VALIDATION, INVALID_CREDENTIALS) */
            code: string;
            /** @description 사용자에게 보여 줄 설명(한국어) */
            detail?: string;
            /** @description 400 VALIDATION일 때만. 칸별 오류 */
            errors?: {
                /** @description 문제 칸 이름. JSON 문법 오류는 body */
                field: string;
                /** @description 사용자에게 보여 줄 한국어 문구 */
                message: string;
            }[];
            /** @description 요청 경로 */
            instance?: string;
            /** @description 응답 헤더 X-Request-Id와 같은 값. 로그 대조용 */
            requestId: string;
            /**
             * Format: int32
             * @description HTTP 상태
             */
            status: number;
            /** @description 사용자에게 보여 줄 제목(한국어) */
            title: string;
            /** @description /problems/{code 소문자-하이픈} */
            type?: string;
            /**
             * Format: date-time
             * @description 423 LOCKED일 때만. 잠금 해제 시각(UTC)
             */
            until?: string;
        };
        RosterImportCheckResponse: {
            /** @description 고쳐야 만들 수 있는 것. 비면 만들 수 있음 */
            errors: components["schemas"]["RosterImportIssue"][];
            /** @description 만들 수는 있지만 확인할 것 */
            warnings: components["schemas"]["RosterImportIssue"][];
        };
        /** @description 반 항목 하나: 기존 반 id 또는 새 반, 그리고 학생 */
        RosterImportClassItem: {
            /**
             * Format: int64
             * @description 학생을 넣을 기존 반 id. newClass와 둘 중 하나만
             */
            existingClassId?: number;
            /** @description 새로 만들 반(5.1 반 만들기와 같은 칸). existingClassId와 둘 중 하나만 */
            newClass?: components["schemas"]["ClassCreateRequest"];
            /** @description 1~50명. 새 학생으로 만든다(기존 학생을 찾아 옮기지 않음) */
            students: components["schemas"]["RosterImportStudentItem"][];
        };
        /** @description 검사 오류 또는 경고 하나 */
        RosterImportIssue: {
            /** @description 오류: VALIDATION · NOT_FOUND · CLASS_NOT_ACTIVE · LICENSE_INACTIVE · LICENSE_SEATS_FULL (만들기가 실패할 때와 같은 code). 경고: SAME_NAME_STUDENT · SAME_NAME_CLASS */
            code: string;
            /**
             * @description 요청 안 위치: classes · classes[1] · classes[1].newClass.bookCode · classes[1].students[3].name
             * @example classes[1].students[3].name
             */
            field: string;
            /** @description 화면에 그대로 보일 문구 */
            message: string;
        };
        RosterImportRequest: {
            /** @description 반 항목 1~30개, 요청 순서대로 만든다 */
            classes: components["schemas"]["RosterImportClassItem"][];
        };
        RosterImportResponse: {
            /** @description 요청 순서 */
            classes: components["schemas"]["RosterImportedClass"][];
            /**
             * Format: int32
             * @description 이번에 만든 반 수
             */
            createdClasses: number;
            /**
             * Format: int32
             * @description 이번에 만든 학생 수
             */
            createdStudents: number;
        };
        RosterImportStudentItem: {
            /** @description 10자 이하(예: 중1) */
            grade?: string;
            /** @description 1~30자 */
            name: string;
            /** @description 50자 이하 */
            school?: string;
        };
        RosterImportedClass: {
            /** @description 반 가입 코드(카드 인쇄용) */
            accessCode: string;
            /** Format: int64 */
            classId: number;
            /** @description true = 이번에 만든 반, false = 기존 반 */
            created: boolean;
            level: components["schemas"]["ClassLevel"];
            /** @example L2 */
            levelCode: string;
            name: string;
            /** @description 5.1 반 응답의 season과 같음 */
            season: string;
            /** @description 이번에 만든 학생, 요청 순서 */
            students: components["schemas"]["PersonalCodeItem"][];
        };
        SelfMarksRequest: {
            /** @description 틀린 문항 번호. 빈 배열 = 전부 맞음. 순서는 상관없음, 그 제출에 없는 번호·중복은 400 VALIDATION(wrongNos) */
            wrongNos: number[];
        };
        SelfMarksResponse: {
            /**
             * Format: int32
             * @description 맞은 문항 수 = total − 틀린 번호 수
             */
            score: number;
            /**
             * Format: int32
             * @description 그 제출의 문항 수
             */
            total: number;
        };
        SessionCancelRequest: {
            /** @description 메모 100자 이하. 보내지 않으면 원래 메모 그대로, 빈 문자열이면 메모 없음 */
            note?: string;
            /** @description 뒤 수업을 밀지 여부 */
            shiftFollowing: boolean;
        };
        SessionItem: {
            lesson: components["schemas"]["TeacherLessonRef"];
            note: string | null;
            /** Format: date */
            scheduledDate: string;
            /**
             * Format: int32
             * @description 진도표 행 번호(휴강 행도 하나 차지 — 24를 넘을 수 있음)
             */
            seq: number;
            /**
             * @description done = 수업 날짜가 오늘(학원 날짜) 이전이고 휴강이 아님(응답 때 계산, 오늘 수업은 scheduled). cancelled = 휴강
             * @enum {string}
             */
            status: "scheduled" | "done" | "cancelled";
        };
        SessionListResponse: {
            /** @description seq 순 */
            items: components["schemas"]["SessionItem"][];
        };
        SessionUpdateRequest: {
            /** @description 메모 100자 이하. 빈 문자열이면 지움 */
            note?: string;
            /**
             * Format: date
             * @description 새 수업일(학원 날짜). 지금 날짜와 같으면 날짜 변경 아님
             */
            scheduledDate?: string;
            /** @description true면 뒤 수업들을 새 날짜의 다음 수업일(수업 요일, 휴강 날짜 제외)부터 차례로 다시 놓는다. 날짜 변경이 없으면 무시. 기본 false */
            shiftFollowing?: boolean;
        };
        StaffLoginRequest: {
            /**
             * @description 영문·숫자·.·_·- 3~30자. 대소문자 구분 없음, 앞뒤 공백은 서버가 정리
             * @example teacher01
             */
            loginId: string;
            /** @description 8~72자 */
            password: string;
        };
        StaffLoginResponse: {
            user: components["schemas"]["StaffUserInfo"];
        };
        StaffUserInfo: {
            /**
             * Format: int64
             * @description 운영자(superadmin)는 null — 학원에 속하지 않는다
             */
            academyId: number | null;
            /** Format: int64 */
            id: number;
            name: string;
            /** @enum {string} */
            role: "teacher" | "admin" | "superadmin";
        };
        StudentClassBook: {
            /** @example L2-B1 */
            code: string;
            /**
             * @description 머리글 표시 이름
             * @example Book 1
             */
            label: string;
            /** @enum {string} */
            season: "겨울" | "봄" | "여름" | "가을" | "새봄";
        };
        StudentClassInfo: {
            book: components["schemas"]["StudentClassBook"];
            /** Format: int64 */
            id: number;
            level: components["schemas"]["StudentClassLevel"];
            /**
             * @description 그 반 권의 사용 상태(ADR 0031). before_start = 사용 시작 전, expired = 사용 기간이 끝났거나 사용권 없음. active가 아니면 그 반 회차를 열 때 403 LICENSE_INACTIVE. 사용권을 적용하지 않는 학원은 항상 active
             * @enum {string}
             */
            licenseStatus: "before_start" | "active" | "expired";
            /** @example 겨울 그린 A반 */
            name: string;
        };
        StudentClassLevel: {
            /** @example L2 */
            code: string;
            /** @example #1F7A4F */
            colorHex: string;
            /** @example 그린 */
            nameKo: string;
        };
        StudentCreateItem: {
            /** @description 10자 이하(예: 중1) */
            grade?: string;
            /** @description 1~30자 */
            name: string;
            /**
             * @description 지정할 개인 코드(ADR 0050): 숫자 4자리 문자열, 0으로 시작 가능. 없거나 빈 문자열이면 서버가 무작위로 발급. 같은 요청 안 중복은 400, 학원에서 이미 쓰면 409 PERSONAL_CODE_TAKEN
             * @example 0423
             */
            personalCode?: string;
            /** @description 50자 이하 */
            school?: string;
        };
        StudentCreateRequest: {
            /** @description 1~50명 */
            students: components["schemas"]["StudentCreateItem"][];
        };
        StudentCreatedResponse: {
            created: components["schemas"]["PersonalCodeItem"][];
        };
        StudentDetailLesson: {
            /** @example L2-B1-05 */
            code: string;
            /** @description 지문별 요약(목소리를 섞어 들은 것까지 합침). 회차의 모든 지문, 번호 오름차순. 안 들은 지문은 0·false */
            passages: components["schemas"]["TeacherPassageSummary"][];
            /** Format: int32 */
            requiredDone: number;
            /** Format: int32 */
            requiredTotal: number;
            /** @enum {string} */
            status: "not_started" | "in_progress" | "completed";
            /** @example Reading Day 5 */
            title: string;
            /** @description 지문 트랙(목소리별) */
            tracks: components["schemas"]["StudentDetailTrack"][];
            words: components["schemas"]["StudentDetailWords"];
        };
        StudentDetailResponse: {
            /** @description 그 반에서 열린 회차(seq 오름차순) */
            lessons: components["schemas"]["StudentDetailLesson"][];
            student: components["schemas"]["StudentDetailStudent"];
        };
        StudentDetailStudent: {
            grade: string | null;
            /** Format: int64 */
            id: number;
            /**
             * Format: date-time
             * @description 마지막 로그인(UTC), 없으면 null
             */
            lastLoginAt: string | null;
            name: string;
            school: string | null;
        };
        StudentDetailTrack: {
            completed: boolean;
            /**
             * Format: double
             * @description 들은 비율 0~1
             */
            coverage: number;
            /**
             * Format: int32
             * @description 트랙 길이 ms
             */
            durationMs: number;
            /** @enum {string} */
            kind: "passage";
            /**
             * Format: date-time
             * @description 마지막 재생(UTC), 안 들었으면 null
             */
            lastPlayedAt: string | null;
            /**
             * Format: int32
             * @description 지문 번호 1~6
             */
            passageNo: number;
            /** @description 회차 완료에 필요한 트랙인가 */
            required: boolean;
            /** Format: int32 */
            sessionCount: number;
            /**
             * Format: int64
             * @description 반복 포함 총 재생 ms
             */
            totalPlayMs: number;
            /**
             * @description 목소리: us_w 미국 여 · us_m 미국 남 · uk_w 영국 여 · uk_m 영국 남
             * @example us_w
             * @enum {string}
             */
            variant: "us_w" | "us_m" | "uk_w" | "uk_m";
        };
        StudentDetailWords: {
            /**
             * Format: int32
             * @description 카드 본 수(누적 최고). 기록 없으면 0
             */
            cardsViewed: number;
            /** Format: int32 */
            memKnown: number;
            /** Format: int32 */
            recallBest: number;
            /** Format: int32 */
            spellBest: number;
            /**
             * Format: int32
             * @description 회차 단어 수(어휘책 + 추가 어휘). 없으면 0
             */
            total: number;
        };
        StudentHomeLessonRef: {
            code: string;
            title: string;
        };
        StudentHomeNext: {
            lesson: components["schemas"]["StudentHomeLessonRef"];
            /** Format: date */
            scheduledDate: string;
            /** Format: int32 */
            seq: number;
        };
        StudentHomeOtherClass: {
            /** Format: int64 */
            id: number;
            name: string;
        };
        StudentHomeOverdue: {
            /**
             * @description not_started 미참여 · stopped 멈춤
             * @enum {string}
             */
            kind: "not_started" | "stopped";
            lesson: components["schemas"]["StudentHomeLessonRef"];
            progress: components["schemas"]["LessonProgressView"];
            /** Format: date */
            scheduledDate: string;
            /** Format: int32 */
            seq: number;
        };
        StudentHomePassageTitle: {
            /** Format: int32 */
            no: number;
            title: string;
        };
        StudentHomeResponse: {
            class: components["schemas"]["StudentClassInfo"];
            /** @description 수업일이 오늘 뒤인 가장 이른 회차. 종강 뒤면 null */
            next: components["schemas"]["StudentHomeNext"] | null;
            otherClasses: components["schemas"]["StudentHomeOtherClass"][];
            /** @description 밀린 수업(ADR-24), 오래된 순. 없으면 빈 배열 */
            overdue: components["schemas"]["StudentHomeOverdue"][];
            stats: components["schemas"]["StudentHomeStats"];
            /** @description 수업일이 지난 회차 중 가장 늦은 것. 개강 전이면 null */
            today: components["schemas"]["StudentHomeToday"] | null;
            /** @description 오늘 회차의 단어. 오늘 회차가 없으면 null */
            words: components["schemas"]["StudentHomeWords"] | null;
        };
        StudentHomeStats: {
            /** Format: int32 */
            completedLessons: number;
            /**
             * Format: int32
             * @description overdue 배열 길이와 같다
             */
            overdueLessons: number;
            /**
             * Format: int32
             * @description 진도표 회차 수
             */
            totalLessons: number;
        };
        StudentHomeToday: {
            /**
             * @description 시즌 이름 + 묶음 번호
             * @example 겨울 1
             */
            groupLabel: string;
            lesson: components["schemas"]["StudentHomeTodayLesson"];
            progress: components["schemas"]["LessonProgressView"];
            /** Format: date */
            scheduledDate: string;
            /** Format: int32 */
            seq: number;
        };
        StudentHomeTodayLesson: {
            /** @example L2-B1-05 */
            code: string;
            /** Format: int32 */
            number: number;
            passages: components["schemas"]["StudentHomePassageTitle"][];
            title: string;
            /** @enum {string} */
            type: "regular" | "module_review" | "integrated" | "supplement";
        };
        StudentHomeWords: {
            lessonCode: string;
            /**
             * Format: int32
             * @description 암기 모드 '알아요' 최고 수
             */
            memKnown: number;
            /**
             * Format: int32
             * @description 회차 단어 수
             */
            total: number;
        };
        StudentListResponse: {
            items: components["schemas"]["StudentResponse"][];
            /** Format: int32 */
            total: number;
        };
        StudentLoginRequest: {
            /**
             * @description 가입 코드(영숫자 8자). 소문자·앞뒤 공백은 서버가 정리한다
             * @example G7KM2XP4
             */
            code: string;
            /**
             * @description 개인 코드. 문자열 숫자 4자리, 0으로 시작할 수 있다
             * @example 0423
             */
            personalCode: string;
        };
        StudentLoginResponse: {
            class: components["schemas"]["ClassRef"];
            user: components["schemas"]["UserInfo"];
        };
        StudentMoveRequest: {
            /**
             * Format: int64
             * @description 같은 학원의 반
             */
            toClassId: number;
        };
        StudentResponse: {
            /**
             * Format: date-time
             * @description 개인 코드 발급 시각(UTC). 코드가 없으면 null
             */
            codeIssuedAt: string | null;
            grade: string | null;
            /** Format: int64 */
            id: number;
            /**
             * Format: date-time
             * @description 마지막 로그인(UTC). 한 번도 없으면 null
             */
            lastLoginAt: string | null;
            name: string;
            school: string | null;
            /**
             * @description inactive = 퇴원(기록은 남음)
             * @enum {string}
             */
            status: "active" | "inactive";
        };
        StudentSearchClass: {
            /** Format: int64 */
            id: number;
            name: string;
        };
        StudentSearchItem: {
            /** @description 지금 반. 없으면(퇴원) null */
            class: components["schemas"]["StudentSearchClass"] | null;
            grade: string | null;
            /** Format: int64 */
            id: number;
            name: string;
            school: string | null;
            /** @enum {string} */
            status: "active" | "inactive";
        };
        StudentSearchRequest: {
            /** @description 이름 일부, 1~30자 */
            name: string;
        };
        StudentSearchResponse: {
            items: components["schemas"]["StudentSearchItem"][];
        };
        StudentSettingsPatch: {
            /**
             * @description 고른 지문 목소리. 보내지 않으면 그대로 두고, null이면 비운다
             * @enum {string|null}
             */
            voice?: "us_w" | "us_m" | "uk_w" | "uk_m" | null;
        };
        StudentSettingsResponse: {
            /**
             * @description 고른 지문 목소리. null = 고른 적 없음(기본 목소리는 화면이 정한다)
             * @enum {string|null}
             */
            voice: "us_w" | "us_m" | "uk_w" | "uk_m" | null;
        };
        StudentUpdateRequest: {
            /** @description 10자 이하. 빈 문자열이면 지움 */
            grade?: string;
            /** @description 1~30자 */
            name?: string;
            /** @description 50자 이하. 빈 문자열이면 지움 */
            school?: string;
            /**
             * @description inactive = 퇴원(기록 보존, 로그인 불가)
             * @enum {string}
             */
            status?: "active" | "inactive";
        };
        TalkConfigResponse: {
            /** @description 구독이 있는가. false면 잠금 화면(나머지 칸은 그대로, lessonWords는 빈 배열). 세션 생성은 403 SUBSCRIPTION_REQUIRED */
            entitled: boolean;
            /** @description 오늘 회차 단어 전부(교재 순서, 숙어 포함). 캐릭터가 대화에 쓰도록 지시받은 단어와 같은 목록. 오늘 회차가 없거나(개강 전) 단어가 없거나 entitled가 false면 빈 배열 */
            lessonWords: components["schemas"]["TalkLessonWord"][];
            /**
             * @description 학생 반의 레벨
             * @enum {string}
             */
            level: "mint" | "green" | "blue" | "navy" | "black";
            /**
             * Format: int32
             * @description 한 세션의 시간 제한(초). 이 시간에 마무리 신호를 보내고 연결을 끊는다
             * @example 180
             */
            maxSeconds: number;
            /**
             * Format: int32
             * @description 오늘(학원 날짜) 남은 횟수 0~3. 발급에 실패한 세션·연결 전에 떠난 0초 세션은 세지 않는다
             * @example 2
             */
            remainingToday: number;
            /** @description 주제 카드(순서대로) */
            topics: components["schemas"]["TalkTopic"][];
        };
        TalkCorrection: {
            /** @description 더 자연스러운 문장 */
            better: string;
            /** @description 한국어 해요체 한 줄 설명 */
            note: string;
            /** @description 학생이 말한 문장 그대로 */
            said: string;
        };
        TalkLessonWord: {
            /** @example cheerful */
            english: string;
            /** @example 쾌활한 */
            korean: string;
        };
        TalkRealtime: {
            /** @description 임시 키(ek_…). 브라우저가 SDP 교환에 Bearer로 쓴다. 저장·로그 금지 */
            clientSecret: string;
            /** @description 시간이 다 됐을 때 연결된 세션에 시스템 메시지로 넣을 문장(문구를 바꾸지 않고 그대로). 넣은 뒤 응답을 시작시키면 캐릭터가 인사하고 끝낸다 */
            closingInstruction: string;
            /**
             * Format: date-time
             * @description 임시 키 만료 시각(UTC). 이 전에 연결을 시작해야 한다. 시작한 대화는 만료 뒤에도 이어진다
             */
            expiresAt: string;
            /**
             * @description 연결할 모델 이름
             * @example gpt-realtime-2.1-mini
             */
            model: string;
        };
        TalkSessionCreateRequest: {
            /**
             * @description 클라이언트가 만든 UUID(소문자). 같은 값으로 다시 보내면 새로 만들지 않고 그 세션을 200으로
             * @example 0b9e1c2d-3f4a-4b5c-8d6e-7f8091a2b3c4
             */
            clientSessionId: string;
            /**
             * @description 주제 카드 code
             * @enum {string}
             */
            topic: "lesson" | "day" | "likes";
        };
        TalkSessionCreatedResponse: {
            /**
             * Format: int64
             * @description 세션 id(종료·조회에 쓴다)
             */
            id: number;
            /**
             * Format: int32
             * @description 이 세션의 시간 제한(초)
             * @example 180
             */
            maxSeconds: number;
            /** @description 모델 연결 정보. 새 세션과 만든 지 60초 안의 재전송에만 있고, 그 밖(끝난 세션·60초 지난 created 재전송)은 null(새 clientSessionId로 다시 시작) */
            realtime: components["schemas"]["TalkRealtime"] | null;
            /**
             * @description 세션 상태. 새 세션은 created. 이미 끝난 세션의 clientSessionId를 다시 보내면 그 상태 그대로
             * @enum {string}
             */
            status: "created" | "ended" | "expired" | "failed";
        };
        TalkSessionEndRequest: {
            /**
             * Format: int32
             * @description 실제 대화 시간(초). 그 세션의 maxSeconds를 넘으면 서버가 잘라 저장
             * @example 168
             */
            durationSec: number;
            /**
             * @description 끝난 이유
             * @enum {string}
             */
            endReason: "user" | "timeout" | "left" | "disconnected";
            /** @description 대화 글자 기록(순서대로). 서버는 공백만 있는 줄을 버리고 앞에서부터 200줄, 한 줄 500자까지 저장 */
            turns: components["schemas"]["TalkTurn"][];
            /** @description 모델이 이벤트로 알려준 사용량을 합한 값 그대로(모양은 서비스에 따름). JSON 객체만, 16KB까지. 없으면 생략 */
            usage?: {
                [key: string]: unknown;
            } | null;
        };
        TalkSessionResultResponse: {
            /**
             * Format: int32
             * @description 저장된 대화 시간(초, maxSeconds로 자른 값). 종료 전이면 null
             */
            durationSec: number | null;
            /** Format: int64 */
            id: number;
            /** @enum {string} */
            status: "created" | "ended" | "expired" | "failed";
            /**
             * Format: int32
             * @description 학생이 말한 줄 수(자른 뒤). 종료 전이면 null
             */
            studentTurnCount: number | null;
            /** @description 대화 요약. 종료 전·요약 실패·요약 중(종료 직후 조회)·학생이 말한 줄이 없으면 null */
            summary: components["schemas"]["TalkSummary"] | null;
        };
        TalkStudentClassRef: {
            /** Format: int64 */
            id: number;
            name: string;
        };
        TalkStudentItem: {
            /** @description 지금 반(여러 반이면 id가 가장 작은 반). 반 이동 중이라 반이 없으면 null — 켜 둘 수는 있지만 반이 생겨야 쓸 수 있다 */
            class: components["schemas"]["TalkStudentClassRef"] | null;
            /** Format: int64 */
            id: number;
            name: string;
            /** @description 운영자 허용. 학원 스위치(features.talk)가 꺼져 있으면 true여도 학생은 쓸 수 없다 */
            talkEnabled: boolean;
        };
        TalkStudentListResponse: {
            items: components["schemas"]["TalkStudentItem"][];
        };
        TalkStudentsSetRequest: {
            enabled: boolean;
            /** @description 1~500명. 같은 id는 한 번으로. 그 학원 재원생이 아닌 id가 하나라도 있으면 404이고 아무것도 바뀌지 않는다 */
            studentIds: number[];
        };
        TalkSummary: {
            /** @description 고쳐볼 문장 0~3개. said는 학생이 실제로 말한 문장(학생 줄이 2개 미만이면 빈 배열) */
            corrections: components["schemas"]["TalkCorrection"][];
            /** @description 잘 쓴 표현 0~2개(학생이 실제로 쓴 표현만) */
            goodExpressions: string[];
        };
        TalkTopic: {
            /** @enum {string} */
            code: "lesson" | "day" | "likes";
            /** @example 오늘 하루 */
            title: string;
        };
        TalkTurn: {
            /** @enum {string} */
            role: "student" | "character";
            /** @example I go to school and play soccer. */
            text: string;
        };
        TeacherClassBook: {
            /** @example L2-B1 */
            code: string;
            /** @example Book 1 */
            label: string;
            /** @enum {string} */
            season: "겨울" | "봄" | "여름" | "가을" | "새봄";
        };
        TeacherClassCurrent: {
            /**
             * Format: int32
             * @description 오늘 회차 완료 학생 수
             */
            completed: number;
            /**
             * Format: int32
             * @description 진행 중 학생 수
             */
            inProgress: number;
            lesson: components["schemas"]["TeacherLessonRef"];
            /**
             * Format: int32
             * @description 시작 안 한 학생 수
             */
            notStarted: number;
            /** Format: date */
            scheduledDate: string;
            /**
             * Format: int32
             * @description 진도표 행 번호
             */
            seq: number;
        };
        TeacherClassItem: {
            /**
             * @description 반 가입 코드(영숫자 8자). 입장 링크·QR용. 관리자가 재발급하면 바뀌고 예전 코드로는 들어올 수 없다
             * @example G7KM2XP4
             */
            accessCode: string;
            book: components["schemas"]["TeacherClassBook"];
            /** @description 오늘 회차. 개강 전이면 null */
            current: components["schemas"]["TeacherClassCurrent"] | null;
            /** Format: int64 */
            id: number;
            level: components["schemas"]["TeacherClassLevel"];
            /** @description 반 전체 개인 코드 실패가 1시간 20회를 넘으면, 아니면 null */
            loginAlert: components["schemas"]["LoginAlert"] | null;
            name: string;
            /** @description 다음 수업. 진도표가 끝났으면 null */
            next: components["schemas"]["TeacherClassNext"] | null;
            /**
             * Format: int32
             * @description 밀린 수업이 하나라도 있는 학생 수(ADR-24)
             */
            overdueStudents: number;
            /**
             * Format: int32
             * @description 현재 소속 학생 수
             */
            studentCount: number;
        };
        TeacherClassLevel: {
            /** @example L2 */
            code: string;
            /** @example #1F7A4F */
            colorHex: string;
            /** @example 그린 */
            nameKo: string;
        };
        TeacherClassListResponse: {
            items: components["schemas"]["TeacherClassItem"][];
        };
        TeacherClassNext: {
            /** Format: date */
            scheduledDate: string;
            /** Format: int32 */
            seq: number;
        };
        TeacherCreateRequest: {
            /** @description 담당 반 id. 없으면 빈 배열 */
            classIds: number[];
            /** @description 영문·숫자·.·_·- 3~30자. 대소문자 구분 없음(소문자로 저장), 전체 학원에서 고유 */
            loginId: string;
            /** @description 1~30자 */
            name: string;
            /** @description 8자 이상, 72바이트 이하 */
            password: string;
            /** @enum {string} */
            role: "teacher" | "admin";
        };
        TeacherLessonDetailResponse: {
            lesson: components["schemas"]["TeacherLessonInfo"];
            /** @description 현재 소속 학생(이름 순) */
            rows: components["schemas"]["TeacherLessonRow"][];
            /** @description 지문 트랙(목소리별, required로 구분) */
            tracks: components["schemas"]["TeacherLessonTrack"][];
        };
        TeacherLessonInfo: {
            /** @example L2-B1-05 */
            code: string;
            /**
             * Format: date
             * @description 그 반 진도표의 수업일. 휴강만 있으면 null
             */
            scheduledDate: string | null;
            /** @example Reading Day 5 */
            title: string;
        };
        TeacherLessonRef: {
            /** @example L2-B1-05 */
            code: string;
            /**
             * @description 교재 묶음 이름(시즌 이름 + 묶음 번호). 학생 회차 목록의 groups[].label·홈의 today.groupLabel과 같은 값
             * @example 겨울 1
             */
            groupLabel: string;
            /**
             * Format: int32
             * @description 교재 묶음 번호(8회차씩 1~3, 블랙 1~4). 회차에 붙은 값이라 진도표 seq와 무관 — 휴강 후 밀기로 행이 밀려도 그대로. 학생 회차 목록의 groups[].module과 같은 값
             * @example 1
             */
            module: number;
            /** @example Reading Day 5 */
            title: string;
        };
        TeacherLessonRow: {
            /** @description 트랙 id(문자열) → 결과. 없으면 안 들음 */
            byTrack: {
                [key: string]: components["schemas"]["TeacherLessonTrackResult"];
            };
            /** @description 지문별 요약(목소리를 섞어 들은 것까지 합침). 회차의 모든 지문, 번호 오름차순. 안 들은 지문은 0·false */
            passages: components["schemas"]["TeacherPassageSummary"][];
            /** @enum {string} */
            status: "not_started" | "in_progress" | "completed";
            student: components["schemas"]["TeacherLessonStudent"];
        };
        TeacherLessonStudent: {
            /** Format: int64 */
            id: number;
            name: string;
        };
        TeacherLessonTrack: {
            /** @enum {string} */
            kind: "passage";
            /** Format: int32 */
            passageNo: number;
            required: boolean;
            /** Format: int64 */
            trackId: number;
            /**
             * @description 목소리: us_w 미국 여 · us_m 미국 남 · uk_w 영국 여 · uk_m 영국 남
             * @example us_w
             * @enum {string}
             */
            variant: "us_w" | "us_m" | "uk_w" | "uk_m";
        };
        TeacherLessonTrackResult: {
            completed: boolean;
            /**
             * Format: double
             * @description 들은 비율 0~1
             */
            coverage: number;
        };
        TeacherListResponse: {
            items: components["schemas"]["TeacherResponse"][];
            /** Format: int32 */
            total: number;
        };
        TeacherOption: {
            /** Format: int64 */
            id: number;
            name: string;
        };
        TeacherOptionsResponse: {
            items: components["schemas"]["TeacherOption"][];
        };
        TeacherPassageSummary: {
            /** @description 지문 완료 — 목소리 하나를 기준 이상 들었거나 합친 청취율이 기준 이상. 한 번 되면 유지 */
            completed: boolean;
            /**
             * Format: double
             * @description 지문 청취율 0~1 — 여러 목소리로 들은 구간을 합친 청취율과 목소리 하나의 최댓값 중 큰 쪽. 안 들었으면 0
             */
            coverage: number;
            /**
             * Format: int32
             * @description 지문 번호(회차 안 순서, 1부터). 청취 기록의 기준이라 바뀌지 않는다
             */
            no: number;
            /**
             * @description 지문 제목 — 학생 회차 상세(2.3)의 지문 제목과 같다. `교재 n번` 형식이면 n이 교재 문항 번호이고 지문 번호와 다를 수 있다
             * @example 교재 3번
             */
            title: string;
        };
        TeacherPersonalCodeCardItem: {
            /** Format: int64 */
            id: number;
            name: string;
            /**
             * @description 숫자 4자리(0으로 시작 가능). null = 다시 볼 수 없음 — 카드에서 빼고 그 학생만 한 명 재발급
             * @example 0482
             */
            personalCode: string | null;
        };
        TeacherPersonalCodeCardsResponse: {
            items: components["schemas"]["TeacherPersonalCodeCardItem"][];
        };
        TeacherResponse: {
            /** @description 담당 반 id(반 목록과 같은 정한 순서) */
            classIds: number[];
            /** Format: int64 */
            id: number;
            /**
             * Format: date-time
             * @description 한 번도 로그인하지 않았으면 null(UTC)
             */
            lastLoginAt: string | null;
            /** @description 로그인 수단이 없으면 null */
            loginId: string | null;
            name: string;
            /** @enum {string} */
            role: "teacher" | "admin";
            /** @enum {string} */
            status: "active" | "inactive";
        };
        TeacherUpdateRequest: {
            /** @description 담당 반 id 전체(교체). 빈 배열이면 모두 해제 */
            classIds?: number[];
            /** @description 1~30자 */
            name?: string;
            /** @description 비밀번호 재설정(8자 이상, 72바이트 이하). 잠금이 풀리고 그 교사의 refresh를 모두 끊음 */
            password?: string;
            /**
             * @description inactive면 로그인·refresh 불가, 그 교사의 refresh를 모두 끊음
             * @enum {string}
             */
            status?: "active" | "inactive";
        };
        TeacherWordTestDetail: {
            /**
             * Format: int32
             * @description 그 학생·회차·영역의 몇 번째 제출(1부터)
             */
            attemptNo: number;
            /**
             * Format: date-time
             * @description 채점 끝난 시각(UTC). graded가 아니면 null
             */
            gradedAt: string | null;
            /**
             * @description 채점 방식. self 스스로 채점(confirming = 학생 표시 대기), ai 사진 채점(지금 ai는 pending·grading·graded·failed만), view 정답만 보기(늘 submitted). 제출 때 정해진 값으로 학원 설정이 바뀌어도 그대로
             * @enum {string}
             */
            gradingMode: "self" | "ai" | "view";
            /** Format: int64 */
            id: number;
            /** @description 답안지 사진 보기 서명 주소(5분). 쿠키 없이 바로 연다. 사진 키가 없거나 저장소가 보기 주소를 주지 않으면(로컬 서버) null. 서명 실패는 null이 아니라 500. 보관 기간이 지나 저장소에서 지운 사진도 주소는 나오고 열면 실패한다(화면은 이미지 로드 실패로 처리) */
            imageUrl: string | null;
            /** @description 문항별 결과, 번호 순. graded일 때만 있다(그 밖에는 칸 자체가 없음) */
            items?: components["schemas"]["TeacherWordTestItem"][];
            /** @example L2-B1-01 */
            lessonCode: string;
            /**
             * Format: int32
             * @description 학생이 표시를 고친 횟수(첫 저장 뒤 실제로 바꿔 저장한 횟수, 같은 목록 재전송은 세지 않음). 스스로 채점 제출이 아니거나 표시 전이면 null
             */
            markEditCount: number | null;
            /**
             * Format: int32
             * @description 맞은 문항 수. AI 채점은 correct 수, 스스로 채점은 total − 학생이 표시한 틀린 수. graded가 아니면 null
             */
            score: number | null;
            /** @enum {string} */
            section: "A" | "B" | "C" | "D";
            /**
             * @description pending·grading이면 채점 중, graded·failed에서 멈춤. confirming은 스스로 채점 제출의 학생 표시 대기(표시하면 graded). submitted는 정답만 보기 제출(채점 없이 끝남, 점수·items 없음). rejected는 2단계(지금은 오지 않음)
             * @enum {string}
             */
            status: "pending" | "grading" | "confirming" | "graded" | "rejected" | "failed" | "submitted";
            student: components["schemas"]["TeacherWordTestStudentRef"];
            /**
             * Format: date-time
             * @description 제출 시각(UTC)
             */
            submittedAt: string;
            /**
             * Format: int32
             * @description 그 회차·영역의 문항 수(unclear 포함)
             */
            total: number;
        };
        TeacherWordTestItem: {
            /**
             * @description 정답(unclear에도)
             * @example beautiful
             */
            answer: string;
            /**
             * Format: int32
             * @description 책의 문항 번호
             */
            no: number;
            /**
             * @description 문제로 준 쪽(B는 우리말 뜻)
             * @example 아름다운
             */
            prompt: string;
            /**
             * @description correct·wrong·blank·unclear. unclear = 글자가 흐려 판정 못 함, 또는 뜻 쓰기(A)에서 허용 답과 달라 판정 못 함(score에 들어가지 않음, 화면은 "확인 필요" — 교사가 written을 보고 판단). 스스로 채점 제출은 학생 표시대로 correct·wrong만
             * @enum {string}
             */
            result: "correct" | "wrong" | "blank" | "unclear";
            /**
             * @description 서버가 읽은 글자. 빈칸·못 읽음·스스로 채점 제출이면 "". 뜻 쓰기(A) 허용 답 밖 unclear에는 있음
             * @example beautful
             */
            written: string;
        };
        TeacherWordTestList: {
            /** @example L2-B1-01 */
            lessonCode: string;
            students: components["schemas"]["TeacherWordTestStudent"][];
        };
        TeacherWordTestMatrix: {
            /** @description 학생 id(문자열) → 회차 코드 → 그 학생·회차·요청 영역의 마지막 제출. 학생 키는 항상 있다(빈 객체 가능). 회차 키는 제출이 있을 때만 — opened·hasTest와 무관하게 제출이 있으면 온다 */
            cells: {
                [key: string]: {
                    [key: string]: components["schemas"]["TeacherWordTestSummary"];
                };
            };
            class: components["schemas"]["MatrixClass"];
            /** @description 요청 범위의 실제 수업(휴강 제외), seq 순 — 4.2와 같은 열 */
            sessions: components["schemas"]["WordTestMatrixSession"][];
            /** @description 현재 소속 학생(이름 순) — 4.2와 같은 학생 */
            students: components["schemas"]["MatrixStudent"][];
            /** @description 오늘 회차(isCurrent)의 요청 영역 요약. 오늘 회차가 범위 밖이거나, 개강 전이거나, 그 회차에 이 영역 문항이 없으면 null */
            summary: components["schemas"]["WordTestMatrixSummary"] | null;
        };
        TeacherWordTestStudent: {
            /** @example 김민준 */
            name: string;
            /** Format: int64 */
            studentId: number;
            /** @description 마지막 시도. 낸 적이 없으면 null */
            submission: components["schemas"]["TeacherWordTestSummary"] | null;
        };
        TeacherWordTestStudentRef: {
            /** Format: int64 */
            id: number;
            /** @example 김민준 */
            name: string;
        };
        TeacherWordTestSummary: {
            /**
             * Format: int32
             * @description 그 학생·회차·영역의 몇 번째 제출(1부터)
             */
            attemptNo: number;
            /**
             * @description 채점 방식. self 스스로 채점(confirming = 학생 표시 대기), ai 사진 채점(지금 ai는 pending·grading·graded·failed만), view 정답만 보기(늘 submitted). 제출 때 정해진 값으로 학원 설정이 바뀌어도 그대로
             * @enum {string}
             */
            gradingMode: "self" | "ai" | "view";
            /**
             * Format: int64
             * @description 제출 id(D-6 경로)
             */
            id: number;
            /**
             * Format: int32
             * @description 맞은(correct) 문항 수. graded가 아니면 null
             */
            score: number | null;
            /**
             * @description pending·grading이면 채점 중, graded·failed에서 멈춤. confirming은 스스로 채점 제출의 학생 표시 대기(표시하면 graded). submitted는 정답만 보기 제출(채점 없이 끝남, 점수 없음). rejected는 2단계(지금은 오지 않음)
             * @enum {string}
             */
            status: "pending" | "grading" | "confirming" | "graded" | "rejected" | "failed" | "submitted";
            /**
             * Format: date-time
             * @description 제출 시각(UTC)
             */
            submittedAt: string;
            /**
             * Format: int32
             * @description 그 회차·영역의 문항 수(unclear 포함)
             */
            total: number;
        };
        UserInfo: {
            /** Format: int64 */
            id: number;
            name: string;
            /** @enum {string} */
            role: "student" | "teacher" | "admin" | "superadmin";
        };
        WithdrawnStudentActor: {
            /** Format: int64 */
            id: number;
            name: string;
        };
        WithdrawnStudentItem: {
            grade: string | null;
            /** Format: int64 */
            id: number;
            name: string;
            school: string | null;
            /**
             * Format: date-time
             * @description 퇴원 시각(초 단위). 감사 기록 없던 옛 퇴원생은 null
             */
            withdrawnAt: string | null;
            /** @description 퇴원시킨 사람(지금 이름). 모르거나 계정이 지워졌으면 null */
            withdrawnBy: components["schemas"]["WithdrawnStudentActor"] | null;
        };
        WithdrawnStudentsResponse: {
            items: components["schemas"]["WithdrawnStudentItem"][];
            /**
             * Format: int64
             * @description 그 학원 퇴원생 전체 수
             */
            total: number;
        };
        WordAudio: {
            /** @description 같은 도메인 상대 경로 */
            audioUrl: string;
            /**
             * Format: int32
             * @description 길이 ms
             */
            durationMs: number;
            /** Format: int64 */
            trackId: number;
        };
        WordItem: {
            /** @description 단어 발음. 음원이 아직 없으면 null */
            audio: components["schemas"]["WordAudio"] | null;
            /** @example sudden */
            english: string;
            /** @description 예문(지문 문장이 아님, ADR-25) */
            example: string;
            /** @description 예문 음원. 없으면 null */
            exampleAudio: components["schemas"]["WordAudio"] | null;
            /** @description 예문 해석. 없으면 null(지금 자료에서는 어휘책에만 있는 단어 — source와 따로 판단) */
            exampleKo: string | null;
            /** Format: int64 */
            id: number;
            /** @example 갑작스러운 */
            korean: string;
            /**
             * Format: int32
             * @description 회차 안 교재 순서(1부터)
             */
            order: number;
            /**
             * @description 품사. 화면 표기(명사·동사·대명사·감탄사…)는 프론트
             * @enum {string}
             */
            pos: "n" | "v" | "adj" | "adv" | "prep" | "conj" | "pron" | "interj" | "phr";
            /**
             * @description 출처(ADR 0029): book 어휘책 그 강의 단어·숙어, extra 어휘책에 없는 회차 어휘. 목록 탭 필터용. 음원 유무와는 따로(어휘책 음원이 들어오면 book도 음원이 있다)
             * @enum {string}
             */
            source: "book" | "extra";
        };
        WordStudyRequest: {
            /**
             * Format: int32
             * @description 본 카드 수
             */
            cardsViewed?: number;
            /**
             * Format: int32
             * @description 암기 모드 '알아요' 수
             */
            memKnown?: number;
            /**
             * Format: int32
             * @description 리콜 모드 맞힌 수(최고 기록으로 저장)
             */
            recallCorrect?: number;
            /**
             * Format: int32
             * @description 스펠 모드 맞힌 수(최고 기록으로 저장)
             */
            spellCorrect?: number;
        };
        WordStudyResponse: {
            /** @description 회차 단어를 모두 봤는가 */
            allViewed: boolean;
            /** Format: int32 */
            cardsViewed: number;
            /** Format: int32 */
            memKnown: number;
            /** Format: int32 */
            recallBest: number;
            /** Format: int32 */
            spellBest: number;
        };
        WordTestHub: {
            /** @description 영역 A·B·C·D, 이 순서로 늘 네 개 */
            sections: components["schemas"]["WordTestHubSection"][];
        };
        WordTestHubSection: {
            /**
             * @description 가장 최근 제출의 채점 방식 self·ai·view(정답만 보기). 제출이 없거나 unavailable이면 null
             * @enum {string|null}
             */
            gradingMode: "self" | "ai" | "view" | null;
            /**
             * Format: int32
             * @description 맞은 문항 수. done일 때만, 그 밖은 null
             */
            score: number | null;
            /**
             * @description A·B·C·D
             * @enum {string}
             */
            section: "A" | "B" | "C" | "D";
            /**
             * @description unavailable(문항 없음) · not_started(제출 없음) · awaiting_mark(스스로 채점, 표시 전) · grading(AI 채점 중) · done(채점 끝) · retake(다시 찍기) · submitted(정답만 보기 제출을 냄, 점수 없음). 그 영역의 가장 최근 제출 하나로 정한다
             * @enum {string}
             */
            state: "unavailable" | "not_started" | "awaiting_mark" | "grading" | "done" | "retake" | "submitted";
            /**
             * Format: int64
             * @description 가장 최근 제출 id. 제출이 없거나 unavailable이면 null
             */
            submissionId: number | null;
            /**
             * Format: int32
             * @description 그 제출의 문항 수. done일 때만, 그 밖은 null
             */
            total: number | null;
        };
        WordTestItemResult: {
            /**
             * @description 정답. result가 unclear면 null(판정 전이라 주지 않음)
             * @example beautiful
             */
            answer: string | null;
            /**
             * Format: int32
             * @description 책의 문항 번호
             */
            no: number;
            /**
             * @description 문제로 준 쪽(B는 우리말 뜻)
             * @example 아름다운
             */
            prompt: string;
            /**
             * @description correct·wrong·blank·unclear. unclear = 글자가 흐려 판단 못 함, 또는 뜻 쓰기(A)에서 허용 답과 달라 판단 못 함(score에 들어가지 않음). 스스로 채점 제출은 학생 표시대로 correct·wrong만
             * @enum {string}
             */
            result: "correct" | "wrong" | "blank" | "unclear";
            /**
             * @description 학생이 쓴 글자(읽은 그대로). 빈칸·못 읽음·스스로 채점 제출이면 ""
             * @example beautful
             */
            written: string;
        };
        WordTestLessonItem: {
            /**
             * @description 회차 코드
             * @example L2-B1-05
             */
            lessonCode: string;
            /**
             * @description 회차 제목
             * @example Reading Day 5
             */
            title: string;
        };
        WordTestLessons: {
            /** @description 열린 회차 중 단어시험 문항이 있는 회차, 반 진도표 순서(두 반이면 반 id 순으로 이어 붙이고 같은 회차는 한 번만). 없으면 빈 배열 */
            items: components["schemas"]["WordTestLessonItem"][];
        };
        WordTestMatrixSession: {
            /** @description 이 회차에 요청한 영역 문항이 있는가. false면 시험 없음 */
            hasTest: boolean;
            /** @description 오늘 회차인가 */
            isCurrent: boolean;
            /** @description 열 머리글은 code 끝(07 → 7회, S1 → 보충 1). number는 정렬용 */
            lesson: components["schemas"]["MatrixLesson"];
            /** @description 회차가 열렸는가(학원 날짜·allowFutureLessons 포함 — 학생 화면과 같은 규칙). false면 '수업 전' */
            opened: boolean;
            /** Format: date */
            scheduledDate: string;
            /**
             * Format: int32
             * @description 진도표 행 번호(휴강 행도 번호를 차지한다)
             */
            seq: number;
            /**
             * @description done = 이 회차 수업 날짜가 오늘(학원 날짜) 이전(응답 때 계산, 진도표 4.5와 같은 기준). 휴강 행만 남은 회차는 열이 없다
             * @enum {string}
             */
            status: "scheduled" | "done";
        };
        WordTestMatrixSummary: {
            /**
             * Format: int32
             * @description 그중 마지막 제출이 confirming(스스로 채점 표시 대기)인 학생 수
             */
            confirming: number;
            /**
             * Format: int32
             * @description 오늘 회차에 이 영역을 낸 학생 수(마지막 제출 상태 무관)
             */
            submitted: number;
        };
        WordTestSettingsClass: {
            /** Format: int64 */
            id: number;
            name: string;
            /**
             * @description 반 상태. 진행 중(active)이 아닌 반은 새로 고를 수 없다
             * @enum {string}
             */
            status: "active" | "finished" | "archived";
            /**
             * Format: int32
             * @description 지금 소속 학생 수
             */
            studentCount: number;
        };
        WordTestSettingsRequest: {
            /** @description 단어시험을 쓸 반 id, 0~200개. null 불가(학원 전체로 바꾸는 길 없음). enabled true면 1개 이상. 같은 id는 한 번으로. 그 학원 반이 아닌 id가 있으면 404, 지금 목록에 없던 반을 새로 넣을 때 진행 중이 아니면 400 — 둘 다 아무것도 바뀌지 않는다 */
            classIds: number[];
            /** @description 학원 단어시험 켜기(features.wordTest) */
            enabled: boolean;
            /**
             * @description 채점 방식. self 스스로 채점, ai 사진 채점, view 정답만 보기(점수 없음). 바꾸면 새 제출부터 적용되고 이미 낸 제출은 그때 방식 그대로
             * @enum {string}
             */
            grading: "self" | "ai" | "view";
        };
        WordTestSettingsResponse: {
            /** @description 단어시험을 쓸 반 id, 오름차순. null = 학원 전체(예전 설정 — 이 API로는 만들 수 없다). 빈 배열 = 아무 반도 아님 */
            classIds: number[] | null;
            /** @description 고를 수 있는 반: 진행 중 반 전부 + classIds에 있는 반(끝난 반 포함), 학원 반 목록과 같은 정한 순서. 보관 반은 classIds에 없으면 빠진다 */
            classes: components["schemas"]["WordTestSettingsClass"][];
            /** @description 학원 단어시험 켜기(features.wordTest) */
            enabled: boolean;
            /**
             * @description 채점 방식 self·ai·view(정답만 보기). 설정이 없으면 self
             * @enum {string}
             */
            grading: "self" | "ai" | "view";
        };
        WordTestSubmission: {
            /**
             * Format: int32
             * @description 그 학생·회차·영역의 몇 번째 제출(1부터)
             */
            attemptNo: number;
            /**
             * Format: date-time
             * @description 채점 끝난 시각(UTC). graded가 아니면 null
             */
            gradedAt: string | null;
            /** Format: int64 */
            id: number;
            /** @description 문항별 결과, 번호 순. graded일 때만 있다(그 밖에는 칸 자체가 없음). 스스로 채점 제출은 학생 표시로(result correct·wrong, written "") */
            items?: components["schemas"]["WordTestItemResult"][];
            /** @example L2-B1-05 */
            lessonCode: string;
            /**
             * Format: int32
             * @description 맞은 문항 수. AI 채점은 correct 수, 스스로 채점은 total − 학생이 표시한 틀린 수. graded가 아니면 null
             */
            score: number | null;
            /** @enum {string} */
            section: "A" | "B" | "C" | "D";
            /**
             * @description pending·grading이면 2초 뒤 다시 조회, graded·failed에서 멈춤. confirming은 스스로 채점 제출의 표시 대기(다시 조회하지 않음, 틀린 번호를 저장하면 graded). submitted는 정답만 보기 제출(채점 없이 끝남, 다시 조회하지 않음, 점수·items 없음). rejected는 2단계(지금은 오지 않음)
             * @enum {string}
             */
            status: "pending" | "grading" | "confirming" | "graded" | "rejected" | "failed" | "submitted";
            /**
             * Format: date-time
             * @description 제출 시각(UTC)
             */
            submittedAt: string;
            /**
             * Format: int32
             * @description 그 회차·영역의 문항 수(unclear 포함)
             */
            total: number;
        };
        WordTestSubmitRequest: {
            /**
             * @description 클라이언트가 만든 UUID(소문자). 같은 값으로 다시 보내면 새로 만들지 않고 기존 제출을 200으로
             * @example 0b9e1c2d-3f4a-4b5c-8d6e-7f8091a2b3c4
             */
            clientSubmissionId: string;
            /**
             * @description 업로드 주소 발급(D-1)이 준 키 그대로
             * @example homework/1/42/0b9e1c2d-3f4a-4b5c-8d6e-7f8091a2b3c4.jpg
             */
            imageKey: string;
            /**
             * @description 회차 코드
             * @example L2-B1-05
             */
            lessonCode: string;
            /**
             * @description 영역. 1단계는 B(철자 쓰기)만 문항이 있다
             * @example B
             * @enum {string}
             */
            section: "A" | "B" | "C" | "D";
        };
        WordTestSubmitResponse: {
            /**
             * Format: int64
             * @description 제출 id
             */
            id: number;
            /**
             * @description 제출 상태. 새 제출은 AI 채점이면 pending, 스스로 채점이면 confirming(정답을 보고 틀린 번호를 저장할 차례), 정답만 보기면 submitted(정답 조회로 넘어감, 점수 없음)
             * @enum {string}
             */
            status: "pending" | "grading" | "confirming" | "graded" | "rejected" | "failed" | "submitted";
        };
        WordTestUploadRequest: {
            /**
             * @description 사진 형식. image/jpeg · image/png만(그 밖은 400 INVALID_IMAGE)
             * @example image/jpeg
             */
            contentType: string;
            /**
             * @description 회차 코드
             * @example L2-B1-05
             */
            lessonCode: string;
            /**
             * Format: int64
             * @description 올릴 사진 크기(바이트, 줄인 뒤). 필수(없으면 400 VALIDATION). 1~5,242,880(그 밖은 400 INVALID_IMAGE). 이 길이로 서명하므로 PUT 본문은 정확히 이 바이트 수여야 한다(다르면 저장소가 403)
             * @example 412345
             */
            size: number;
        };
        WordTestUploadResponse: {
            /**
             * Format: date-time
             * @description 주소 만료 시각(UTC)
             */
            expiresAt: string;
            /**
             * @description PUT 요청에 그대로 넣을 헤더(서명에 포함 — 다르면 S3가 403)
             * @example {
             *       "Content-Type": "image/jpeg"
             *     }
             */
            headers: {
                [key: string]: string;
            };
            /**
             * @description 제출(D-2)에 그대로 보낼 키
             * @example homework/1/42/0b9e1c2d-3f4a-4b5c-8d6e-7f8091a2b3c4.jpg
             */
            imageKey: string;
            /** @description 사진을 PUT할 서명 주소(5분). 쿠키를 보내지 않는다(credentials omit) */
            uploadUrl: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listClasses: {
        parameters: {
            query?: {
                /** @description active · finished · archived */
                status?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ClassListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    createClass: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClassCreateRequest"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ClassResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    classOptions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ClassOptionsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    reorderClasses: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClassOrderRequest"];
            };
        };
        responses: {
            /** @description No Content */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    find: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ClassResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    updateClass: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClassUpdateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ClassResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    regenerateAccessCode: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["AccessCodeResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listClassStudents: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StudentListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    createClassStudents: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StudentCreateRequest"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StudentCreatedResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listClassPersonalCodes: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PersonalCodeCardsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    regeneratePersonalCodes: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PersonalCodesRegenerateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PersonalCodesResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    changeWeekdays: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ClassWeekdaysRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ClassResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    dashboard: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["DashboardResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    licenses: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["LicenseListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    createRosterImport: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RosterImportRequest"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RosterImportResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    checkRosterImport: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RosterImportRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["RosterImportCheckResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    search: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StudentSearchRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StudentSearchResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listWithdrawn: {
        parameters: {
            query?: {
                /** @description 쪽 번호(0부터) 0~100000 */
                page?: number;
                /** @description 쪽 크기 1~100 */
                size?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WithdrawnStudentsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    updateStudent: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StudentUpdateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StudentResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    move: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StudentMoveRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StudentResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listTeachers: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TeacherListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    createTeacher: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TeacherCreateRequest"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TeacherResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    teacherOptions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TeacherOptionsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    updateTeacher: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TeacherUpdateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TeacherResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    verify: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CodeVerifyRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["CodeVerifyResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    logout: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 로그아웃됨 */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    refresh: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["MeResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    staffLogin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StaffLoginRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StaffLoginResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    studentLogin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StudentLoginRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StudentLoginResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    bookLessons: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                bookCode: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["BookLessonListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    flush: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FlushRequest"];
                "text/plain": components["schemas"]["FlushRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["FlushResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    me: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["MeResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getMySettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StudentSettingsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    patchMySettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StudentSettingsPatch"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StudentSettingsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    lessons: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                classId: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["ClassLessonsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    home: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StudentHomeResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    detail: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 회차 코드
                 * @example L2-B1-05
                 */
                lessonCode: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["LessonDetailResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    saveStudy: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 회차 코드
                 * @example L2-B1-05
                 */
                lessonCode: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WordStudyRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordStudyResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    words: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 회차 코드
                 * @example L2-B1-05
                 */
                lessonCode: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["LessonWordsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listAcademies: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["AcademyListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    createAcademy: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AcademyCreateRequest"];
            };
        };
        responses: {
            /** @description Created */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["AcademyCreatedResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getAcademy: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["AcademyDetailResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    setLicense: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
                bookCode: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LicenseSetRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["LicenseItem"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listTalkStudents: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TalkStudentListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    setTalkStudents: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TalkStudentsSetRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TalkStudentListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getWordTestSettings: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordTestSettingsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    setWordTestSettings: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WordTestSettingsRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordTestSettingsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    talkConfig: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TalkConfigResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    createTalkSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TalkSessionCreateRequest"];
            };
        };
        responses: {
            /** @description 같은 clientSessionId의 기존 세션 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TalkSessionCreatedResponse"];
                };
            };
            /** @description 새 세션(status created) */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TalkSessionCreatedResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getTalkSession: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TalkSessionResultResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    endTalkSession: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TalkSessionEndRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TalkSessionResultResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    classes: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TeacherClassListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    lesson: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                classId: number;
                /**
                 * @description 회차 코드
                 * @example L2-B1-05
                 */
                lessonCode: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TeacherLessonDetailResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    matrix: {
        parameters: {
            query?: {
                /** @description 시작 seq(포함) 1~99 */
                fromSeq?: number;
                /** @description 끝 seq(포함) 1~99 */
                toSeq?: number;
            };
            header?: never;
            path: {
                classId: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["MatrixResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    enter: {
        parameters: {
            query?: never;
            header?: {
                "User-Agent"?: string;
            };
            path: {
                classId: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PreviewEnterResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    reset: {
        parameters: {
            query?: never;
            header?: {
                "User-Agent"?: string;
            };
            path: {
                classId: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PreviewEnterResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    sessions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                classId: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["SessionListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    updateSession: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                classId: number;
                /** @description 진도표 행 번호 1~99(방금 받은 진도표의 seq) */
                seq: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SessionUpdateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["SessionListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    cancelSession: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                classId: number;
                /** @description 진도표 행 번호 1~99(방금 받은 진도표의 seq) */
                seq: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SessionCancelRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["SessionListResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listTeacherClassPersonalCodes: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                classId: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TeacherPersonalCodeCardsResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    student: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                classId: number;
                studentId: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["StudentDetailResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listClassWordTests: {
        parameters: {
            query: {
                /**
                 * @description 회차 코드
                 * @example L2-B1-01
                 */
                lessonCode: string;
                /**
                 * @description 영역(1단계는 B)
                 * @example B
                 */
                section: "A" | "B" | "C" | "D";
            };
            header?: never;
            path: {
                classId: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TeacherWordTestList"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getClassWordTestMatrix: {
        parameters: {
            query: {
                /**
                 * @description 영역
                 * @example B
                 */
                section: "A" | "B" | "C" | "D";
                /** @description 시작 seq(포함) 1~99 */
                fromSeq?: number;
                /** @description 끝 seq(포함) 1~99 */
                toSeq?: number;
            };
            header?: never;
            path: {
                classId: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TeacherWordTestMatrix"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    regeneratePersonalCode: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                studentId: number;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["PersonalCodeRegenerateRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["PersonalCodeResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getTeacherWordTestSubmission: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["TeacherWordTestDetail"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    listWordTestLessons: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordTestLessons"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getWordTestHub: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /**
                 * @description 회차 코드
                 * @example L2-B1-05
                 */
                lessonCode: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordTestHub"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getLatestWordTest: {
        parameters: {
            query: {
                /**
                 * @description 영역(1단계는 B)
                 * @example B
                 */
                section: "A" | "B" | "C" | "D";
            };
            header?: never;
            path: {
                /**
                 * @description 회차 코드
                 * @example L2-B1-05
                 */
                lessonCode: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 최근 제출 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordTestSubmission"];
                };
            };
            /** @description 제출한 적 없음 */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordTestSubmission"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    submitWordTest: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WordTestSubmitRequest"];
            };
        };
        responses: {
            /** @description 같은 clientSubmissionId의 기존 제출 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordTestSubmitResponse"];
                };
            };
            /** @description 새 제출(AI 채점 pending, 스스로 채점 confirming, 정답만 보기 submitted) */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordTestSubmitResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getWordTestSubmission: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 제출 id */
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordTestSubmission"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getWordTestAnswerKey: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 제출 id */
                id: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["AnswerKeyResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    putWordTestSelfMarks: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 제출 id */
                id: number;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SelfMarksRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["SelfMarksResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    issueWordTestUpload: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WordTestUploadRequest"];
            };
        };
        responses: {
            /** @description OK */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "*/*": components["schemas"]["WordTestUploadResponse"];
                };
            };
            /** @description 오류(Problem Details). 프론트는 code로 분기하고 title·detail을 보여 준다 */
            default: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
}
