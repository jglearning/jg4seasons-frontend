import { useQuery } from '@tanstack/react-query'
import { BookOpen } from 'lucide-react'
import { wordTestHubPath } from '../../../shared/wordTestHub'
import { Button, ButtonLink } from '../../../shared/ui/Button'
import { NumberCircle } from '../../../shared/ui/NumberCircle'
import { StatusPanel } from '../../../shared/ui/StatusPanel'
import { LoadView } from './LoadView'
import { AnswerLines, MyPhoto, PHOTO_URL_REFRESH_MS } from './MarkView'
import { answerKeyQuery, type WordTestSection } from './wordTestApi'
import styles from './WordTest.module.css'
import { COPY } from './wordTestCopy'

// 정답만 보기(#252, BE #163 view) — 사진을 낸 뒤 정답만 보이고 학생은 책에 채점한다. 표시·점수 없음.
// 모양은 정답 표시(W-4 MarkView)에서 누르기만 뺀 것(12/16 그림 승인). 정답은 그 회차·영역의 지금 문항이라
// 개수가 제출 total과 다를 수 있어 문항 수는 보이지 않는다. 문항이 모두 지워졌으면 빈 목록 안내.
// 주 "다른 영역 보기"(허브), 보조 "사진 다시 찍기"(지울 점수가 없어 확인 창 없음)

export function ViewAnswersView({
  code,
  section,
  submissionId,
  onRetake,
}: {
  code: string
  section: WordTestSection
  submissionId: number
  onRetake: () => void
}) {
  const answerKey = useQuery({
    ...answerKeyQuery(submissionId),
    refetchInterval: (query) => (query.state.data?.imageUrl ? PHOTO_URL_REFRESH_MS : false),
  })
  if (answerKey.data === undefined) return <LoadView query={answerKey} />
  const { items, imageUrl } = answerKey.data

  return (
    <>
      <div className={styles.content}>
        {items.length === 0 ? (
          <div className={styles.center}>
            <StatusPanel
              icon={BookOpen}
              tone="muted"
              role="status"
              title={COPY.viewEmpty}
              detail={COPY.viewEmptyDetail}
            />
          </div>
        ) : (
          <>
            <p className={styles.markGuide}>{COPY.viewGuide}</p>
            {section === 'A' && <p className={styles.markNote}>{COPY.markSameMeaning}</p>}
            {imageUrl !== null && (
              <MyPhoto
                src={imageUrl}
                reload={async () => (await answerKey.refetch()).data?.imageUrl ?? null}
              />
            )}
            <ul className={styles.markList}>
              {items.map((item) => (
                <li key={item.no} className={styles.viewRow}>
                  <NumberCircle state="open" size={36} fontSize={15}>
                    {item.no}
                  </NumberCircle>
                  <span className={styles.srOnly}>{item.no}번 </span>
                  <AnswerLines section={section} item={item} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className={styles.markBar}>
        <ButtonLink to={wordTestHubPath(code)} block>
          {COPY.otherSections}
        </ButtonLink>
        <Button variant="secondary" block onClick={onRetake}>
          {COPY.retakePhoto}
        </Button>
      </div>
    </>
  )
}
