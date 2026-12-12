import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { lessonCircleNo } from '../../../shared/lessonLabel'
import { ButtonLink } from '../../../shared/ui/Button'
import { NumberCircle } from '../../../shared/ui/NumberCircle'
import { StudentLayout } from '../../../shared/ui/StudentLayout'
import { wordTestHubPath } from '../../../shared/wordTestHub'
import { LoadState } from '../LoadState'
import { StudentTabs } from '../StudentTabs'
import { homeQuery } from '../studentApi'
import { useWordTestList, type WordTestGroup, type WordTestLesson } from './useWordTestList'
import styles from './WordTest.module.css'
import { COPY } from './wordTestCopy'

// W-1 단어시험 목록(#185 → #219, 12/11 확정 그림) — 하단 탭 "시험". S-04 회차 목록과 같은 모양:
// 맨 위 카드 = 오늘 회차(없으면 시험 있는 가장 최근 회차) + "시험 보기", 아래 = 진도표 묶음마다 회차 동그라미 4열.
// 시험 있는 회차만 누를 수 있다(→ 회차 허브). 없는 회차는 옅은 동그라미. 오늘 회차는 고리.
// 동그라미 아래 글·묶음 진행 바는 없다(결정 ① — 목록 API에 영역 상태가 없음, 상태는 허브에서)

export function WordTestsPage() {
  const home = useQuery(homeQuery)
  const list = useWordTestList()

  return (
    <StudentLayout levelCode={home.data?.class.level.code} tabBar>
      <header className={styles.listHeader}>
        <h1 className={styles.listTitle}>{COPY.listTitle}</h1>
        {list.state === 'ready' && list.testCount > 0 && (
          <p className={styles.listSub}>{COPY.listCount(list.testCount)}</p>
        )}
      </header>

      {list.state === 'waiting' ? (
        <LoadState query={list.query} homeLink />
      ) : list.testCount === 0 ? (
        <section className={styles.listEmpty} aria-label={COPY.listEmpty}>
          <p className={styles.listEmptyTitle}>{COPY.listEmpty}</p>
          <p className={styles.listEmptySub}>{COPY.listEmptySub}</p>
        </section>
      ) : (
        <div className={styles.board}>
          <FeaturedTest lesson={featuredOf(list.groups)} />
          {list.groups.map((group) => (
            <TestGroup key={group.module} group={group} />
          ))}
        </div>
      )}

      <StudentTabs home={home.data} />
    </StudentLayout>
  )
}

/** 맨 위 카드: 시험 있는 회차 중 오늘 회차 → 가장 최근 회차. 서버 state로 고를 뿐 날짜를 보지 않는다 */
function featuredOf(groups: WordTestGroup[]): WordTestLesson {
  const lessons = groups.flatMap((g) => g.lessons).filter((l) => l.hasTest)
  return lessons.find((l) => l.state === 'today') ?? lessons.at(-1)!
}

function FeaturedTest({ lesson }: { lesson: WordTestLesson }) {
  return (
    <section className={styles.featured} aria-labelledby="featured-test">
      <div className={styles.featuredHead}>
        <h2 id="featured-test" className={styles.featuredTitle}>
          {lesson.title}
        </h2>
        {lesson.state === 'today' && <span className={styles.featuredTag}>{COPY.today}</span>}
      </div>
      <ButtonLink
        to={wordTestHubPath(lesson.code)}
        block
        className={styles.featuredAction}
        aria-label={`${lesson.title} ${COPY.takeTest}`}
      >
        {COPY.takeTest}
      </ButtonLink>
    </section>
  )
}

function TestGroup({ group }: { group: WordTestGroup }) {
  const headingId = `test-group-${group.module}`
  return (
    <section aria-labelledby={headingId} className={styles.stampGroup}>
      <h2 id={headingId} className={styles.stampGroupTitle}>
        {group.label}
      </h2>
      <ul className={styles.grid}>
        {group.lessons.map((lesson) => (
          <li key={lesson.code} className={styles.cell}>
            <TestStamp lesson={lesson} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function TestStamp({ lesson }: { lesson: WordTestLesson }) {
  const no = lessonCircleNo(lesson.code)
  const today = lesson.state === 'today'

  // 시험 없음(문항 없음·잠김·기능 꺼짐): 옅은 동그라미, 누를 수 없음 — 링크·버튼이 아니라 읽기만
  if (!lesson.hasTest) {
    return (
      <span className={styles.stamp} role="img" aria-label={`${lesson.title}, ${COPY.stampNone}`}>
        <NumberCircle state="lockedSoft" size={48} fontSize={20}>
          {no}
        </NumberCircle>
      </span>
    )
  }

  return (
    <Link
      to={wordTestHubPath(lesson.code)}
      className={styles.stamp}
      aria-label={today ? `${lesson.title}, ${COPY.today}` : lesson.title}
      aria-current={today ? 'date' : undefined}
    >
      <NumberCircle state={today ? 'current' : 'open'} size={48} fontSize={20} pressable>
        {no}
      </NumberCircle>
    </Link>
  )
}
