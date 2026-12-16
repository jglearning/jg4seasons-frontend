import { useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { components } from '../../api/generated/schema'
import { levelSeasonLabel } from '../books'
import { levelProps } from '../level'
import { qrJoinUrl } from '../qrJoin'
import { Button } from './Button'
import { QrSvg } from './QrCode'
import { Table, type Column } from './Table'
import { useCardPrint, type CardPrint } from './useCardPrint'
import type { QrLibrary } from './useQrLibrary'
import styles from './CodeCards.module.css'

/** 카드 한 장의 학생(번호가 있는 학생만 — 다시 볼 수 없는 학생은 넘기기 전에 뺀다) */
export type PersonalCodeItem = components['schemas']['PersonalCodeItem']

// 개인 코드 발급 결과(A-02, ADM-02·AUTH-05 / A-05 명단 가져오기). 평문 코드는 부모 화면의 지역 state로만 들어오고,
// 화면을 떠나면 사라진다. 같은 번호는 반 카드 보기(CodeCardsDialog, BE #158)에서 다시 볼 수 있고, 잃어버리면 재발급.
// 인쇄: 카드 묶음을 body 바로 아래에 그려 두고(portal) 인쇄 때만 그것만 보인다(#root는 숨김). A4 한 장에 8장(2×4).
// 반이 여럿이면(A-05) 반마다 묶음 하나, 둘째 묶음부터 새 쪽. 반 하나만 인쇄할 때는 그 묶음만 그린 뒤 print()

// 관리자 반·명단 가져오기 반·교사 반이 모두 맞는 모양. season은 글자로만 쓴다
// (명단 가져오기 응답 RosterImportedClass는 season이 string, 교사 반은 book.season)
export type CardClass = {
  name: string
  accessCode: string
  level: { code: string; colorHex: string }
  season: string
}

export type CardGroup = {
  /** 묶음 열쇠(반 id) */
  key: number
  klass: CardClass
  items: PersonalCodeItem[]
}

type CodeCardsProps = {
  /** 결과 제목(예: "등록 결과 3명") */
  title: string
  klass: CardClass
  items: PersonalCodeItem[]
}

const SERVICE_NAME = '제이G 4 Seasons'
const SITE = 'www.jg4seasons.com'
const SINGLE = 0

// QR은 공용 QrCode(#71로 옮김). 불러오지 못하면 QR 없이 인쇄한다(코드는 글자로도 있다)
export function CodeCards({ title, klass, items }: CodeCardsProps) {
  const titleId = useId()
  const cards = useCardPrint()

  return (
    <section className={styles.result} aria-labelledby={titleId}>
      <div className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {/* QR을 불러오는 동안(짧음)에는 QR 없는 카드가 인쇄되지 않게 막는다 */}
        <Button size="teacher" onClick={() => cards.print()} disabled={!cards.ready}>
          카드 인쇄
        </Button>
      </div>
      <p className={styles.note} role="note">
        나중에 학생 명단의 '카드 보기·인쇄'에서 같은 번호로 다시 인쇄할 수 있음
      </p>
      <CodeTable caption="개인 코드" items={items} />
      <PrintSheets groups={[{ key: SINGLE, klass, items }]} cards={cards} />
    </section>
  )
}

/** 이름·개인 코드 표. actions를 주면 줄마다 버튼 칸(반 카드 창: QR·한 장 인쇄) */
export function CodeTable({
  caption,
  items,
  actions,
}: {
  caption: string
  items: PersonalCodeItem[]
  actions?: (student: PersonalCodeItem) => ReactNode
}) {
  const columns: Column<PersonalCodeItem>[] = [
    { key: 'name', header: '이름', cell: (s) => s.name },
    {
      key: 'code',
      header: '개인 코드',
      cell: (s) => <span className={styles.code}>{s.personalCode}</span>,
    },
  ]
  if (actions) columns.push({ key: 'actions', header: '카드', cell: actions })
  return <Table caption={caption} columns={columns} rows={items} rowKey={(s) => s.id} />
}

/** 인쇄용 카드 묶음(body 바로 아래). 화면에서는 보이지 않는다 */
export function PrintSheets({ groups, cards }: { groups: CardGroup[]; cards: CardPrint }) {
  const shown = cards.only === undefined ? groups : groups.filter((g) => g.key === cards.only)
  return createPortal(
    shown.map((g) => <Sheet key={g.key} group={g} qr={cards.qr} />),
    document.body,
  )
}

function Sheet({ group: { klass, items }, qr }: { group: CardGroup; qr: QrLibrary }) {
  return (
    // 칸(점선 = 자르는 선) 안에 카드. 레벨 칩 색은 반 응답의 level.colorHex(값이 이상하면 기본 ink)
    <div className={styles.sheet} aria-hidden="true" {...levelProps(klass.level.colorHex)}>
      {items.map((s) => (
        <div key={s.id} className={styles.cell}>
          <StudentCard klass={klass} student={s} qr={qr} />
        </div>
      ))}
    </div>
  )
}

/**
 * 한 학생 카드를 화면에(반 카드 창의 "QR" — 학생이 교사 화면을 폰으로 찍는다). 인쇄 카드와 같은 모양,
 * 화면에서는 키워서 보인다. QR은 읽어 줄 이름을 붙인다(인쇄 카드는 장식)
 */
export function StudentCardOnScreen({
  klass,
  student,
  qr,
}: {
  klass: CardClass
  student: PersonalCodeItem
  qr: QrLibrary
}) {
  return (
    <div className={styles.screenCard} {...levelProps(klass.level.colorHex)}>
      <StudentCard
        klass={klass}
        student={student}
        qr={qr}
        qrLabel={`${student.name} 입장 QR 코드`}
      />
    </div>
  )
}

/** 카드 한 장: 왼쪽 열은 글자, 오른쪽 위는 QR(#38 — 찍으면 두 코드가 채워진 S-01) */
function StudentCard({
  klass,
  student: s,
  qr,
  qrLabel,
}: {
  klass: CardClass
  student: PersonalCodeItem
  qr: QrLibrary
  qrLabel?: string
}) {
  const level = levelSeasonLabel(klass.level.code, klass.season)
  return (
    <div className={styles.card}>
      <div className={styles.main}>
        <div className={styles.top}>
          <span className={styles.service}>{SERVICE_NAME}</span>
          <span className={styles.chip}>{level}</span>
        </div>
        <p className={styles.classLine}>{klass.name}</p>
        <p className={styles.name}>{s.name}</p>
        <dl className={styles.codes}>
          <div className={styles.codeBox}>
            <dt>가입 코드</dt>
            <dd>{klass.accessCode}</dd>
          </div>
          <div className={styles.codeBox}>
            <dt>개인 코드</dt>
            <dd>{s.personalCode}</dd>
          </div>
        </dl>
        <p className={styles.site}>{SITE}</p>
        {/* 카드 사진이 곧 두 코드다(ADR 0033) — 퍼뜨리지 않게(#72) */}
        <p className={styles.warn}>카드 사진은 남에게 보내지 마세요</p>
      </div>
      {qr.status === 'ready' && (
        <div className={styles.qr}>
          <QrSvg
            className={styles.qrImage}
            create={qr.create}
            text={qrJoinUrl(window.location.origin, klass.accessCode, s.personalCode)}
            label={qrLabel}
          />
          {/* 카드 QR은 자동으로 들어가지 않는다 — 찍은 뒤 "들어가기"를 한 번(ADR 0033, #72) */}
          <p className={styles.qrNote}>찍고 &apos;들어가기&apos;를 눌러요</p>
        </div>
      )}
    </div>
  )
}
