import { queryOptions } from '@tanstack/react-query'
import { api } from '../../../api'
import { ApiError, fallbackTitle, toApiError, unwrap } from '../../../api/errors'
import type { components } from '../../../api/generated/schema'
import { isWordTestSection, wordTestHubPath } from '../../../shared/wordTestHub'

// 단어시험 학생 API — 업로드 주소 발급 → S3에 PUT → 제출 → 상태 조회(#171), 회차 목록(#219).
// 스스로 채점(BE #124) 제출은 202 confirming으로 오고 다시 조회하지 않는다. 허브 조회는 shared/wordTestHub.
// 타입은 생성 타입(BE #71, #179에서 손 선언을 교체). 아래 이름은 화면·목·테스트가 쓰는 별칭

type Schemas = components['schemas']

export type WordTestSubmission = Schemas['WordTestSubmission']
export type WordTestItem = Schemas['WordTestItemResult']
export type UploadTicket = Schemas['WordTestUploadResponse']
export type WordTestSection = WordTestSubmission['section']
/** 1단계에 실제로 오는 값은 pending · grading · graded · failed. confirming · rejected는 2단계 */
export type WordTestStatus = WordTestSubmission['status']
/** unclear: 글자가 흐려 판단 못 한 문항(score에 들어가지 않음, total에는 포함 — BE #71) */
export type WordTestResult = WordTestItem['result']

/**
 * 영역 제출 화면 주소(#219) — 허브(`/lessons/:code/word-test`) 아래 영역 글자 소문자(`…/word-test/b`).
 * 허브 주소는 shared/wordTestHub의 wordTestHubPath
 */
export function sectionPath(lessonCode: string, section: WordTestSection): string {
  return `${wordTestHubPath(lessonCode)}/${section.toLowerCase()}`
}

/** 주소의 영역 글자(소문자)를 영역으로. 모르는 값이면 null */
export function sectionFromPath(value: string | undefined): WordTestSection | null {
  const upper = value?.toUpperCase()
  return isWordTestSection(upper) ? upper : null
}

/** 단어시험 회차 목록(BE #128) — 열린 회차 중 어느 영역이든 문항이 있는 회차, 진도표 순서 */
export const testLessonsQuery = queryOptions({
  queryKey: ['student', 'wordTest', 'lessons'],
  queryFn: () => unwrap(api.GET('/api/v1/word-tests/lessons')),
})

/**
 * 조회를 멈출 상태 — 채점이 도는 중(pending·grading)이 아닌 모든 값.
 * graded·failed는 끝, confirming·rejected(2단계)와 모르는 값은 서버가 혼자 넘어가지 않을 수 있어
 * 주기 조회(POLL_MS)를 계속하면 화면에 갇힌다(#171 안전장치). 다시 들어오면 최근 제출로 이어 간다
 */
export function isSettled(status: WordTestStatus): boolean {
  return status !== 'pending' && status !== 'grading'
}

/**
 * 업로드 주소 발급. 줄인 사진의 크기를 함께 보낸다(BE #139) — 서버가 그 길이로 서명하므로
 * PUT 본문은 같은 Blob이어야 한다(길이가 다르면 저장소가 403)
 */
export function requestUpload(lessonCode: string, photo: Blob) {
  return unwrap(
    api.POST('/api/v1/word-tests/uploads', {
      body: { lessonCode, contentType: 'image/jpeg', size: photo.size },
    }),
  )
}

/**
 * 발급받은 주소로 사진을 올린다. S3 서명 주소라 API 클라이언트(쿠키·X-CSRF·refresh)를 거치지 않고,
 * 쿠키도 보내지 않는다. 응답의 headers를 그대로 요청 헤더로(서명에 들어간 값)
 */
export async function putPhoto(ticket: UploadTicket, photo: Blob): Promise<void> {
  const response = await fetch(ticket.uploadUrl, {
    method: 'PUT',
    headers: ticket.headers,
    body: photo,
    credentials: 'omit',
  })
  if (!response.ok) {
    throw new ApiError({
      status: response.status,
      code: 'UPLOAD_FAILED',
      title: fallbackTitle(500),
    })
  }
}

export function submitPhoto(body: {
  clientSubmissionId: string
  lessonCode: string
  section: WordTestSection
  imageKey: string
}) {
  return unwrap(api.POST('/api/v1/word-tests/submissions', { body }))
}

