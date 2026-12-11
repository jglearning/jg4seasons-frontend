import { useId, useState } from 'react'
import { Button, ButtonLink } from '../../../shared/ui/Button'
import { Card } from '../../../shared/ui/Card'
import { ConfirmSheet } from '../../../shared/ui/ConfirmSheet'
import { NumberCircle } from '../../../shared/ui/NumberCircle'
import { ProgressBar } from '../../../shared/ui/ProgressBar'
import { SECTION_LABEL, wordTestHubPath } from '../../../shared/wordTestHub'
import { AllCorrectLine, AnswerLines } from './MarkView'
import type { AnswerItem, WordTestSubmission } from './wordTestApi'
import styles from './WordTest.module.css'
import { COPY } from './wordTestCopy'

// 스스로 채점 결과(#220, 와이어프레임 W-5 ①~③) — 점수는 서버 값(score·total), 틀린 번호는 서버가 저장한 표시
// (items의 result wrong)를 정답 조회의 정답·뜻과 맞춰 보인다. "내가 쓴 것"·맞은 단어 목록은 없다(AI 결과와 다름).
// 주 "다른 영역 보기"(허브), 보조 "표시 고치기"(W-4, 지금 표시로), "사진 다시 찍기"(확인 뒤 W-3)

export function SelfResultView({
  submission,
  items,
  code,
  onFix,
  onRetake,
}: {
  submission: WordTestSubmission & { score: number }
  items: AnswerItem[]
  code: string
  onFix: () => void
  onRetake: () => void
}) {
  const [confirmRetake, setConfirmRetake] = useState(false)
  const headingId = useId()
  const label = SECTION_LABEL[submission.section]
  const wrongNos = new Set(
    (submission.items ?? []).filter((item) => item.result === 'wrong').map((item) => item.no),
  )
  const wrongItems = items.filter((item) => wrongNos.has(item.no))
  // "모두 맞았어요"는 서버 점수가 만점일 때만
  const allCorrect = wrongNos.size === 0 && submission.score === submission.total

  return (
    <>
      <div className={styles.content}>
        <Card className={styles.score}>
          <p className={styles.scoreLabel}>{label}</p>
          <p className={styles.scoreValue}>
            {submission.score} / {submission.total}
          </p>
          <ProgressBar value={submission.score} max={submission.total} label={`${label} 점수`} />
        </Card>

        {allCorrect && <AllCorrectLine />}

        {wrongItems.length > 0 && (
          <section className={styles.wrongGroup} aria-labelledby={headingId}>
            <h2 id={headingId} className={styles.wrongGroupTitle}>
              {COPY.wrongCount(wrongItems.length)}
            </h2>
            <ul className={styles.wrongList}>
              {wrongItems.map((item) => (
                <li key={item.no} className={styles.wrongRow}>
                  <NumberCircle state="overdue" size={32} fontSize={14}>
                    {item.no}
                  </NumberCircle>
                  <span className={styles.srOnly}>{item.no}번 </span>
                  <AnswerLines section={submission.section} item={item} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className={`${styles.actions} ${styles.resultActions}`}>
        <ButtonLink to={wordTestHubPath(code)} block>
          {COPY.otherSections}
        </ButtonLink>
        <Button variant="secondary" block onClick={onFix}>
          {COPY.fixMarks}
        </Button>
        <Button variant="secondary" block onClick={() => setConfirmRetake(true)}>
          {COPY.retakePhoto}
        </Button>
        <p className={styles.footnote}>{COPY.selfNote}</p>
      </div>

      <ConfirmSheet
        open={confirmRetake}
        title={COPY.retakeTitle}
        detail={COPY.retakeDetail}
        primary={{
          label: COPY.retakeGo,
          onClick: () => {
            setConfirmRetake(false)
            onRetake()
          },
        }}
        secondary={{ label: COPY.retakeCancel, onClick: () => setConfirmRetake(false) }}
        onDismiss={() => setConfirmRetake(false)}
      />
    </>
  )
}