/**
 * 제출 하나의 멱등 키. 같은 사진으로 다시 시도할 때는 같은 값을 쓴다(서버가 같은 제출을 200으로 돌려준다).
 * randomUUID는 보안 출처(https·localhost)에서만 있다 — 폰에서 http://LAN 주소로 개발 서버를 열 때를 위해 대체 경로
 */
export function newSubmissionId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export type SendStep = 'upload' | 'put' | 'submit'

/**
 * 올리기 중 실패 — 어느 단계였는지와 원래 오류(`cause`). 429 `DAILY_LIMIT`은 발급(하루 50회, BE #137)과
 * 제출(학생·회차·영역 하루 3회)의 code가 같아 단계로 문구를 가른다
 */
export class SendPhotoError extends Error {
  readonly step: SendStep

  constructor(step: SendStep, cause: unknown) {
    super(`word test send failed at ${step}`, { cause })
    this.name = 'SendPhotoError'
    this.step = step
  }
}

async function atStep<T>(step: SendStep, work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (error) {
    throw new SendPhotoError(step, error)
  }
}

/**
 * 올리기 순서(#171): 업로드 주소 발급 → 서명 주소로 PUT → 제출 등록. 실패하면 그 단계를 붙인 SendPhotoError.
 * 보낼 때마다 주소를 새로 받는다 — 같은 사진이면 같은 Blob이라 크기도 같다
 */
export async function sendPhoto(input: {
  lessonCode: string
  section: WordTestSection
  photo: Blob
  clientSubmissionId: string
}) {
  const ticket = await atStep('upload', requestUpload(input.lessonCode, input.photo))
  await atStep('put', putPhoto(ticket, input.photo))
  return atStep(
    'submit',
    submitPhoto({
      clientSubmissionId: input.clientSubmissionId,
      lessonCode: input.lessonCode,
      section: input.section,
      imageKey: ticket.imageKey,
    }),
  )
}

// 쿼리 키의 회차 코드는 교재 회차 식별자라 개인 정보가 아니다(wordsApi.ts와 같음). 제출은 숫자 id
export function submissionQuery(id: number) {
  return queryOptions({
    queryKey: ['student', 'wordTest', 'submission', id],
    queryFn: () =>
      unwrap(api.GET('/api/v1/word-tests/submissions/{id}', { params: { path: { id } } })),
  })
}

export type AnswerKey = Schemas['AnswerKeyResponse']
export type AnswerItem = AnswerKey['items'][number]

/**
 * 스스로 채점 제출의 정답(BE #124, 사진 주소 BE #132). 사진을 낸 뒤에만 열린다.
 * imageUrl은 5분 서명 주소 — 쿼리 기본 staleTime(30초) 뒤 다시 들어오면 새 주소를 받는다
 */
export function answerKeyQuery(id: number) {
  return queryOptions({
    queryKey: ['student', 'wordTest', 'answerKey', id],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/word-tests/submissions/{id}/answer-key', { params: { path: { id } } }),
      ),
  })
}

/**
 * 틀린 번호 저장(BE #124) 뒤 그 제출을 다시 받아 돌려준다 — 결과 화면(W-5)은 서버가 저장한 표시(items)로 그린다.
 * 저장은 같은 목록이면 바뀌는 것이 없어(서버 멱등) 다시 조회가 실패해 다시 눌러도 안전하다
 */
export async function saveSelfMarks(id: number, wrongNos: number[]) {
  await unwrap(
    api.PUT('/api/v1/word-tests/submissions/{id}/self-marks', {
      params: { path: { id } },
      body: { wrongNos },
    }),
  )
  return unwrap(api.GET('/api/v1/word-tests/submissions/{id}', { params: { path: { id } } }))
}

/** 회차·영역의 내 최근 제출. 없으면(204) null */
export function latestQuery(lessonCode: string, section: WordTestSection) {
  return queryOptions({
    queryKey: ['student', 'wordTest', 'latest', lessonCode, section],
    queryFn: async (): Promise<WordTestSubmission | null> => {
      const { data, error, response } = await api.GET(
        '/api/v1/word-tests/lessons/{lessonCode}/latest',
        { params: { path: { lessonCode }, query: { section } } },
      )
      if (!response.ok) throw toApiError(response, error)
      if (response.status === 204) return null
      return unwrap(Promise.resolve({ data, response }))
    },
  })
}
